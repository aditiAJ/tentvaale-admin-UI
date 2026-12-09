import { LowStockAlertsPage } from "@/features/inventory";
import { RequirePermission } from "@/components/require-permission";

/** `?alert=` opens one alert: the bell and the low-stock emails link here. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { alert } = await searchParams;
  return (
    <RequirePermission permission="WAREHOUSE_VIEW">
      <LowStockAlertsPage initialAlertId={typeof alert === "string" ? alert : null} />
    </RequirePermission>
  );
}
