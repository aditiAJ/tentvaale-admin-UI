import { Suspense } from "react";
import { EditOrderPage } from "@/features/orders";
import { RequirePermission } from "@/components/require-permission";

/** `?id=` names the order, the same way the orders route takes one. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await searchParams;

  return (
    <RequirePermission permission="ORDER_REVISE">
      <Suspense>
        <EditOrderPage orderId={typeof id === "string" ? id : ""} />
      </Suspense>
    </RequirePermission>
  );
}
