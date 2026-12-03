import { DispatchPrintPage } from "@/features/orders/dispatch/DispatchPrintPage";
import { RequirePermission } from "@/components/require-permission";

/** `?id=` names the order, as on the orders route; `&warehouse=` prints one warehouse's list only. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id, warehouse } = await searchParams;
  return (
    <RequirePermission permission="ORDER_VIEW">
      <DispatchPrintPage orderId={typeof id === "string" ? id : ""} warehouse={typeof warehouse === "string" ? warehouse : ""} />
    </RequirePermission>
  );
}
