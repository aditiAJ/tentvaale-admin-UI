import { Suspense } from "react";
import { DepositsPage } from "@/features/deposits";
import { RequirePermission } from "@/components/require-permission";

/** `?orderId=` opens straight onto one order's deposit — the order screen links here. */
export default function Page() {
  return (
    <RequirePermission permission="DEPOSIT_VIEW">
      {/* useSearchParams needs a Suspense boundary above it. */}
      <Suspense>
        <DepositsPage />
      </Suspense>
    </RequirePermission>
  );
}
