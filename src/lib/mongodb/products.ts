import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb/client";
import { normalizeAvailability } from "@/lib/product-availability";
import {
  buildSkuCore,
  nextSkuNumberForCategory,
  normalizeProductSku,
} from "@/lib/product-sku";
import type { Product } from "@/types";

const COLLECTION = "products";

type StoredProduct = Omit<Product, "id">;
type StoredProductDoc = StoredProduct & { _id: ObjectId };

function toProduct(doc: StoredProductDoc): Product {
  const { _id, ...rest } = doc;
  const availability = normalizeAvailability(rest.availability, rest.inStock);
  return {
    ...rest,
    id: _id.toString(),
    availability,
    inStock: availability === "available",
  };
}

function slugify(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

export interface ProductQueryOptions {
  /** Exclude drafts (storefront). Admin callers omit this to see everything. */
  publishedOnly?: boolean;
}

/** Legacy docs have no `status`, so "not draft" means published. */
const PUBLISHED_FILTER = { status: { $ne: "draft" as const } };

export async function getAllProductsFromDb(
  options: ProductQueryOptions = {},
): Promise<Product[]> {
  const db = await getDb();
  if (!db) return [];

  try {
    const docs = await db
      .collection<StoredProduct>(COLLECTION)
      .find(options.publishedOnly ? PUBLISHED_FILTER : {})
      .sort({ catalogSortOrder: 1, updatedAt: -1, createdAt: -1 })
      .toArray();

    return docs.map((doc) => toProduct(doc as StoredProductDoc));
  } catch {
    return [];
  }
}

export async function getProductByIdFromDb(id: string): Promise<Product | null> {
  const db = await getDb();
  if (!db || !ObjectId.isValid(id)) return null;

  try {
    const doc = await db.collection<StoredProduct>(COLLECTION).findOne({ _id: new ObjectId(id) });
    return doc ? toProduct(doc as StoredProductDoc) : null;
  } catch {
    return null;
  }
}

export async function getProductByHandleFromDb(
  handle: string,
  options: ProductQueryOptions = {},
): Promise<Product | null> {
  const db = await getDb();
  if (!db) return null;

  try {
    const doc = await db
      .collection<StoredProduct>(COLLECTION)
      .findOne(options.publishedOnly ? { handle, ...PUBLISHED_FILTER } : { handle });
    return doc ? toProduct(doc as StoredProductDoc) : null;
  } catch {
    return null;
  }
}

export async function isHandleTakenInDb(handle: string, excludeId?: string): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;

  const filter: { handle: string; _id?: { $ne: ObjectId } } = { handle };
  if (excludeId && ObjectId.isValid(excludeId)) {
    filter._id = { $ne: new ObjectId(excludeId) };
  }

  const count = await db.collection<StoredProduct>(COLLECTION).countDocuments(filter);
  return count > 0;
}

export async function saveProductToDb(product: Product): Promise<Product> {
  const db = await getDb();
  if (!db) throw new Error("MongoDB is not configured");

  const handle = slugify(product.handle || product.title);
  if (!handle) throw new Error("Handle is required");

  const now = new Date().toISOString();
  const availability = normalizeAvailability(product.availability, product.inStock);
  const subcategory = product.subcategory?.trim().toLowerCase() || undefined;
  let sku = normalizeProductSku(product.sku, product.category);
  const collection = db.collection<StoredProduct>(COLLECTION);

  if (!sku) {
    const existing = await collection
      .find({ sku: { $type: "string", $ne: "" } }, { projection: { sku: 1, category: 1 } })
      .toArray();
    const next = nextSkuNumberForCategory(
      product.category,
      existing.map((doc) => doc.sku),
    );
    sku = buildSkuCore(product.category, next);
  }

  const compareAt =
    typeof product.compareAtPrice === "number" &&
    Number.isFinite(product.compareAtPrice) &&
    product.compareAtPrice > 0
      ? product.compareAtPrice
      : undefined;

  const fields: StoredProduct = {
    ...product,
    handle,
    image: product.image || product.images[0] || "",
    images: product.images.length > 0 ? product.images : product.image ? [product.image] : [],
    createdAt: product.createdAt || now,
    updatedAt: now,
    availability,
    inStock: availability === "available",
    status: product.status === "draft" ? "draft" : "published",
    subcategory,
    sku,
    compareAtPrice: compareAt,
  };
  if (!subcategory) {
    delete fields.subcategory;
  }
  if (typeof product.catalogSortOrder !== "number") {
    delete fields.catalogSortOrder;
  }
  if (compareAt === undefined) {
    delete fields.compareAtPrice;
  }

  if (product.id && ObjectId.isValid(product.id)) {
    const unsetFields: Record<string, ""> = {};
    if (!subcategory) unsetFields.subcategory = "";
    if (compareAt === undefined) unsetFields.compareAtPrice = "";
    await collection.updateOne(
      { _id: new ObjectId(product.id) },
      Object.keys(unsetFields).length > 0
        ? { $set: fields, $unset: unsetFields }
        : { $set: fields },
    );
    const updated = await collection.findOne({ _id: new ObjectId(product.id) });
    if (!updated) throw new Error("Product not found after update");
    return toProduct(updated as StoredProductDoc);
  }

  const result = await collection.insertOne(fields);
  const inserted = await collection.findOne({ _id: result.insertedId });
  if (!inserted) throw new Error("Product not found after insert");
  return toProduct(inserted as StoredProductDoc);
}

export async function deleteProductFromDb(id: string): Promise<boolean> {
  const db = await getDb();
  if (!db || !ObjectId.isValid(id)) return false;

  const result = await db.collection<StoredProduct>(COLLECTION).deleteOne({ _id: new ObjectId(id) });
  return result.deletedCount === 1;
}

export async function seedProductsToDb(products: Product[]): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("MongoDB is not configured");

  const collection = db.collection<StoredProduct>(COLLECTION);
  const existing = await collection.countDocuments();
  if (existing > 0) return 0;

  const now = new Date().toISOString();
  const docs: StoredProduct[] = products.map(({ id: _id, ...product }, index) => ({
    ...product,
    handle: slugify(product.handle || product.title),
    createdAt: product.createdAt || now,
    updatedAt: product.updatedAt || product.createdAt || now,
    catalogSortOrder: product.catalogSortOrder ?? index,
  }));

  const result = await collection.insertMany(docs);
  return result.insertedCount;
}

/** Point one product at a blob video and remove that URL from any other product. */
export async function assignProductVideoInDb(
  productId: string,
  videoUrl: string,
): Promise<boolean> {
  const db = await getDb();
  if (!db || !ObjectId.isValid(productId)) return false;

  const url = videoUrl.trim();
  if (!url) return false;

  const collection = db.collection<StoredProduct>(COLLECTION);
  const now = new Date().toISOString();

  await collection.updateMany(
    { videoUrl: url, _id: { $ne: new ObjectId(productId) } },
    { $unset: { videoUrl: "" }, $set: { updatedAt: now } },
  );

  const result = await collection.updateOne(
    { _id: new ObjectId(productId) },
    { $set: { videoUrl: url, updatedAt: now } },
  );

  return result.matchedCount === 1;
}

/** Persist drag-and-drop catalog order. `orderedIds` is first → last on the storefront. */
export async function reorderProductsInDb(orderedIds: string[]): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("MongoDB is not configured");

  const collection = db.collection<StoredProduct>(COLLECTION);
  const now = new Date().toISOString();
  const ops = orderedIds
    .filter((id) => ObjectId.isValid(id))
    .map((id, index) =>
      collection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { catalogSortOrder: index, updatedAt: now } },
      ),
    );

  if (ops.length === 0) return 0;
  const results = await Promise.all(ops);
  return results.reduce((sum, r) => sum + r.modifiedCount, 0);
}
