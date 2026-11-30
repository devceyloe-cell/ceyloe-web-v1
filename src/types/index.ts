export interface GemstoneSpec {
  carat?: string;
  caratWeight?: number;
  color?: string;
  clarity?: string;
  cut?: string;
  shape?: string;
  dimensions?: string;
  origin?: string;
  treatment?: string;
  certification?: string;
  certificateNumber?: string;
}

/** Storefront availability — drives Sold out / Hold banners and purchase buttons. */
export type ProductAvailability = "available" | "sold_out" | "hold";

/** Draft products are saved in admin but hidden from the storefront. Missing = published. */
export type ProductStatus = "draft" | "published";

export interface Product {
  id: string;
  handle: string;
  /** Store number only (without CEY-); customers see CEY-{sku}. */
  sku?: string;
  title: string;
  description: string;
  /** Current sell / charge amount (AUD catalog). */
  price: number;
  /** List price for strikethrough when greater than `price`. */
  compareAtPrice?: number;
  currency: string;
  category: string;
  /**
   * Colour/variety slug for catalog filters (`?color=`).
   * Free-text display colour stays in `specs.color` (e.g. "Hot Pink").
   */
  subcategory?: string;
  image: string;
  images: string[];
  videoUrl?: string;
  featured?: boolean;
  isNew?: boolean;
  createdAt?: string;
  /** Bumped on every admin save — used for “Recently updated” catalog sort. */
  updatedAt?: string;
  /**
   * Manual storefront order (0 = first). Set via admin drag-and-drop.
   * When present, takes priority over date sorts for the default catalog view.
   */
  catalogSortOrder?: number;
  specs: GemstoneSpec;
  certificationUrl?: string;
  /** Prefer this over inStock. Legacy products may only have inStock. */
  availability?: ProductAvailability;
  /** `draft` hides the product from customers. Undefined is treated as published. */
  status?: ProductStatus;
  /** Kept in sync with availability === "available" for older code paths. */
  inStock: boolean;
}

export interface Testimonial {
  id: string;
  name: string;
  location: string;
  quote: string;
  rating: number;
  product?: string;
  date?: string;
}

export interface Certification {
  id: string;
  title: string;
  description: string;
  icon: string;
}

export interface HeroContent {
  headline: string;
  subheadline: string;
  ctaLabel: string;
  ctaHref: string;
}

export interface BrandStory {
  title: string;
  paragraphs: string[];
  image: string;
}

export interface SiteContent {
  hero: HeroContent;
  brandStory: BrandStory;
  testimonials: Testimonial[];
  certifications: Certification[];
}

export interface CatalogFilters {
  category?: string;
  /** One colour, or several (`?color=green&color=teal`) — matches any. */
  color?: string | string[];
  shape?: string;
  origin?: string;
  minPrice?: number;
  maxPrice?: number;
  minCarat?: number;
  maxCarat?: number;
  sort?: "price-asc" | "price-desc" | "newest" | "updated" | "featured" | "manual";
  search?: string;
}

export interface BlogPost {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  readTime: string;
  publishedAt: string;
  image: string;
  content: string[];
}

export interface PortfolioItem {
  id: string;
  title: string;
  description: string;
  image: string;
  category: string;
  stone?: string;
  metal?: string;
}

export interface RecommendRequest {
  budget?: number;
  color?: string;
  shape?: string;
  minCarat?: number;
  occasion?: string;
}

export interface RecommendResult {
  products: Product[];
  message: string;
}
