import { Suspense } from "react";
import { CustomersPage } from "@/features/master-data";
import { CustomerDetail } from "@/features/master-data/components/CustomerDetail";
import { RequirePermission } from "@/components/require-permission";

/** `?customer=<id>` opens that customer's page; without it this is the list. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { customer } = await searchParams;

  return (
    <RequirePermission permission="CUSTOMER_VIEW">
      {/* useSearchParams (the "Add customer" hand-off from a quotation, the open tab) needs a Suspense boundary above it. */}
      <Suspense>
        {typeof customer === "string" && customer ? <CustomerDetail key={customer} customerId={customer} /> : <CustomersPage />}
      </Suspense>
    </RequirePermission>
  );
}
