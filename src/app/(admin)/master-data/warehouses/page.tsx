import { WarehousesPage } from "@/features/master-data";
import { RequirePermission } from "@/components/require-permission";

const TABS = ["stock", "layout", "placement"] as const;

/** `?id=` opens one warehouse; `?tab=stock|layout|placement` opens one of its tabs (a stock transfer links here). */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id, tab } = await searchParams;
  const initialTab = TABS.find((t) => t === tab) ?? "stock";
  return (
    <RequirePermission permission="WAREHOUSE_VIEW">
      <WarehousesPage initialId={typeof id === "string" ? id : null} initialTab={initialTab} />
    </RequirePermission>
  );
}
