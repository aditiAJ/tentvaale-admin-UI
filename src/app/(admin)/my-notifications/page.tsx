import { MyNotificationsPage } from "@/features/inventory";
import { RequirePermission } from "@/components/require-permission";

export default function Page() {
  return (
    <RequirePermission permission="WAREHOUSE_VIEW">
      <MyNotificationsPage />
    </RequirePermission>
  );
}
