import { StockTransferDetail } from "@/features/inventory";
import { RequirePermission } from "@/components/require-permission";

/** `?id=` names the transfer, as on the orders route. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await searchParams;
  return (
    <RequirePermission permission="STOCK_VIEW">
      <StockTransferDetail id={typeof id === "string" ? id : ""} />
    </RequirePermission>
  );
}
