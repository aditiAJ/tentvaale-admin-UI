import { DispatchPrintPage } from "@/features/orders/dispatch/DispatchPrintPage";
import { RequirePermission } from "@/components/require-permission";

/** `?id=` names the order, as on the orders route; `&challan=` one truck's challan, or `all` for every truck. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id, challan } = await searchParams;
  return (
    <RequirePermission permission="ORDER_VIEW">
      <DispatchPrintPage orderId={typeof id === "string" ? id : ""} paper="challan" challanId={typeof challan === "string" ? challan : ""} />
    </RequirePermission>
  );
}
