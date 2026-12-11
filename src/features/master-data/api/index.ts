import { ApiError } from "@/services/api-client";
import { IS_MOCK } from "@/services/data-source";
import * as backend from "@/features/master-data/api/backend";
import type { ArchiveKind, ArchiveView } from "@/features/master-data/types";
import type { ImportOutcome, ImportPreview } from "@/features/master-data/productImport";
import type { WarehouseImportOutcome, WarehouseImportPreview } from "@/features/master-data/warehouseImport";
import {
  mockAddProductToWarehouse,
  mockCreateBundle,
  mockCreateBundleOccasion,
  mockCreateCategory,
  mockCreateCustomer,
  mockCreateFeaturedCollection,
  mockCreateProduct,
  mockCreateProductVariant,
  mockCreateTruck,
  mockCreateWarehouse,
  mockDeactivateCategory,
  mockDeleteBundle,
  mockDeleteProductVariant,
  mockDeleteTruck,
  mockDeleteWarehouse,
  mockGetCustomer,
  mockListBundleOccasions,
  mockListBundles,
  mockListCategories,
  mockListCustomers,
  mockListFeaturedCollections,
  mockListProducts,
  mockListTrucks,
  mockListWarehouseProducts,
  mockListWarehouses,
  mockReorderBundleOccasions,
  mockSetBundleOccasionActive,
  mockUpdateBundle,
  mockUpdateBundleOccasion,
  mockUpdateCategory,
  mockSetFeaturedCollectionActive,
  mockUpdateCustomer,
  mockUpdateFeaturedCollection,
  mockUpdateProduct,
  mockUpdateProductVariant,
  mockUpdateTruck,
  mockUpdateWarehouse,
} from "@/mock-data/store";
import type {
  AddWarehouseProductRequest,
  AllocationQuery,
  CreateLocationRequest,
  LayoutSummary,
  ListLocationsQuery,
  LocationCrumb,
  MoveStockRequest,
  PlaceStockRequest,
  StockAllocationView,
  StorageLocationView,
  UpdateLocationRequest,
  FacetOption,
  StockGrid,
  VariantCombination,
  BundleOccasionView,
  BundleView,
  CategoryView,
  SubCategoryView,
  CreateBundleOccasionRequest,
  CreateBundleRequest,
  CreateCategoryRequest,
  CreateCustomerRequest,
  CreateFeaturedCollectionRequest,
  CreateProductRequest,
  CreateProductVariantRequest,
  CreateTruckRequest,
  CreateWarehouseRequest,
  CustomerView,
  DriverRequest,
  DriverView,
  FeaturedCollectionView,
  PaymentModeRequest,
  PaymentModeView,
  PaymentTermsRequest,
  PaymentTermsView,
  PlannerProfileView,
  SetSupplierStockRequest,
  SupplierRequest,
  SupplierLinkView,
  SupplierStockHistoryView,
  SupplierStockView,
  SupplierView,
  ProductVariantView,
  ProductView,
  TruckView,
  UpdateBundleOccasionRequest,
  UpdateBundleRequest,
  UpdateCategoryRequest,
  UpdateCustomerRequest,
  UpdateFeaturedCollectionRequest,
  UpdateProductRequest,
  UpdateProductVariantRequest,
  UpdateTruckRequest,
  UpdateWarehouseRequest,
  WarehouseProductView,
  WarehouseView,
} from "@/features/master-data/types";

/**
 * Returns ACTIVE products only — the backend query is
 * findByCompanyIdAndActiveTrueOrderByNameAsc, already sorted by name. There is
 * no paging, no filter and no way to list inactive products yet, so the table
 * sorts and filters client-side over the full set.
 */
const VARIANTS_NEED_BACKEND = "Variants and stock grids need the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.";
const variantsNeedBackend = <T>() => Promise.reject<T>(new ApiError(VARIANTS_NEED_BACKEND, 422));

export const listFacetOptions = (signal?: AbortSignal) =>
  IS_MOCK ? variantsNeedBackend<FacetOption[]>() : backend.listFacetOptions(signal);
export const setProductAxes = (productId: string, facetIds: string[]) =>
  IS_MOCK ? variantsNeedBackend<ProductView>() : backend.setProductAxes(productId, facetIds);
export const listVariantCombinations = (productId: string, signal?: AbortSignal) =>
  IS_MOCK ? variantsNeedBackend<VariantCombination[]>() : backend.listVariantCombinations(productId, signal);
export const generateVariants = (productId: string, combinations: string[][]) =>
  IS_MOCK ? variantsNeedBackend<ProductVariantView[]>() : backend.generateVariants(productId, combinations);
export const setVariantActive = (variantId: string, active: boolean) =>
  IS_MOCK ? variantsNeedBackend<ProductVariantView>() : backend.setVariantActive(variantId, active);
export const getStockGrid = (productId: string, signal?: AbortSignal) =>
  IS_MOCK ? variantsNeedBackend<StockGrid>() : backend.getStockGrid(productId, signal);
export const saveStockGrid = (
  productId: string,
  cells: { variantId: string; warehouseId: string; quantity: number }[],
) => (IS_MOCK ? variantsNeedBackend<StockGrid>() : backend.saveStockGrid(productId, cells));

/**
 * Warehouse layout (zone, bay, rack, level) and stock placement. Real backend only: the mock store
 * has no layout, so in mock mode these reject the way the variant and stock-grid calls above do.
 */
const LAYOUT_NEEDS_BACKEND = "Warehouse layouts need the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.";
const layoutNeedsBackend = <T>() => Promise.reject<T>(new ApiError(LAYOUT_NEEDS_BACKEND, 422));

export const listLocations = (warehouseId: string, filter?: ListLocationsQuery, signal?: AbortSignal) =>
  IS_MOCK ? layoutNeedsBackend<StorageLocationView[]>() : backend.listLocations(warehouseId, filter, signal);
export const getLocation = (warehouseId: string, locationId: string, signal?: AbortSignal) =>
  IS_MOCK
    ? layoutNeedsBackend<{ location: StorageLocationView; ancestors: LocationCrumb[] }>()
    : backend.getLocation(warehouseId, locationId, signal);
export const getLayoutSummary = (warehouseId: string, signal?: AbortSignal) =>
  IS_MOCK ? layoutNeedsBackend<LayoutSummary>() : backend.getLayoutSummary(warehouseId, signal);
export const createLocation = (warehouseId: string, request: CreateLocationRequest) =>
  IS_MOCK ? layoutNeedsBackend<StorageLocationView>() : backend.createLocation(warehouseId, request);
export const updateLocation = (warehouseId: string, locationId: string, request: UpdateLocationRequest) =>
  IS_MOCK ? layoutNeedsBackend<StorageLocationView>() : backend.updateLocation(warehouseId, locationId, request);
export const deleteLocation = (warehouseId: string, locationId: string) =>
  IS_MOCK ? layoutNeedsBackend<void>() : backend.deleteLocation(warehouseId, locationId);
export const listAllocations = (warehouseId: string, filter?: AllocationQuery, signal?: AbortSignal) =>
  IS_MOCK ? layoutNeedsBackend<StockAllocationView[]>() : backend.listAllocations(warehouseId, filter, signal);
export const placeStock = (warehouseId: string, request: PlaceStockRequest) =>
  IS_MOCK ? layoutNeedsBackend<StockAllocationView | null>() : backend.placeStock(warehouseId, request);
export const moveStock = (warehouseId: string, request: MoveStockRequest) =>
  IS_MOCK ? layoutNeedsBackend<StockAllocationView>() : backend.moveStock(warehouseId, request);

/** Real backend only: the Excel file is built by the server. */
export function exportProducts(
  request: backend.ProductExportRequest,
  signal?: AbortSignal,
): Promise<{ blob: Blob; filename: string }> {
  if (IS_MOCK) return Promise.reject(new ApiError("This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.exportProducts(request, signal);
}

/** Real backend only: the Excel file is read and checked by the server. */
export function previewProductImport(file: File, signal?: AbortSignal): Promise<ImportPreview> {
  if (IS_MOCK) return Promise.reject(new ApiError("This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.previewProductImport(file, signal);
}

/** Real backend only: the warehouse and stock workbook is made and read by the server. */
export function downloadWarehouseImportTemplate(signal?: AbortSignal): Promise<{ blob: Blob; filename: string }> {
  if (IS_MOCK) return Promise.reject(new ApiError("This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.downloadWarehouseImportTemplate(signal);
}

export function previewWarehouseImport(file: File, signal?: AbortSignal): Promise<WarehouseImportPreview> {
  if (IS_MOCK) return Promise.reject(new ApiError("This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.previewWarehouseImport(file, signal);
}

export function importWarehouses(file: File, fingerprint: string | undefined): Promise<WarehouseImportOutcome> {
  if (IS_MOCK) return Promise.reject(new ApiError("This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.importWarehouses(file, fingerprint);
}

export function importProducts(file: File, fingerprint: string | undefined): Promise<ImportOutcome> {
  if (IS_MOCK) return Promise.reject(new ApiError("This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.importProducts(file, fingerprint);
}

/** Variant pictures by variant id; empty in mock mode, where variants have no pictures of their own. */
export function listVariantImages(signal?: AbortSignal): Promise<backend.VariantImage[]> {
  if (IS_MOCK) return Promise.resolve([]);
  return backend.listVariantImages(signal);
}

export function listProducts(
  signal?: AbortSignal,
  options?: { includeInactive?: boolean },
): Promise<ProductView[]> {
  if (IS_MOCK) return mockListProducts();
  return backend.listProducts(signal, options?.includeInactive);
}

/** One product with its variants; a list row has none, so screens showing variants load the product itself. */
export async function getProduct(productId: string, signal?: AbortSignal): Promise<ProductView> {
  if (!IS_MOCK) return backend.getProduct(productId, signal);
  const product = (await mockListProducts()).find((item) => item.id === productId);
  if (!product) throw new ApiError("Product not found", 404);
  return product;
}

/** Inactive products stay on record but leave pickers and the storefront. Real backend only. */
export function setProductActive(productId: string, active: boolean): Promise<void> {
  if (IS_MOCK) return Promise.reject(new ApiError("This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.setProductActive(productId, active);
}

/** 422 if the SKU already exists for this company (case-insensitive). */
export function createProduct(request: CreateProductRequest): Promise<ProductView> {
  if (IS_MOCK) return mockCreateProduct(request);
  return backend.createProduct(request);
}

/**
 * MasterDataApi has no product update endpoint yet, so this path is a guess
 * following the same PUT /{resource}/{id} shape as the other master-data
 * writes; it will 404 in api mode until the backend adds it. 422 if the new SKU
 * belongs to another product, or for a sub-category outside the chosen category.
 */
export function updateProduct(
  productId: string,
  request: UpdateProductRequest,
): Promise<ProductView> {
  if (IS_MOCK) return mockUpdateProduct(productId, request);
  return backend.updateProduct(productId, request);
}

/**
 * Variants have no backend either. They sit under their product, as
 * /products/{id}/variants, and 404 in api mode. Every write is refused with a
 * 422 unless the product has hasVariants set, and the name must be unique
 * within the product. A variant's stock is not written here: it is added per
 * warehouse, through addProductToWarehouse.
 */
export function createProductVariant(
  productId: string,
  request: CreateProductVariantRequest,
): Promise<ProductVariantView> {
  if (IS_MOCK) return mockCreateProductVariant(productId, request);
  return backend.createProductVariant(productId, request);
}

export function updateProductVariant(
  productId: string,
  variantId: string,
  request: UpdateProductVariantRequest,
): Promise<ProductVariantView> {
  if (IS_MOCK) return mockUpdateProductVariant(productId, variantId, request);
  return backend.updateProductVariant(productId, variantId, request);
}

/** Leaves the product alone. 422 while a warehouse still holds stock of the variant. */
export function deleteProductVariant(productId: string, variantId: string): Promise<void> {
  if (IS_MOCK) return mockDeleteProductVariant(productId, variantId);
  return backend.deleteProductVariant(productId, variantId);
}

/**
 * MasterDataApi has no category endpoint yet — CategoryRepository is only used
 * internally to resolve a product's categoryName. This path is this UI's guess
 * at where the backend would expose it, following the same
 * /admin/master-data/{resource} shape as products; it will 404 in api mode
 * until the backend adds it.
 */
export function listCategories(signal?: AbortSignal): Promise<CategoryView[]> {
  if (IS_MOCK) return mockListCategories();
  return backend.listCategories(signal);
}

export function createCategory(request: CreateCategoryRequest): Promise<CategoryView> {
  if (IS_MOCK) return mockCreateCategory(request);
  return backend.createCategory(request);
}

/**
 * Customers are master-data records (md_customer), served by CustomerAdminController. The list
 * is every customer of the company, ordered by name, and is searched in the browser.
 */
export function listCustomers(signal?: AbortSignal): Promise<CustomerView[]> {
  if (IS_MOCK) return mockListCustomers();
  return backend.listCustomers(signal);
}

/**
 * One customer by its id — the stable reference quotations, orders, deposits
 * and credit notes store. Customers are never deleted, so an id issued once
 * resolves for good; 404 means it was never issued.
 */
export function getCustomer(customerId: string, signal?: AbortSignal): Promise<CustomerView> {
  if (IS_MOCK) return mockGetCustomer(customerId);
  return backend.getCustomer(customerId, signal);
}

export function listBundles(signal?: AbortSignal): Promise<BundleView[]> {
  if (IS_MOCK) return mockListBundles();
  return backend.listBundles(signal);
}

export function listWarehouses(signal?: AbortSignal): Promise<WarehouseView[]> {
  if (IS_MOCK) return mockListWarehouses();
  return backend.listWarehouses(signal);
}

export function listTrucks(signal?: AbortSignal): Promise<TruckView[]> {
  if (IS_MOCK) return mockListTrucks();
  return backend.listTrucks(signal);
}

// ---------------------------------------------------------------------------
// Writes against endpoints that do not exist yet.
//
// Every call below follows the REST shape products already uses —
// POST /{resource}, PUT /{resource}/{id}, DELETE /{resource}/{id} — so that
// when the backend defines these modules the client is already pointing at the
// obvious place. All of them 404 in api mode today. The rules they can fail on
// are enforced in mock-data/store and described there.
// ---------------------------------------------------------------------------

export function updateCategory(
  categoryId: string,
  request: UpdateCategoryRequest,
): Promise<CategoryView> {
  if (IS_MOCK) return mockUpdateCategory(categoryId, request);
  return backend.updateCategory(categoryId, request);
}

/**
 * Deactivates rather than deletes. md_category is a real table that products
 * point at loosely — category_id is deliberately not a foreign key, because the
 * legacy data has orphans — so removing a row would silently re-orphan every
 * product using it. CategoryView already carries `active`, and the list returns
 * active categories only, so deactivating is both the smaller change and the
 * one the existing shape was built for.
 */
export function deactivateCategory(categoryId: string): Promise<CategoryView> {
  if (IS_MOCK) return mockDeactivateCategory(categoryId);
  return backend.deactivateCategory(categoryId);
}

/** The reverse of deactivateCategory; its sub-categories come back with it. Real backend only. */
export function activateCategory(categoryId: string): Promise<CategoryView> {
  if (IS_MOCK) return Promise.reject(new ApiError("This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.activateCategory(categoryId);
}

/** Switches one sub-category off or back on; see SubCategoryView.active. Real backend only. */
export function setSubCategoryActive(subCategoryId: string, active: boolean): Promise<SubCategoryView> {
  if (IS_MOCK) return Promise.reject(new ApiError("This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.setSubCategoryActive(subCategoryId, active);
}

export function createWarehouse(request: CreateWarehouseRequest): Promise<WarehouseView> {
  if (IS_MOCK) return mockCreateWarehouse(request);
  return backend.createWarehouse(request);
}

export function updateWarehouse(
  warehouseId: string,
  request: UpdateWarehouseRequest,
): Promise<WarehouseView> {
  if (IS_MOCK) return mockUpdateWarehouse(warehouseId, request);
  return backend.updateWarehouse(warehouseId, request);
}

/** 422 when a dispatch or return still points at it. Deleting also removes the stock it held. */
export function deleteWarehouse(warehouseId: string): Promise<void> {
  if (IS_MOCK) return mockDeleteWarehouse(warehouseId);
  return backend.deleteWarehouse(warehouseId);
}

/** Sorted by product name. 404 if the warehouse does not exist. Backend path: /warehouses/{id}/stock. */
export function listWarehouseProducts(
  warehouseId: string,
  signal?: AbortSignal,
): Promise<WarehouseProductView[]> {
  if (IS_MOCK) return mockListWarehouseProducts(warehouseId);
  return backend.listWarehouseProducts(warehouseId, signal);
}

/**
 * Adds stock of a product to a warehouse, creating the warehouse–product
 * relationship or raising its quantity if the warehouse already holds that
 * product. 422 for an inactive warehouse or a product that needs a variant; 400 for a
 * quantity below 1.
 */
export function addProductToWarehouse(
  warehouseId: string,
  request: AddWarehouseProductRequest,
): Promise<WarehouseProductView> {
  if (IS_MOCK) return mockAddProductToWarehouse(warehouseId, request);
  return backend.addProductToWarehouse(warehouseId, request);
}

export function createTruck(request: CreateTruckRequest): Promise<TruckView> {
  if (IS_MOCK) return mockCreateTruck(request);
  return backend.createTruck(request);
}

export function updateTruck(truckId: string, request: UpdateTruckRequest): Promise<TruckView> {
  if (IS_MOCK) return mockUpdateTruck(truckId, request);
  return backend.updateTruck(truckId, request);
}

export function deleteTruck(truckId: string): Promise<void> {
  if (IS_MOCK) return mockDeleteTruck(truckId);
  return backend.deleteTruck(truckId);
}

const DRIVERS_NEED_BACKEND = "Drivers need the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.";

/** The company's own drivers, by name. The demo data has none. */
export function listDrivers(signal?: AbortSignal): Promise<DriverView[]> {
  if (IS_MOCK) return Promise.resolve([]);
  return backend.listDrivers(signal);
}

/** 422 when the number is not a mobile number, or another driver already has it. */
export function createDriver(request: DriverRequest): Promise<DriverView> {
  if (IS_MOCK) return Promise.reject(new ApiError(DRIVERS_NEED_BACKEND, 422));
  return backend.createDriver(request);
}

export function updateDriver(driverId: string, request: DriverRequest): Promise<DriverView> {
  if (IS_MOCK) return Promise.reject(new ApiError(DRIVERS_NEED_BACKEND, 422));
  return backend.updateDriver(driverId, request);
}

/** Always allowed: a challan keeps its own copy of the driver's name and phone. */
export function deleteDriver(driverId: string): Promise<void> {
  if (IS_MOCK) return Promise.reject(new ApiError(DRIVERS_NEED_BACKEND, 422));
  return backend.deleteDriver(driverId);
}

export function createBundle(request: CreateBundleRequest): Promise<BundleView> {
  if (IS_MOCK) return mockCreateBundle(request);
  return backend.createBundle(request);
}

export function updateBundle(bundleId: string, request: UpdateBundleRequest): Promise<BundleView> {
  if (IS_MOCK) return mockUpdateBundle(bundleId, request);
  return backend.updateBundle(bundleId, request);
}

/** Inactive bundles stay on record but leave the storefront. Real backend only. */
export function setBundleActive(bundleId: string, active: boolean): Promise<BundleView> {
  if (IS_MOCK) return Promise.reject(new ApiError("This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.setBundleActive(bundleId, active);
}

export function setBundleFeatured(bundleId: string, featured: boolean): Promise<BundleView> {
  if (IS_MOCK) return Promise.reject(new ApiError("This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.setBundleFeatured(bundleId, featured);
}

export function deleteBundle(bundleId: string): Promise<void> {
  if (IS_MOCK) return mockDeleteBundle(bundleId);
  return backend.deleteBundle(bundleId);
}

/**
 * The storefront's occasion filter row (backend: /occasions, shared with products and
 * collections). Every occasion is returned, shown or hidden, in display order.
 */
export function listBundleOccasions(signal?: AbortSignal): Promise<BundleOccasionView[]> {
  if (IS_MOCK) return mockListBundleOccasions();
  return backend.listBundleOccasions(signal);
}

/** 422 for a blank or taken name. A new occasion is shown, at the end of the row. */
export function createBundleOccasion(
  request: CreateBundleOccasionRequest,
): Promise<BundleOccasionView> {
  if (IS_MOCK) return mockCreateBundleOccasion(request);
  return backend.createBundleOccasion(request);
}

export function updateBundleOccasion(
  occasionId: string,
  request: UpdateBundleOccasionRequest,
): Promise<BundleOccasionView> {
  if (IS_MOCK) return mockUpdateBundleOccasion(occasionId, request);
  return backend.updateBundleOccasion(occasionId, request);
}

/** Same activate/deactivate shape as featured collections. */
export function setBundleOccasionActive(
  occasionId: string,
  active: boolean,
): Promise<BundleOccasionView> {
  if (IS_MOCK) return mockSetBundleOccasionActive(occasionId, active);
  return backend.setBundleOccasionActive(occasionId, active);
}

/** Every occasion id, in the new display order. */
export function reorderBundleOccasions(occasionIds: string[]): Promise<BundleOccasionView[]> {
  if (IS_MOCK) return mockReorderBundleOccasions(occasionIds);
  return backend.reorderBundleOccasions(occasionIds);
}

/**
 * Featured collections: curated product selections for the storefront (backend:
 * /featured-collections, ADR-008). Every collection is returned, active or not, sorted by name.
 */
export function listFeaturedCollections(signal?: AbortSignal): Promise<FeaturedCollectionView[]> {
  if (IS_MOCK) return mockListFeaturedCollections();
  return backend.listFeaturedCollections(signal);
}

/** 422 for a taken name, no products, a repeated product or an inactive one. */
export function createFeaturedCollection(
  request: CreateFeaturedCollectionRequest,
): Promise<FeaturedCollectionView> {
  if (IS_MOCK) return mockCreateFeaturedCollection(request);
  return backend.createFeaturedCollection(request);
}

/** Replaces the product list; a product left out leaves the collection, nothing more. */
export function updateFeaturedCollection(
  collectionId: string,
  request: UpdateFeaturedCollectionRequest,
): Promise<FeaturedCollectionView> {
  if (IS_MOCK) return mockUpdateFeaturedCollection(collectionId, request);
  return backend.updateFeaturedCollection(collectionId, request);
}

/** Same activate/deactivate shape as categories, which also switch off rather than delete. */
export function setFeaturedCollectionActive(
  collectionId: string,
  active: boolean,
): Promise<FeaturedCollectionView> {
  if (IS_MOCK) return mockSetFeaturedCollectionActive(collectionId, active);
  return backend.setFeaturedCollectionActive(collectionId, active);
}

/** 422 if the email already belongs to another customer of this company (case-insensitive). */
export function createCustomer(request: CreateCustomerRequest): Promise<CustomerView> {
  if (IS_MOCK) return mockCreateCustomer(request);
  return backend.createCustomer(request);
}

/**
 * 422 for another customer's email, or for turning an event planner who has applied back into a
 * plain customer.
 */
export function updateCustomer(
  customerId: string,
  request: UpdateCustomerRequest,
): Promise<CustomerView> {
  if (IS_MOCK) return mockUpdateCustomer(customerId, request);
  return backend.updateCustomer(customerId, request);
}

/**
 * Only a customer nothing refers to: 422 with the reason when quotations, orders or credit notes do (deactivate the
 * account instead). Their planner application goes with them.
 */
export function deleteCustomer(customerId: string): Promise<void> {
  if (IS_MOCK) return Promise.reject(new ApiError("Deleting a customer needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.", 422));
  return backend.deleteCustomer(customerId);
}

// Rental suppliers exist only on the real backend; the demo data has no such concept.
const SUPPLIERS_NEED_BACKEND = "Suppliers need the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.";

/** Every supplier, active or not, ordered by name. */
export function listSuppliers(signal?: AbortSignal): Promise<SupplierView[]> {
  if (IS_MOCK) return Promise.resolve([]);
  return backend.listSuppliers(signal);
}

/** 422 if the name is taken by another supplier of this company (case-insensitive). */
export function createSupplier(request: SupplierRequest): Promise<SupplierView> {
  if (IS_MOCK) return Promise.reject(new ApiError(SUPPLIERS_NEED_BACKEND, 422));
  return backend.createSupplier(request);
}

export function updateSupplier(supplierId: string, request: SupplierRequest): Promise<SupplierView> {
  if (IS_MOCK) return Promise.reject(new ApiError(SUPPLIERS_NEED_BACKEND, 422));
  return backend.updateSupplier(supplierId, request);
}

/** What this supplier can provide. Kept apart from owned stock, and never shown on the storefront. */
export function listSupplierStock(
  supplierId: string,
  signal?: AbortSignal,
): Promise<SupplierStockView[]> {
  if (IS_MOCK) return Promise.resolve([]);
  return backend.listSupplierStock(supplierId, signal);
}

/** Sets (replaces) the supplier's count, and its rate when one is given. Zero is allowed. */
export function setSupplierStock(
  supplierId: string,
  request: SetSupplierStockRequest,
): Promise<SupplierStockView> {
  if (IS_MOCK) return Promise.reject(new ApiError(SUPPLIERS_NEED_BACKEND, 422));
  return backend.setSupplierStock(supplierId, request);
}

/** Sets many lines at once, all or nothing. A bad line (unknown product, wrong variant) saves none of them. */
export function setSupplierStockBulk(
  supplierId: string,
  lines: SetSupplierStockRequest[],
  reason?: string,
): Promise<SupplierStockView[]> {
  if (IS_MOCK) return Promise.reject(new ApiError(SUPPLIERS_NEED_BACKEND, 422));
  return backend.setSupplierStockBulk(supplierId, lines, reason);
}

/** Every supplier tag at once: which suppliers each product can come from. Never shown on the storefront. */
export function listSupplierLinks(signal?: AbortSignal): Promise<SupplierLinkView[]> {
  if (IS_MOCK) return Promise.resolve([]);
  return backend.listSupplierLinks(signal);
}

export function removeSupplierStock(supplierId: string, productId: string, variantId: string | null): Promise<void> {
  if (IS_MOCK) return Promise.reject(new ApiError(SUPPLIERS_NEED_BACKEND, 422));
  return backend.removeSupplierStock(supplierId, productId, variantId);
}

/** Who changed what this supplier can provide, newest first (the latest 200). */
export function listSupplierStockHistory(
  supplierId: string,
  signal?: AbortSignal,
): Promise<SupplierStockHistoryView[]> {
  if (IS_MOCK) return Promise.resolve([]);
  return backend.listSupplierStockHistory(supplierId, signal);
}

// Planner applications exist only on the real backend; the demo data has no such concept.
const NEEDS_BACKEND = "Planner applications need the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.";

/** Pending applications, oldest first. */
export function listPlannerApplications(signal?: AbortSignal): Promise<PlannerProfileView[]> {
  if (IS_MOCK) return Promise.resolve([]);
  return backend.listPlannerApplications(signal);
}

export function approvePlannerApplication(customerId: string): Promise<PlannerProfileView> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.approvePlannerApplication(customerId);
}

/** The reason is required (400 if blank) and is kept on the application. */
export function rejectPlannerApplication(
  customerId: string,
  reason: string,
): Promise<PlannerProfileView> {
  if (IS_MOCK) return Promise.reject(new ApiError(NEEDS_BACKEND, 422));
  return backend.rejectPlannerApplication(customerId, reason);
}

// Payment setup exists only on the real backend; the demo data has none.
const SETUP_NEEDS_BACKEND = "This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.";
const needsBackend = <T>() => Promise.reject<T>(new ApiError(SETUP_NEEDS_BACKEND, 422));

export function listPaymentModes(signal?: AbortSignal): Promise<PaymentModeView[]> {
  if (IS_MOCK) return Promise.resolve([]);
  return backend.listPaymentModes(signal);
}

export function createPaymentMode(request: PaymentModeRequest): Promise<PaymentModeView> {
  if (IS_MOCK) return needsBackend();
  return backend.createPaymentMode(request);
}

export function updatePaymentMode(modeId: string, request: PaymentModeRequest): Promise<PaymentModeView> {
  if (IS_MOCK) return needsBackend();
  return backend.updatePaymentMode(modeId, request);
}

export function listPaymentTerms(signal?: AbortSignal): Promise<PaymentTermsView[]> {
  if (IS_MOCK) return Promise.resolve([]);
  return backend.listPaymentTerms(signal);
}

/** 422 unless the lines add up to exactly 100%. */
export function createPaymentTerms(request: PaymentTermsRequest): Promise<PaymentTermsView> {
  if (IS_MOCK) return needsBackend();
  return backend.createPaymentTerms(request);
}

export function updatePaymentTerms(termsId: string, request: PaymentTermsRequest): Promise<PaymentTermsView> {
  if (IS_MOCK) return needsBackend();
  return backend.updatePaymentTerms(termsId, request);
}

/** Query keys kept beside the calls they invalidate, so the two cannot drift. */
export const masterDataKeys = {
  /** Everything put away; refreshed whenever something is archived, restored or deleted for good. */
  archive: ["master-data", "archive"] as const,
  products: ["master-data", "products"] as const,
  variantImages: ["master-data", "variant-images"] as const,
  categories: ["master-data", "categories"] as const,
  customers: ["master-data", "customers"] as const,
  plannerApplications: ["master-data", "planner-applications"] as const,
  // Nested under `customers`, so refreshing the list refreshes every lookup too.
  customer: (customerId: string) => ["master-data", "customers", customerId] as const,
  bundles: ["master-data", "bundles"] as const,
  // Nested under `bundles`, so a bundle save refreshes the occasions' counts.
  bundleOccasions: ["master-data", "bundles", "occasions"] as const,
  featuredCollections: ["master-data", "featured-collections"] as const,
  warehouses: ["master-data", "warehouses"] as const,
  // Nested under `warehouses`, so invalidating the warehouse list refreshes
  // every warehouse's products too.
  warehouseLayout: (warehouseId: string) => ["master-data", "warehouses", warehouseId, "layout"] as const,
  warehouseAllocations: (warehouseId: string) =>
    ["master-data", "warehouses", warehouseId, "allocations"] as const,
  warehouseProducts: (warehouseId: string) =>
    ["master-data", "warehouses", warehouseId, "products"] as const,
  trucks: ["master-data", "trucks"] as const,
  drivers: ["master-data", "drivers"] as const,
  suppliers: ["master-data", "suppliers"] as const,
  paymentModes: ["master-data", "payment-modes"] as const,
  paymentTerms: ["master-data", "payment-terms"] as const,
  // Nested under `suppliers`, so refreshing the list refreshes every supplier's stock too.
  supplierStock: (supplierId: string) => ["master-data", "suppliers", supplierId, "stock"] as const,
  supplierLinks: ["master-data", "suppliers", "links"] as const,
  supplierStockHistory: (supplierId: string) =>
    ["master-data", "suppliers", supplierId, "stock-history"] as const,
};

// ---- the archive ----------------------------------------------------------------------------

const ARCHIVE_NEEDS_BACKEND = "This needs the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.";


/** Products, categories and sub-categories that were put away. `query` matches a name or SKU. Real backend only. */
export function getArchive(query: string, signal?: AbortSignal): Promise<ArchiveView> {
  if (IS_MOCK) return Promise.reject(new ApiError(ARCHIVE_NEEDS_BACKEND, 422));
  return backend.getArchive(query, signal);
}

/** Hides it everywhere and moves it to the Archive. A category or sub-category takes what is under it. Real backend only. */
export function archiveItem(kind: ArchiveKind, id: number | string): Promise<void> {
  if (IS_MOCK) return Promise.reject(new ApiError(ARCHIVE_NEEDS_BACKEND, 422));
  return backend.archiveItem(kind, id);
}

/** Brings it back live. 422 when its parent is still archived. Real backend only. */
export function restoreItem(kind: ArchiveKind, id: number | string): Promise<void> {
  if (IS_MOCK) return Promise.reject(new ApiError(ARCHIVE_NEEDS_BACKEND, 422));
  return backend.restoreItem(kind, id);
}

/** Removes an archived item for good. 422 with the reason when a product is still on a quotation, order or plan. Real backend only. */
export function deleteArchivedItem(kind: ArchiveKind, id: number | string): Promise<void> {
  if (IS_MOCK) return Promise.reject(new ApiError(ARCHIVE_NEEDS_BACKEND, 422));
  return backend.deleteArchivedItem(kind, id);
}
