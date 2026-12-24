import { InfraCalculationsPage } from "@/features/infra";
import { RequirePermission } from "@/components/require-permission";

/** `?id=` opens one saved calculation, as the orders and quotations routes do. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await searchParams;
  const calculationId = typeof id === "string" && /^\d+$/.test(id) ? Number(id) : null;
  return (
    <RequirePermission permission="INFRA_VIEW">
      <InfraCalculationsPage calculationId={calculationId} />
    </RequirePermission>
  );
}
