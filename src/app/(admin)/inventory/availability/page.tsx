import { Suspense } from "react";
import { AvailabilityPage } from "@/features/inventory";
import { RequirePermission } from "@/components/require-permission";

export default function Page() {
  return (
    <RequirePermission permission="STOCK_VIEW">
      {/* useSearchParams (the filters and the open product) needs a Suspense boundary above it. */}
      <Suspense>
        <AvailabilityPage />
      </Suspense>
    </RequirePermission>
  );
}
