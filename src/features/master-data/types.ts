import type { Money } from "@/lib/money";
import type { ProductSetting, RateType } from "@/features/master-data/storefront";

/**
 * One image or video attached to a catalogue record — a product, a category,
 * a bundle or a featured collection. Nothing transactional carries media.
 *
 * Shaped like what an upload endpoint would hand back — an id and a URL to
 * render, plus the file's own name, type and size — so a real upload API can
 * replace features/master-data/media without the models changing.
 *
 * There is no upload endpoint yet, so in the mock `url` is one of two things:
 * a seeded image under /mock-media (see mock-data/media), or one the admin
 * picked, which is local to the browser — an image downscaled into a data URL
 * saved with the product, or a video as an object URL that lasts only as long
 * as the page. `url` is null for a video whose preview did not survive a
 * reload; its name, type and size still did.
 */
export interface MediaAsset {
  id: string;
  kind: "IMAGE" | "VIDEO";
  fileName: string;
  contentType: string;
  sizeBytes: number;
  url: string | null;
  /** Set for images uploaded to storage; shown wherever a small picture is enough. */
  thumbnailUrl?: string | null;
  width?: number | null;
  height?: number | null;
}

/** Shown wherever a record has no image — including every product in api mode. */
export const FALLBACK_IMAGE = "/mock-media/placeholder.svg";

/** The most a product or a bundle can carry, enforced by the form and the mock alike. */
export const PRODUCT_MEDIA_LIMITS = { images: 5, videos: 1 } as const;

/** A category or featured collection: one representative image, no video. */
export const CATALOGUE_MEDIA_LIMITS = { images: 1, videos: 0 } as const;

export interface MediaLimits {
  images: number;
  videos: number;
}

/**
 * What the storefront shows about a product beyond its name, price and images:
 * the spec table on a product page and the facets its catalogue filters by.
 * The names are the storefront's own, so one can be passed to the other as is.
 */
/** Feet and inches only. Older rows in centimetres or metres are converted when they are read. */
export const DIMENSION_UNITS = ["ft", "in"] as const;
export type DimensionUnit = (typeof DIMENSION_UNITS)[number];

/** A product's real size: length, width, height. Any side may be absent (a rug has no height); one unit covers all three. */
export interface ProductDimensions {
  length: number | null;
  width: number | null;
  height: number | null;
  unit: DimensionUnit;
}

export interface ProductStorefrontDetails {
  /** What the retail rate is counted in: per unit, per running foot or per square foot. */
  rateType: RateType;
  /**
   * An older free-text size note ("40 × 45 × 92 cm"). The product form no longer edits it
   * (it edits `dimensions`), and sends it back unchanged so saving never drops it.
   */
  size: string | null;
  /** Length, width and height with their unit. Absent in mock mode. */
  dimensions?: ProductDimensions | null;
  /** How much floor a roll or runner covers. Not edited in the form; sent back so a save keeps it. */
  maxCoverageSqft?: number | null;
  setting: ProductSetting | null;
  colours: string[];
  materials: string[];
  /** Upholstery or drape fabrics it can be ordered in. Empty for most products. */
  fabrics: string[];
  /** From MOODS; the storefront filters on these. */
  moods: string[];
  /** From THEMES; the storefront filters on these. */
  themes: string[];
  /**
   * The rest of the spec table, which differs by kind of product — "Seating
   * capacity" for a chair, "Power source" for a light. Keys are shown as
   * labels, in the order they were entered.
   */
  attributes: Record<string, string>;
}

/**
 * Started as a mirror of com.tentvaale.masterdata.api.ProductView, and has
 * since moved ahead of it: `genericName` and the wholesale/retail pair
 * are this UI's proposal, and the backend's single rentalRate and per-product
 * securityDeposit were dropped. A security deposit is taken per booking, on
 * the quotation, not per product.
 *
 * A product is filed under one category and one of that category's
 * sub-categories, stored as ids. The names are resolved when products are
 * listed, so renaming a category or sub-category reaches every product in it.
 * All four are nullable for legacy data: md_product.category_id is
 * deliberately not a foreign key ("keeping it loose here matches how products
 * reference categories in the legacy data, which has orphans"), so a product
 * with no category must still render. Saving one requires choosing both.
 */
export interface ProductView extends Partial<ProductStorefrontDetails> {
  id: string;
  companyId: string;
  sku: string;
  /** Who owns the stock behind this SKU: "Tentvaale", or a partner it sub-hires from. */
  skuOwner: string;
  name: string;
  /** What the product is, without its size or finish: "Canopy" for "10x10 Canopy". */
  genericName: string;
  /** For GST invoicing: 4, 6 or 8 digits. Empty when none has been entered. */
  hsnCode?: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  subCategoryId: string | null;
  subCategoryName: string | null;
  /** Per day. Not used in pricing yet: every quotation line is priced at retail. */
  wholesaleRate: Money;
  /** Per day, and the rate a quotation line is priced at. */
  retailRate: Money;
  /**
   * Whether the product comes in selectable variations (colour, size,
   * finish). Only a product with this set can have variants. It cannot be
   * unset while any exist, nor set while any of the product is held in a
   * warehouse or out on rent without a variant.
   */
  hasVariants: boolean;
  /** The "Repaint product" toggle: the product has a repaint button. Absent in mock mode. */
  repaintEnabled?: boolean;
  /** The most that can be ordered of the product, as stated by a product import; null: worked out from the stock. */
  maxOrderable?: number | null;
  /** Every product has at least one variant (the default, hidden while it is the only one). */
  variants: ProductVariantView[];
  /** The facets this product's variants vary on, in display order. Empty until the admin picks (the demo data has none). */
  axes?: VariantAxis[];
  /**
   * Images first, in the order they were added, then the video if any.
   * Optional because the real ProductView has no media: in api mode it is
   * always absent, so every reader must fall back rather than assume it.
   */
  media?: MediaAsset[];
  active: boolean;
}

/**
 * One version of a product — "Red", "6ft", "Large" — priced and stocked on its
 * own. Belongs to exactly one product; its name is unique within that product,
 * case-insensitively.
 *
 * Stock is not a field to edit here: it lives in the warehouse–product
 * relationship, which carries the variant, so a variant's stock is what its
 * warehouses hold. `stock` is that total, resolved when products are listed.
 */
export interface ProductVariantView {
  id: string;
  companyId: string;
  productId: string;
  name: string;
  /** Per day, like the product's own rates. */
  wholesaleRate: Money;
  retailRate: Money;
  /** Units across every warehouse. Read-only; written in the Stock grid. */
  stock: number;
  /** Generated as `<product SKU>-V01`, `-V02`. */
  sku?: string;
  isDefault?: boolean;
  active?: boolean;
  /** True when the variant sits on the product's axes (so the axes can no longer change). */
  hasAttributes?: boolean;
  /** The axes (facets) the variant has a value for, so what type it is. */
  attributeFacetIds?: string[];
  /** The variant's own picture (and its small version); none means the product's pictures show. */
  imageUrl?: string | null;
  thumbnailUrl?: string | null;
  /** The most that can be ordered, as stated by a product import; null means it is worked out from the stock. */
  maxOrderable?: number | null;
}

export interface VariantAxis {
  facetId: string;
  code: string;
  label: string;
}

/** A shared facet (colour, fabric, size ...) and its values: what an axis is picked from. */
export interface FacetOption {
  id: string;
  code: string;
  label: string;
  values: { id: string; value: string; active: boolean }[];
}

/** One cell of the combination grid: a value per axis, and the variant already holding it. */
export interface VariantCombination {
  valueIds: string[];
  label: string;
  existingVariantId: string | null;
}

export interface StockGrid {
  variants: { id: string; name: string; sku: string; active: boolean }[];
  warehouses: { id: string; name: string }[];
  cells: { variantId: string; warehouseId: string; quantity: number }[];
  /** What customers are shown: the sum of the active variants' cells. */
  shownToCustomers: number;
}

export interface CreateProductVariantRequest {
  name: string;
  wholesaleRate: number;
  retailRate: number;
}

export type UpdateProductVariantRequest = CreateProductVariantRequest;

/** How many of something sit in one warehouse. */
export interface ProductSetupStock {
  warehouseId: string;
  quantity: number;
}

export interface ProductSetupVariant {
  /** The variant being changed, when editing a product; a new one has none. */
  id?: string;
  /** Only for an existing variant: whether customers are offered it. */
  active?: boolean;
  /** What the variant differs by (Colour, Size ...); needed for a new variant. */
  type?: string;
  name: string;
  wholesaleRate: number;
  retailRate: number;
  stock: ProductSetupStock[];
  /** The variant's own picture; left out keeps it, an empty string removes it. */
  imageUrl?: string;
  thumbnailUrl?: string;
}

/**
 * Variants (each with its own type, for example Colour or Size) and stock, saved together with the product. A plain
 * product leaves `variants` out and puts its stock in `stock`.
 */
export interface ProductSetup {
  variants?: ProductSetupVariant[];
  stock?: ProductSetupStock[];
}

/** Every storefront detail is sent in full: on update, a list left empty is cleared. */
export interface CreateProductRequest extends ProductStorefrontDetails {
  /** An existing category. Must be active, unless the product is already in it. */
  categoryId: string;
  /** One of that category's sub-categories. */
  subCategoryId: string;
  /** Not sent by the form: a new product is numbered by the system (FUR-001), and a SKU never changes once given. */
  sku?: string;
  /** Who owns the stock behind the SKU; Tentvaale unless it is sub-hired from a partner. */
  skuOwner: string;
  name: string;
  genericName: string;
  /** Optional. Sent on every save: the backend replaces it, so leaving it out would erase it. */
  hsnCode?: string;
  description?: string;
  wholesaleRate: number;
  retailRate: number;
  hasVariants: boolean;
  repaintEnabled?: boolean;
  /** The full set to keep: on update, anything left out is removed. */
  media: MediaAsset[];
  /** Only when creating: variants and opening stock saved with the product. */
  setup?: ProductSetup;
}

/** The same fields as a create; every one is replaced. */
export type UpdateProductRequest = CreateProductRequest;

/**
 * Mirrors com.tentvaale.masterdata.internal.Category — there is no
 * CategoryView on the backend yet because MasterDataApi exposes no category
 * endpoint at all (CategoryRepository is only used internally to resolve a
 * product's categoryName). This shape is this UI's best guess at what a future
 * endpoint would return, kept close to the entity so nothing has to change
 * when the backend catches up.
 */
export interface CategoryView {
  id: string;
  companyId: string;
  name: string;
  active: boolean;
  /** One representative image, or none. Sub-categories carry no media. */
  media: MediaAsset[];
  /**
   * Its sub-categories, sorted by name. Stored apart from the category, each
   * pointing back by categoryId, and gathered here when categories are
   * listed. One level only: a sub-category has no sub-categories of its own.
   */
  subCategories: SubCategoryView[];
  /** What new products in this category have their SKU start with: FUR gives FUR-001. Absent in mock mode. */
  skuPrefix?: string | null;
}

/**
 * A finer grouping inside exactly one category — "Chandeliers" under
 * "Lighting". Every product is filed under one, alongside its category.
 */
export interface SubCategoryView {
  id: string;
  companyId: string;
  categoryId: string;
  name: string;
  /**
   * Switched off, its products are hidden from the storefront and nothing new
   * can be filed under it; products already there stay editable. A row saved
   * by an older mock store has no value, which means active.
   */
  active: boolean;
}

export interface CreateCategoryRequest {
  name: string;
  /** Names of sub-categories to create with it. Optional; none is valid. */
  subCategories?: string[];
  /** At most one image. On update, the full set to keep: an empty list removes it. */
  media: MediaAsset[];
  /** 2 to 6 letters or digits. Left out, the backend takes it from the name. */
  skuPrefix?: string;
}

export type CustomerType = "CUSTOMER" | "EVENT_PLANNER";

export type PlannerStatus = "PENDING" | "APPROVED" | "REJECTED";

/** An event planner's trade-pricing application and where it stands. */
export interface PlannerProfileView {
  customerId: string;
  customerName: string | null;
  businessName: string;
  yearsInBusiness: string | null;
  about: string | null;
  status: PlannerStatus;
  /** Set only while the status is REJECTED. */
  rejectionReason: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

/**
 * A back-office customer record (masterdata's md_customer). A storefront account is a separate
 * record linked 1:1 through `storefrontAccountId`; staff-created customers have none.
 *
 * The backend omits null fields, so everything but the first five is optional.
 */
export interface CustomerView {
  id: string;
  /** Null for a customer known only by a phone number (one who signed up on the storefront with a mobile number). */
  email: string | null;
  /** The person to contact. */
  fullName: string;
  /** The business they book for; null for an individual. */
  companyName?: string | null;
  phone: string | null;
  accountType: CustomerType;
  gstin?: string | null;
  /** Place of supply: decides CGST + SGST (the company's state) or IGST. Needed before a quotation is sent. */
  state?: string | null;
  addressLine?: string | null;
  postalCode?: string | null;
  active?: boolean;
  storefrontAccountId?: string | null;
  /** Present once the customer, an event planner, has applied for trade pricing. */
  plannerProfile?: PlannerProfileView | null;
  /**
   * For an event planner: the percentage taken off retail wherever they are priced (back-office quotations, and the storefront
   * when they are signed in). 20 unless staff set another.
   */
  plannerDiscountPercent?: number | null;
  /** For a regular customer: the percentage taken off retail wherever they are priced. 0 unless staff set one. */
  customerDiscountPercent?: number | null;
}

/**
 * Bundles, warehouses and trucks have no entity, no table and no endpoint —
 * masterdata's package-info names them as intended scope, and the V300
 * migration creates only md_category and md_product. These shapes are this
 * UI's own invention, kept minimal so there is little to unpick when the
 * backend defines the real ones.
 */
export interface BundleView extends BundleStorefrontDetails {
  id: string;
  companyId: string;
  /** TENT-BUN-001: given when the bundle is created, never changed. */
  sku?: string | null;
  name: string;
  /**
   * The existing products the bundle packages, each with how many of it, in
   * the order they were added. Stored as product ids and quantities only, so a
   * product edit reaches every bundle it is in, and a product can sit in any
   * number of bundles. At most one component per product.
   */
  components: BundleComponentView[];
  /**
   * The bundle's own price, set by hand. Deliberately not derived from its
   * components' rates: a bundle is a package deal, and what it sells for is a
   * pricing decision rather than a sum.
   */
  rentalRate: Money;
  /** Percent off the one-day sum, set by the admin (0 to 90). Real backend only. */
  discountPercent?: number;
  /** The one-day sum after the discount. Real backend only. */
  discountedPrice?: Money;
  /** Shown on the storefront beside the featured collections (while the bundle is active). Real backend only. */
  featured?: boolean;
  /** The bundle's own representative image, not a composite of its products'. */
  media: MediaAsset[];
  /**
   * The occasions it is styled for, in the occasions' own display order.
   * Stored as ids, so renaming an occasion renames it on every bundle.
   */
  occasions: BundleOccasionRef[];
  /** Inactive bundles stay on record but are not on the storefront. */
  active?: boolean;
}

/**
 * An occasion a bundle can be filed under — Haldi, Reception, Diwali. The
 * storefront's bundles page shows the active ones as its filter row, in
 * `sortOrder`. Switched off rather than deleted, like a category: bundles keep
 * an inactive occasion, it just stops being offered as a filter.
 *
 * This UI's own invention, like bundles: there is no backend for it.
 */
export interface BundleOccasionView {
  id: string;
  companyId: string;
  name: string;
  active: boolean;
  /** Position in the storefront's filter row, from 1. */
  sortOrder: number;
  /** How many bundles are filed under it. */
  bundleCount: number;
}

/** An occasion as a bundle shows it. */
export interface BundleOccasionRef {
  id: string;
  name: string;
  active: boolean;
}

export interface CreateBundleOccasionRequest {
  name: string;
}

export type UpdateBundleOccasionRequest = CreateBundleOccasionRequest;

/** How many occasions one bundle can be filed under. */
export const BUNDLE_OCCASION_LIMIT = 6;

/**
 * A bundle's storefront page: a one-line tagline under the name, a paragraph,
 * the guest range and setup time shown as facts, and a few highlight bullets.
 * The piece count the page also shows is the number of products in the
 * bundle, so it is not stored.
 */
export interface BundleStorefrontDetails {
  tagline: string | null;
  description: string | null;
  /** Free text, since the storefront says "200–500" as readily as "Home · up to 40". */
  guests: string | null;
  /** Free text: "10 hours". */
  setupTime: string | null;
  /** At most BUNDLE_HIGHLIGHT_LIMIT short lines, in display order. */
  highlights: string[];
  /** The real backend keeps the guest range and setup time as numbers; `guests` and `setupTime` are built from them. */
  guestMin?: number | null;
  guestMax?: number | null;
  setupHours?: number | null;
}

export const BUNDLE_HIGHLIGHT_LIMIT = 6;

/** One product in a bundle, resolved from the catalogue for display. */
export interface BundleComponentView {
  productId: string;
  productName: string;
  sku: string;
  /** A whole number of at least one. */
  quantity: number;
  /** What `quantity` counts: pieces, square feet or running feet. Absent when the source does not say. */
  rateType?: RateType;
  /** False once the product itself is deactivated; it stays in the bundle. */
  active: boolean;
  /** Set for a product that has variants: the one this line is. */
  variantId?: string | null;
  variantName?: string | null;
  /** The part of the event this line is for ("Entry Gate"); null for a line in no section. */
  sectionName?: string | null;
  /** A repaint product's colour in this set; null for a product sold in one colour. */
  colourId?: string | null;
  /** The only alternatives a customer may swap this line for (curated by staff). */
  swapOptions?: BundleSwapView[];
}

/** One curated alternative for a bundle line. */
export interface BundleSwapView {
  productId: string;
  productName: string;
  variantId?: string | null;
  variantName?: string | null;
}

/**
 * A curated, storefront-facing selection of existing products around a theme —
 * "Royal Wedding Collection". Unlike a bundle it has no price and is not quoted
 * as a package: it is presentation, and its products stay independent.
 *
 * Stored as an ordered list of product ids, so nothing is copied from a
 * product, a product can sit in any number of collections, and taking one out
 * of a collection touches only that list. `products` is resolved from the live
 * catalogue when collections are listed, in the collection's own order.
 *
 * This UI's own invention, like bundles: there is no backend for it.
 */
export interface FeaturedCollectionView {
  id: string;
  companyId: string;
  /** TENT-FC-001: given when the collection is created, never changed. */
  sku?: string | null;
  name: string;
  description: string | null;
  /** Inactive collections stay listed here, so they can be switched back on. */
  active: boolean;
  /** The collection's hero image, separate from its products' own. */
  media: MediaAsset[];
  /** The occasions the storefront recommends it for — "Wedding", "Sangeet". */
  bestFor: string[];
  /** The same occasions by id, for editing (real backend). */
  occasionIds?: string[];
  /** Its colour story, as one line: "Crimson · Antique gold · Ivory". */
  palette: string | null;
  products: FeaturedCollectionProduct[];
}

/** A product as a collection shows it: enough to render a chip, nothing more. */
export interface FeaturedCollectionProduct {
  productId: string;
  name: string;
  sku: string;
  /** The product's first image, if it has one. */
  imageUrl: string | null;
  /** False once the product itself is deactivated; it stays in the collection. */
  active: boolean;
}

export interface WarehouseView {
  id: string;
  companyId: string;
  name: string;
  /**
   * Street address the depot is actually at, as one free-text block.
   *
   * Kept as a single string rather than split into line1/line2/pincode because
   * nothing here consumes the parts: there is no geocoding, no route planning
   * and no printed label. `city` stays alongside it rather than being folded
   * in, because it is the field the table scans by and an address is not
   * reliably parseable back into one.
   */
  address: string;
  city: string;
  /** An inactive warehouse takes no new stock. */
  active?: boolean;
  /** Short upper-case code, unique per company; the start of every location code inside. Real backend only. */
  code?: string;
  contactPerson?: string;
  contactNumber?: string;
  description?: string;
  /** What the layout holds now; 0 for a warehouse with no layout. */
  zoneCount?: number;
  locationCount?: number;
  /** What is stored about where it is: the picked place and, above all, its state. Real backend only. */
  location?: WarehouseLocationRequest;
}

/**
 * One product held at one warehouse, and how many of it.
 *
 * A relationship rather than a list on WarehouseView, so the same product can
 * sit in several warehouses with independent counts and a product is never
 * copied into a warehouse. There is at most one of these per warehouse +
 * product + variant: adding one the warehouse already holds raises `quantity`,
 * and two variants of a product never share a count.
 * `productName` and `sku` are resolved for display, the way ProductView
 * resolves `categoryName`, and are not part of the relationship itself.
 */
export interface WarehouseProductView {
  warehouseId: string;
  productId: string;
  /**
   * The variant this stock is of, for a product that has variants. Null for a
   * product without them. A product cannot gain variants while it has stock
   * like this, so it is never left stranded under a product that demands one.
   */
  variantId: string | null;
  productName: string;
  variantName: string | null;
  quantity: number;
  /** How many of `quantity` are assigned to storage locations. Owned stock only. */
  placed?: number;
  /** The variant's SKU, or the product's when the line has no variant. Real backend only. */
  sku?: string;
}

/** A rental supplier. Admin-only: supplier identity is never shown on the storefront. */
export interface SupplierView {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  addressLine: string | null;
  city: string | null;
  /** The canonical state name, or null when none was given. */
  state: string | null;
  gstin: string | null;
  notes: string | null;
  /** Days between asking and the stock arriving. */
  leadTimeDays: number | null;
  /** The smallest quantity the supplier rents out in one go. */
  minimumOrderQuantity: number | null;
  active: boolean;
  /** How many different products it can provide right now (a count of 0 is not counted). */
  productCount: number;
  /** Units it can provide in all, right now. */
  totalUnits: number;
}

/**
 * How many of a product (or variant) a supplier can provide, at what price per unit, and when that was last
 * confirmed. Set, not added to.
 */
export interface SupplierStockView {
  supplierId: string;
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  /** The variant's SKU, or the product's when the line has no variant. */
  sku?: string;
  quantity: number;
  /** Price per unit for one rental, as agreed with the supplier. Null when none has been entered. */
  rate: number | null;
  /** When the line was last set, even to the same numbers. Null for a line that predates this. */
  confirmedAt: string | null;
}

/** A supplier tagged on a product or variant. A quantity of 0 is still a tag. */
export interface SupplierLinkView {
  supplierId: string;
  productId: string;
  variantId: string | null;
  quantity: number;
}

/** One change to what a supplier can provide. `previousQuantity` is null for the first entry of an item. */
export interface SupplierStockHistoryView {
  id: string;
  productId: string;
  productName: string;
  variantId: string | null;
  variantName: string | null;
  previousQuantity: number | null;
  newQuantity: number;
  previousRate: number | null;
  newRate: number | null;
  reason: string | null;
  changedBy: string | null;
  changedAt: string;
}

export interface TruckView {
  id: string;
  companyId: string;
  registration: string;
  /** Legacy computes load from product volume against this; neither is modelled. */
  capacityKg: number;
  /** An inactive truck is kept on record but not offered. */
  active?: boolean;
  /** One of the codes in `trucks.ts` (TEMPO, MINI_TRUCK, ...). Real backend only. */
  vehicleType?: string | null;
  make?: string | null;
  model?: string | null;
  /** Cargo space in cubic metres. */
  volumeCapacityM3?: number | null;
  notes?: string | null;
  /** In the workshop: still on the fleet, but not available to send out. */
  inMaintenance?: boolean;
}

// ---------------------------------------------------------------------------
// Write shapes for the modules the backend has not defined yet.
//
// Everything below this line describes an endpoint that does not exist. Four of
// these modules — categories, bundles, warehouses and trucks — have no
// controller at all, and customers have an entity but nothing admin-facing that
// reaches it, so there is no contract to mirror and these are this UI's
// proposal for one. They are kept deliberately dull: a create that takes the
// fields the view shows, an update that takes the same fields, and a delete
// that takes nothing. When the backend defines the real ones, the argument
// should be about field names, not about shape.
//
// The rules the mock enforces against them (unique names, a warehouse that is
// referenced refusing to be deleted, a category deactivating rather than
// vanishing) are likewise invented rather than mirrored — see mock-data/store.
// ---------------------------------------------------------------------------

/**
 * The category's name and the complete set of sub-categories it should have
 * afterwards. An entry with an id renames that sub-category, one without adds
 * a new one, and any current sub-category left out is removed — refused while
 * a product is still filed under it.
 */
export interface UpdateCategoryRequest {
  name: string;
  subCategories: { id?: string; name: string }[];
  media: MediaAsset[];
  /** Left out or blank keeps the current code; a new one only affects products created afterwards. */
  skuPrefix?: string;
}

/** What Google resolved for a picked address. Stored by the backend; the admin screens do not show it. */
export interface WarehouseLocationRequest {
  placeId?: string;
  latitude?: number;
  longitude?: number;
  postalCode?: string;
  state?: string;
  country?: string;
}

export interface CreateWarehouseRequest {
  name: string;
  /** Sent only when an address was picked from the search; leaving it out keeps what is stored. */
  location?: WarehouseLocationRequest;
  /** Sent on edit; leaving it out on the real backend means active. */
  active?: boolean;
  /** Required, like every other field a warehouse carries — see WarehouseView. */
  address: string;
  city: string;
  /** Left out: a new warehouse gets the next WHnnn and an edit keeps its code. Real backend only. */
  code?: string;
  contactPerson?: string;
  contactNumber?: string;
  description?: string;
}

export type UpdateWarehouseRequest = CreateWarehouseRequest;

/**
 * Adds `quantity` of a product to the warehouse in the path. The same call
 * both creates the relationship and tops it up, so there is no separate
 * "set quantity" and no way to remove a product from a warehouse.
 */
export interface AddWarehouseProductRequest {
  productId: string;
  /** Required when the product has variants; refused when it does not. */
  variantId?: string;
  /** A whole number of at least one. */
  quantity: number;
}

export interface CreateTruckRequest {
  registration: string;
  capacityKg: number;
  active?: boolean;
  vehicleType?: string;
  make?: string;
  model?: string;
  volumeCapacityM3?: number;
  notes?: string;
  inMaintenance?: boolean;
}

export interface SupplierRequest {
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  addressLine?: string;
  city?: string;
  /** A state or union territory in any spelling; the backend stores the canonical name. */
  state?: string;
  gstin?: string;
  notes?: string;
  leadTimeDays?: number;
  minimumOrderQuantity?: number;
  active?: boolean;
}

export interface SetSupplierStockRequest {
  productId: string;
  variantId?: string;
  /** Zero is allowed: the supplier has none right now. */
  quantity: number;
  /** Price per unit for one rental. Left out, the rate already agreed is kept. */
  rate?: number;
  /** Why the number changed, kept in the history. */
  reason?: string;
}

export type UpdateTruckRequest = CreateTruckRequest;

/** One of the company's own drivers, kept with the trucks under the same permissions. Real backend only. */
export interface DriverView {
  id: string;
  name: string;
  /** Ten digits, as the server keeps it. */
  phone: string;
  licenceNumber: string | null;
}

/** An edit replaces every field; an empty licence number clears it. */
export interface DriverRequest {
  name: string;
  phone: string;
  licenceNumber?: string;
}

/** The storefront details are replaced in full, like the component list. */
export interface CreateBundleRequest extends BundleStorefrontDetails {
  name: string;
  /**
   * The complete component list, at least one, in the order the storefront shows it. A product may be
   * listed more than once. On update, a line left out is removed from the bundle only. A product with
   * variants must name one; each line may list curated swap options and may sit in a section.
   */
  components: {
    productId: string;
    variantId?: string;
    quantity: number;
    swapOptions?: { productId: string; variantId?: string }[];
    sectionName?: string;
    /** A repaint product's colour in this set. */
    colourId?: string;
  }[];
  /**
   * Ignored by the real backend: a bundle's price is derived from its items (ADR-005), so it is
   * never typed in. Only the demo data still reads it.
   */
  rentalRate?: number;
  /** Percent off the one-day sum, 0 to 90. */
  discountPercent?: number;
  /** At most one image. On update, the full set to keep: an empty list removes it. */
  media: MediaAsset[];
  /**
   * Existing occasion ids, at most BUNDLE_OCCASION_LIMIT, none twice. An
   * occasion must be active to be added; one already on the bundle may stay.
   */
  occasionIds: string[];
}

export type UpdateBundleRequest = CreateBundleRequest;

export interface CreateFeaturedCollectionRequest {
  name: string;
  description?: string;
  /** Existing product ids, in display order. At least one; no repeats. */
  productIds: string[];
  /** The hero: at most one image. On update, an empty list removes it. */
  media: MediaAsset[];
  bestFor: string[];
  /** Occasion ids (real backend). When given, `bestFor` is ignored. */
  occasionIds?: string[];
  palette?: string;
}

/** The full product list to keep: a product left out is removed from the collection only. */
export type UpdateFeaturedCollectionRequest = CreateFeaturedCollectionRequest;

export interface CreateCustomerRequest {
  /** Optional, but a customer needs an email or a phone number. */
  email?: string;
  fullName: string;
  /** Blank for an individual. */
  companyName?: string;
  phone?: string;
  accountType: CustomerType;
  gstin?: string;
  state?: string;
  addressLine?: string;
  postalCode?: string;
  /** Event planners only: percentage off retail, 0 to 100. Left out, the backend keeps it (20 for a new planner). */
  plannerDiscountPercent?: number;
  /** Regular customers only: percentage off retail, 0 to 100. Left out, the backend keeps it (0 for a new customer). */
  customerDiscountPercent?: number;
}

export type UpdateCustomerRequest = CreateCustomerRequest;

// ---------------------------------------------------------------------------
// Payment setup (real backend only).
// ---------------------------------------------------------------------------

/** A way a customer can pay: Cash, UPI, Bank transfer. Switched off rather than deleted. */
export interface PaymentModeView {
  id: string;
  name: string;
  active: boolean;
}

export interface PaymentModeRequest {
  name: string;
  active?: boolean;
}

/** One instalment of a payment-terms template, as a share of the total. */
export interface PaymentTermsLine {
  description: string;
  percentage: number;
}

/** A reusable payment schedule, such as "50% on booking, 50% before the event". Lines add up to 100%. */
export interface PaymentTermsView {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  details: PaymentTermsLine[];
}

export interface PaymentTermsRequest {
  name: string;
  description?: string;
  active?: boolean;
  details: PaymentTermsLine[];
}

// ---- the archive -------------------------------------------------------------------------------

/** Mirrors ArchiveService.ArchivedCategory. Ids are the backend's own numbers. */
export interface ArchivedCategory {
  id: number;
  name: string;
  archivedAt: string | null;
  /** Its sub-categories, however they were archived. */
  subCategories: number;
  /** Archived products filed under them. */
  products: number;
}

export interface ArchivedSubCategory {
  id: number;
  name: string;
  categoryId: number;
  categoryName: string;
  /** Its category is archived too, so this cannot be restored until that is. */
  categoryArchived: boolean;
  archivedAt: string | null;
  /** Archived only because its category was; restoring the category brings it back. */
  archivedWithParent: boolean;
  products: number;
}

export interface ArchivedProduct {
  id: number;
  sku: string;
  name: string;
  subCategoryId: number;
  subCategoryName: string;
  categoryName: string;
  /** Its sub-category or category is archived too, so this cannot be restored until that is. */
  parentArchived: boolean;
  archivedAt: string | null;
  archivedWithParent: boolean;
  imageUrl: string | null;
}

/** Everything put away, from the backend's GET /archive. `productTotal` can be more than the products listed. */
export interface ArchiveView {
  categories: ArchivedCategory[];
  subCategories: ArchivedSubCategory[];
  products: ArchivedProduct[];
  productTotal: number;
}

/** What an archive action applies to; the segment the backend puts it under. */
export type ArchiveKind = "products" | "categories" | "sub-categories";

// ---------------------------------------------------------------------------
// Warehouse layout and stock placement (real backend only; mock mode has no layout)
// ---------------------------------------------------------------------------

/** The levels below a warehouse. A level may be skipped, e.g. a rack straight under a zone. */
export type LocationType = "ZONE" | "BAY" | "RACK" | "LEVEL";

export const LOCATION_TYPE_LABEL: Record<LocationType, string> = {
  ZONE: "Zone",
  BAY: "Bay / aisle",
  RACK: "Rack",
  LEVEL: "Level / bin",
};

/** Which types a new location may be created as under a parent of the given type (null: the warehouse). */
export const CHILD_TYPES: Record<LocationType | "WAREHOUSE", LocationType[]> = {
  WAREHOUSE: ["ZONE"],
  ZONE: ["BAY", "RACK", "LEVEL"],
  BAY: ["RACK", "LEVEL"],
  RACK: ["LEVEL"],
  LEVEL: [],
};

export interface StorageLocationView {
  id: string;
  warehouseId: string;
  parentId: string | null;
  type: LocationType;
  /** This node's own segment, e.g. R3. */
  code: string;
  name: string;
  /** Server-built path, e.g. WH001-A-01-R3-L2. */
  fullCode: string;
  active: boolean;
  childCount: number;
  /** Units placed at exactly this node, not below it. */
  units: number;
  /** Units placed at this node and everything below it: a zone of full racks is not empty. */
  unitsInside: number;
}

export interface LocationCrumb {
  id: string;
  type: LocationType;
  code: string;
  name: string;
  fullCode: string;
}

export interface LayoutSummary {
  zones: number;
  bays: number;
  racks: number;
  levels: number;
  total: number;
  unitsPlaced: number;
  unitsUnplaced: number;
}

/** Some units of a product or variant kept at one location. */
export interface StockAllocationView {
  id: string;
  warehouseId: string;
  warehouseName: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  locationType: LocationType;
  locationActive: boolean;
  /** Zone down to the location itself. */
  trail: LocationCrumb[];
  productId: string;
  productName: string;
  sku: string;
  variantId: string | null;
  variantName: string | null;
  variantSku: string | null;
  quantity: number;
}

export interface ListLocationsQuery {
  /** Children of this location; the zones when left out. */
  parentId?: string;
  /** Search the whole warehouse, whatever the level. Implied by `q` and `type`. */
  flat?: boolean;
  q?: string;
  type?: LocationType;
  active?: boolean;
  size?: number;
}

export interface CreateLocationRequest {
  type: LocationType;
  parentId?: string;
  code: string;
  name: string;
}

export interface UpdateLocationRequest {
  name: string;
  /** Left out keeps the code; the server refuses a change once the location has children or held stock. */
  code?: string;
  active?: boolean;
}

export interface PlaceStockRequest {
  productId: string;
  variantId?: string;
  locationId: string;
  /** The number kept at the location: a set, not an add. 0 removes the placement. */
  quantity: number;
}

export interface MoveStockRequest {
  productId: string;
  variantId?: string;
  fromLocationId: string;
  toLocationId: string;
  quantity: number;
}

export interface AllocationQuery {
  locationId?: string;
  /** With a location: include everything below it (default true). */
  subtree?: boolean;
  productId?: string;
  variantId?: string;
  q?: string;
}
