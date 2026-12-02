import { NewStockTransferPage } from "@/features/inventory";
import { RequirePermission } from "@/components/require-permission";

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

/** `?from=&productId=&variantId=` come from a warehouse's Stock tab and fill the source and the first product. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  return (
    <RequirePermission permission="STOCK_TRANSFER">
      <NewStockTransferPage
        initial={{ fromWarehouseId: one(params.from), productId: one(params.productId), variantId: one(params.variantId) }}
      />
    </RequirePermission>
  );
}
