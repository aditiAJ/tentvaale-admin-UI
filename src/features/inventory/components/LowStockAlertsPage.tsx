"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Mail, PackageCheck, Search, TriangleAlert, Warehouse } from "lucide-react";
import { listWarehouses, masterDataKeys } from "@/features/master-data/api";
import { useCan } from "@/features/auth";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/components/ui/stat";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  countActiveAlerts,
  getAlert,
  itemName,
  listAlerts,
  lowStockKeys,
  OPERATION_LABELS,
  RESOLUTION_LABELS,
  type AlertStatus,
  type LowStockAlert,
} from "@/features/inventory/api/lowStock";
import { LowStockRecipientsDialog } from "./LowStockRecipientsDialog";

const warehouseLink = (warehouseId: string) => `/master-data/warehouses?id=${encodeURIComponent(warehouseId)}&tab=stock`;

/**
 * Low stock alerts (ADR-021): what is below its minimum now, and every alert that came before. An alert opens when a
 * warehouse's available stock (owned minus out on rent) falls below the minimum set on its Stock tab, and closes when it
 * is back at the minimum. `?alert=` (the bell and the emails link there) opens one alert.
 */
export function LowStockAlertsPage({ initialAlertId = null }: { initialAlertId?: string | null }) {
  const router = useRouter();
  const canEditRecipients = useCan("SETTINGS_EDIT");
  const [status, setStatus] = useState<AlertStatus>("ACTIVE");
  const [warehouseId, setWarehouseId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [openId, setOpenId] = useState<string | null>(initialAlertId);
  const [recipientsOpen, setRecipientsOpen] = useState(false);

  const filters = { status, warehouseId: warehouseId || undefined, q: search, page: page - 1, size: pageSize };
  const alerts = useQuery({
    queryKey: lowStockKeys.alerts(filters),
    queryFn: ({ signal }) => listAlerts(filters, signal),
    placeholderData: (previous) => previous,
  });
  const activeCount = useQuery({
    queryKey: lowStockKeys.activeCount,
    queryFn: ({ signal }) => countActiveAlerts(signal),
  });
  const warehouses = useQuery({ queryKey: masterDataKeys.warehouses, queryFn: ({ signal }) => listWarehouses(signal) });

  const open = (id: string | null) => {
    setOpenId(id);
    router.replace(id ? `/inventory/low-stock?alert=${encodeURIComponent(id)}` : "/inventory/low-stock", {
      scroll: false,
    });
  };

  const rows = alerts.data?.items ?? [];
  const history = status === "RESOLVED";
  const columns = history ? 8 : 6;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Low stock alerts"
        description="Products whose available stock (owned minus out on rent) is below the minimum set for a warehouse. Minimums are set on each warehouse's Stock tab."
        actions={
          canEditRecipients ? (
            <Button variant="outline" onClick={() => setRecipientsOpen(true)}>
              <Mail />
              Email recipients
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show" className="flex gap-1.5">
          {(
            [
              ["ACTIVE", "Active"],
              ["RESOLVED", "History"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={status === id}
              onClick={() => {
                setStatus(id);
                setPage(1);
              }}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                status === id
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted",
              )}
            >
              {label}
              {id === "ACTIVE" && activeCount.data !== undefined ? (
                <span className="tabular ml-1.5 text-muted-foreground">{activeCount.data}</span>
              ) : null}
            </button>
          ))}
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Select
            value={warehouseId}
            onChange={(event) => {
              setWarehouseId(event.target.value);
              setPage(1);
            }}
            aria-label="Warehouse"
            className="w-full sm:w-52"
          >
            <option value="">All warehouses</option>
            {(warehouses.data ?? []).map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Product, variant or SKU"
              aria-label="Search alerts"
              className="pl-8"
            />
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-md border border-border">
        <TableWrapper>
          <Table>
            <THead>
              <tr>
                <TH>Product</TH>
                <TH>Warehouse</TH>
                <TH className="text-right" title="Owned minus out on rent">Available</TH>
                <TH className="text-right">Minimum</TH>
                <TH className="text-right">Short by</TH>
                <TH>Opened</TH>
                {history ? <TH>Resolved</TH> : null}
                {history ? <TH>Why</TH> : null}
              </tr>
            </THead>
            <TBody>
              {alerts.isPending ? <TableSkeleton rows={4} columns={columns} /> : null}
              {rows.map((alert) => (
                <TR
                  key={alert.id}
                  className="cursor-pointer transition-colors hover:bg-muted/50"
                  onClick={() => open(alert.id)}
                >
                  <TD>
                    <button
                      type="button"
                      className="text-left font-medium hover:underline"
                      onClick={(event) => {
                        event.stopPropagation();
                        open(alert.id);
                      }}
                    >
                      {itemName(alert)}
                    </button>
                    {alert.sku ? (
                      <span className="block font-mono text-[0.7rem] text-muted-foreground">{alert.sku}</span>
                    ) : null}
                  </TD>
                  <TD>{alert.warehouseName}</TD>
                  <TD className="tabular text-right font-medium">{formatCount(alert.available)}</TD>
                  <TD className="tabular text-right">{formatCount(alert.minimum)}</TD>
                  <TD className="tabular text-right">
                    {history ? (
                      <span className="text-muted-foreground">{formatCount(alert.shortage)}</span>
                    ) : (
                      <Badge variant="destructive">{formatCount(alert.shortage)}</Badge>
                    )}
                  </TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{formatDateTime(alert.openedAt)}</TD>
                  {history ? <TD className="whitespace-nowrap text-muted-foreground">{formatDateTime(alert.resolvedAt)}</TD> : null}
                  {history ? (
                    <TD className="text-muted-foreground">
                      {alert.resolutionReason ? RESOLUTION_LABELS[alert.resolutionReason] : "—"}
                    </TD>
                  ) : null}
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrapper>

        {alerts.isError ? (
          <EmptyState
            title="Could not load the alerts"
            description={alerts.error instanceof Error ? alerts.error.message : undefined}
            action={
              <Button variant="outline" onClick={() => alerts.refetch()}>
                Try again
              </Button>
            }
          />
        ) : null}
        {alerts.data && rows.length === 0 ? (
          <EmptyState
            icon={history ? <TriangleAlert /> : <PackageCheck />}
            title={
              search.trim() || warehouseId
                ? "No alert matches these filters"
                : history
                  ? "No resolved alerts yet"
                  : "Nothing is below its minimum"
            }
          />
        ) : null}
        <Pagination
          page={page}
          pageSize={pageSize}
          total={alerts.data?.total ?? 0}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          noun="alerts"
        />
      </div>

      {openId ? <AlertDetail id={openId} onClose={() => open(null)} /> : null}
      {recipientsOpen ? <LowStockRecipientsDialog onClose={() => setRecipientsOpen(false)} /> : null}
    </div>
  );
}

function AlertDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const alert = useQuery({ queryKey: lowStockKeys.alert(id), queryFn: ({ signal }) => getAlert(id, signal) });
  const a = alert.data;

  return (
    <Dialog open onClose={onClose} title={a ? itemName(a) : "Low stock alert"} side>
      {alert.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {alert.isError ? (
        <p className="text-sm text-destructive">
          {alert.error instanceof Error ? alert.error.message : "Could not load this alert."}
        </p>
      ) : null}
      {a ? <AlertFacts alert={a} /> : null}
    </Dialog>
  );
}

function AlertFacts({ alert }: { alert: LowStockAlert }) {
  const active = alert.status === "ACTIVE";
  const fact = (label: string, value: React.ReactNode) => (
    <div className="flex items-baseline justify-between gap-4 border-b border-border py-2 text-sm last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
  return (
    <div className="space-y-4">
      <div>
        {active ? <Badge variant="destructive">Below minimum</Badge> : <Badge variant="success">Resolved</Badge>}
      </div>
      <dl>
        {fact("Warehouse", alert.warehouseName)}
        {fact("Product", alert.productName)}
        {alert.variantName && alert.variantName !== "Standard" ? fact("Variant", alert.variantName) : null}
        {fact("SKU", alert.sku ? <span className="font-mono text-xs">{alert.sku}</span> : "—")}
        {fact(active ? "Available now" : "Available when resolved", <span className="tabular">{formatCount(alert.available)}</span>)}
        {fact("Minimum", <span className="tabular">{formatCount(alert.minimum)}</span>)}
        {fact("Short by", <span className="tabular">{formatCount(alert.shortage)}</span>)}
        {fact("Available when it opened", <span className="tabular">{formatCount(alert.openedAvailable)}</span>)}
        {fact("Opened", formatDateTime(alert.openedAt))}
        {fact(
          "Caused by",
          alert.triggerOperation
            ? `${OPERATION_LABELS[alert.triggerOperation] ?? alert.triggerOperation}${alert.triggerReference ? ` · ${alert.triggerReference}` : ""}`
            : "—",
        )}
        {!active ? fact("Resolved", formatDateTime(alert.resolvedAt)) : null}
        {!active && alert.resolutionReason ? fact("Why", RESOLUTION_LABELS[alert.resolutionReason]) : null}
      </dl>
      <Link href={warehouseLink(alert.warehouseId)} className={buttonVariants({ variant: "outline" })}>
        <Warehouse />
        Open the warehouse&apos;s stock
      </Link>
    </div>
  );
}
