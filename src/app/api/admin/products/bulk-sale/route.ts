import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { isAuthenticated } from "@/lib/admin/auth";
import { isMongoConfigured } from "@/config/env";
import { PRODUCT_CATEGORIES } from "@/config/product-categories";
import { isValidSubcategory } from "@/config/product-subcategories";
import {
  applyCategorySaleInDb,
  clearCategorySaleInDb,
  type CategorySaleMode,
} from "@/lib/mongodb/products";

interface BulkSaleBody {
  action?: "apply" | "clear";
  category?: string;
  subcategory?: string | null;
  mode?: CategorySaleMode;
  value?: number;
}

export async function POST(request: NextRequest) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { error: "MongoDB is not configured. Set MONGODB_URI in environment variables." },
      { status: 503 },
    );
  }

  let body: BulkSaleBody;
  try {
    body = (await request.json()) as BulkSaleBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const action = body.action;
  if (action !== "apply" && action !== "clear") {
    return NextResponse.json({ error: "Action must be apply or clear" }, { status: 400 });
  }

  const category = body.category?.trim();
  if (!category || !PRODUCT_CATEGORIES.some((c) => c.value === category)) {
    return NextResponse.json({ error: "Choose a valid category" }, { status: 400 });
  }

  const subcategory = body.subcategory?.trim().toLowerCase() || undefined;
  if (subcategory && !isValidSubcategory(category, subcategory)) {
    return NextResponse.json(
      { error: "Subcategory does not belong to this category" },
      { status: 400 },
    );
  }

  try {
    if (action === "clear") {
      const result = await clearCategorySaleInDb({ category, subcategory });
      revalidateTag("products", "max");
      return NextResponse.json(result);
    }

    const mode: CategorySaleMode = body.mode === "amount" ? "amount" : "percent";
    const value = Number(body.value);
    if (!Number.isFinite(value) || value <= 0) {
      return NextResponse.json({ error: "Enter a discount greater than zero" }, { status: 400 });
    }
    if (mode === "percent" && value >= 100) {
      return NextResponse.json({ error: "Percent must be below 100" }, { status: 400 });
    }

    const result = await applyCategorySaleInDb({ category, subcategory, mode, value });
    revalidateTag("products", "max");
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bulk sale failed" },
      { status: 500 },
    );
  }
}
