import { InfraItemsPage } from "@/features/infra";
import { RequirePermission } from "@/components/require-permission";

export default function Page() {
  return (
    <RequirePermission permission="INFRA_VIEW">
      <InfraItemsPage />
    </RequirePermission>
  );
}
