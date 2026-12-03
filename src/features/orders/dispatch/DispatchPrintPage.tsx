"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { Download, FileText, Loader2, Printer, Truck, Warehouse } from "lucide-react";
import { getOrder, orderKeys } from "@/features/orders/api";
import { dispatchDetailsKey, getDispatchDetails } from "@/features/quotations/api";
import { getCompany, settingsKeys } from "@/features/settings/api";
import { liveChallans, useChallanBoard, vehicleLine } from "@/features/orders/challans/api";
import { vehicleTypeLabel } from "@/features/master-data/trucks";
import { BackButton } from "@/components/back-button";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * An order's dispatch list or delivery challan as a real PDF (A4, page numbers) in the quotation's look. The dispatch list is a
 * card per item with its picture, grouped by warehouse; the challan is the whole order with boxes to tick and places to sign.
 * Previewed here, then downloaded or printed.
 */
export function DispatchPrintPage({
  orderId,
  paper = "dispatch",
  challanId = "",
  warehouse = "",
}: {
  orderId: string;
  paper?: "dispatch" | "challan";
  /** For the challan: one truck's challan by id, "all" for every truck of the order, empty for the whole order. */
  challanId?: string;
  /** For the dispatch list: one warehouse's list by id; empty for every warehouse. */
  warehouse?: string;
}) {
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";
  const order = useQuery({
    queryKey: orderKeys.byId(orderId),
    queryFn: ({ signal }) => getOrder(orderId, signal),
    enabled: orderId !== "",
    staleTime: 0,
  });
  const quotationId = order.data?.quotationId ?? "";
  // Venue and functions come from the quotation, through an answer without prices that anyone who sees the order gets.
  const quotation = useQuery({
    queryKey: dispatchDetailsKey(orderId),
    queryFn: ({ signal }) => getDispatchDetails(orderId, quotationId, signal),
    enabled: quotationId !== "",
    staleTime: 0,
  });
  const company = useQuery({ queryKey: settingsKeys.company, queryFn: ({ signal }) => getCompany(signal) });
  // Loaded for the general challan too, to offer each truck's challan beside it.
  const trucks = useChallanBoard(orderId, paper === "challan");
  const [pdf, setPdf] = useState<{ key: string; url: string; missing: number } | null>(null);
  // The order's warehouses, learnt from the full list, for the "one list per warehouse" buttons.
  const [warehouses, setWarehouses] = useState<{ id: number; name: string }[]>([]);
  const [failed, setFailed] = useState<string | null>(null);

  const o = order.data;
  const q = quotation.data;
  const c = company.data;
  // The quotation is only waited for when there is one; an order without one is listed from its own lines.
  const loads = challanId === "all" ? liveChallans(trucks.data) : (trucks.data?.challans ?? []).filter((c) => c.id === challanId);
  const ready =
    Boolean(o) && !company.isPending && (quotationId === "" || !quotation.isPending) && (challanId === "" || trucks.isSuccess);
  const key = `${paper}:${o?.id}:${o?.status}:${theme}:${challanId}:${warehouse}:${challanId ? trucks.dataUpdatedAt : ""}`;

  useEffect(() => {
    if (!ready || !o) return;
    let cancelled = false;
    let made: string | null = null;
    void (async () => {
      try {
        // Loaded here only: the PDF engine is large and runs in the browser.
        const { pdf: render } = await import("@react-pdf/renderer");
        let blob: Blob;
        let missing: number;
        if (paper === "challan") {
          const [{ ChallanDocument }, { buildChallanDoc }] = await Promise.all([
            import("@/features/orders/challan/ChallanDocument"),
            import("@/features/orders/challan/buildChallanDoc"),
          ]);
          if (challanId !== "" && loads.length === 0) throw new Error("No truck challan to print.");
          const docs = challanId === "" ? [await buildChallanDoc(o, q, c)] : await Promise.all(loads.map((load) => buildChallanDoc(o, q, c, load)));
          blob = await render(<ChallanDocument docs={docs} theme={theme} />).toBlob();
          missing = docs.reduce((sum, doc) => sum + doc.picturesMissing, 0);
        } else {
          const [{ DispatchListDocument }, { buildDispatchDoc }] = await Promise.all([
            import("@/features/orders/dispatch/DispatchListDocument"),
            import("@/features/orders/dispatch/buildDispatchDoc"),
          ]);
          const full = await buildDispatchDoc(o, q, c);
          const parts = full.groups.flatMap((g) => (g.warehouseId != null ? [{ id: g.warehouseId, name: g.title }] : []));
          if (!cancelled) setWarehouses(parts);
          const doc = warehouse === "" ? full : { ...full, groups: full.groups.filter((g) => String(g.warehouseId) === warehouse) };
          if (doc.groups.length === 0) throw new Error("This warehouse has nothing for this order.");
          blob = await render(<DispatchListDocument doc={doc} theme={theme} />).toBlob();
          missing = doc.picturesMissing;
        }
        if (cancelled) return;
        made = URL.createObjectURL(blob);
        setPdf({ key, url: made, missing });
        setFailed(null);
      } catch (error) {
        if (!cancelled) setFailed(error instanceof Error ? error.message : "The PDF could not be made.");
      }
    })();
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` carries what `loads` is made from
  }, [ready, o, q, c, theme, key, paper]);

  const failure = (title: string) => (
    <div className="mx-auto max-w-4xl space-y-4">
      <BackButton fallback="/orders" />
      <Alert tone="error" title={title} />
    </div>
  );
  if (orderId === "") return failure("No order was chosen.");
  if (order.isPending || company.isPending) return <Skeleton className="h-96" />;
  if (order.isError || !o) return failure("The order could not be loaded.");

  const current = pdf?.key === key ? pdf.url : null;
  const single = challanId !== "" && challanId !== "all" ? loads[0]?.challanNumber : null;
  const part = warehouses.find((w) => String(w.id) === warehouse)?.name.replace(/[^\w]+/g, "-");
  const fileName = `${paper === "challan" ? "Challan" : "Dispatch"}-${single ?? o.orderNumber}${challanId === "all" ? "-trucks" : ""}${part ? `-${part}` : ""}.pdf`;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackButton fallback={`/orders?id=${o.id}`} />
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={!current} onClick={() => current && window.open(current, "_blank", "noopener")}>
            <Printer /> Open to print
          </Button>
          <Button
            size="sm"
            disabled={!current}
            onClick={() => {
              if (!current) return;
              const a = document.createElement("a");
              a.href = current;
              a.download = fileName;
              a.click();
            }}
          >
            <Download /> Download PDF
          </Button>
        </div>
      </div>

      {paper === "challan" && liveChallans(trucks.data).length > 0 ? (
        <nav className="flex flex-wrap items-center gap-2" aria-label="Which challan">
          <span className="text-sm text-muted-foreground">Download:</span>
          {[
            { id: "", label: "General (whole order)", icon: FileText },
            ...liveChallans(trucks.data).map((c) => ({ id: c.id, label: `${c.challanNumber} · ${vehicleLine(c, vehicleTypeLabel)}`, icon: Truck })),
            ...(liveChallans(trucks.data).length > 1 ? [{ id: "all", label: "All trucks together", icon: Truck }] : []),
          ].map((choice) => (
            <Link
              key={choice.id || "general"}
              href={`/orders/challan?id=${o.id}${choice.id ? `&challan=${choice.id}` : ""}`}
              aria-current={choice.id === challanId ? "page" : undefined}
              className={cn(buttonVariants({ variant: choice.id === challanId ? "default" : "outline", size: "sm" }))}
            >
              <choice.icon />
              {choice.label}
            </Link>
          ))}
        </nav>
      ) : null}

      {paper === "dispatch" && warehouses.length > 1 ? (
        <nav className="flex flex-wrap items-center gap-2" aria-label="Which dispatch list">
          <span className="text-sm text-muted-foreground">One list per warehouse:</span>
          {[{ id: "", name: "All warehouses" }, ...warehouses.map((w) => ({ id: String(w.id), name: w.name }))].map((w) => (
            <Link
              key={w.id}
              href={`/orders/dispatch?id=${o.id}${w.id ? `&warehouse=${w.id}` : ""}`}
              aria-current={w.id === warehouse ? "page" : undefined}
              className={cn(buttonVariants({ variant: w.id === warehouse ? "default" : "outline", size: "sm" }))}
            >
              {w.id ? <Warehouse /> : null}
              {w.name}
            </Link>
          ))}
        </nav>
      ) : null}

      <p className="text-xs text-muted-foreground">{theme === "dark" ? "Dark" : "Light"} edition, following the back office theme.</p>

      {failed ? <Alert tone="error" title={`The PDF could not be made: ${failed}`} /> : null}
      {current && pdf && pdf.missing > 0 ? (
        <Alert
          tone="info"
          title={`${pdf.missing} product picture${pdf.missing === 1 ? "" : "s"} could not be loaded, so ${pdf.missing === 1 ? "its item shows" : "their items show"} without a picture.`}
        />
      ) : null}

      {current ? (
        <iframe title={fileName} src={current} className="h-[80vh] w-full rounded-lg border border-border bg-card" />
      ) : failed ? null : (
        <div className="flex h-[60vh] items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Making the {paper === "challan" ? "delivery challan" : "dispatch list"}
          {part ? ` for ${warehouses.find((w) => String(w.id) === warehouse)?.name}` : ""}…
        </div>
      )}
    </div>
  );
}
