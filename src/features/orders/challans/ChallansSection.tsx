"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  PackageCheck,
  Pencil,
  Plus,
  Printer,
  Trash2,
  Truck,
  UserRound,
  Warehouse,
  X,
} from "lucide-react";
import { vehicleTypeLabel } from "@/features/master-data/trucks";
import { useCan } from "@/features/auth";
import { formatEventDate } from "@/features/orders/display";
import type { OrderView } from "@/features/orders/types";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { AcceptChallanDialog } from "./AcceptChallanDialog";
import { ChallanDialog } from "./ChallanDialog";
import {
  NOT_LOADED_LABEL,
  cancelChallan,
  challanKeys,
  rowIsFor,
  useChallanBoard,
  vehicleLine,
  type Challan,
  type ChallanBoard,
} from "./api";

/**
 * The trucks part as a panel on the right of the order page, opened from the "Trucks & challans" button beside the
 * dispatch list. Drawn on the page itself (a portal), so it sits over the order and closes with Escape or its X.
 */
export function ChallansPanel({ order, venue, onClose }: { order: OrderView; venue: string | null; onClose: () => void }) {
  useEffect(() => {
    // A form opened from the panel closes on Escape first; the panel only when none is open.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("aside[data-trucks-panel] [role=dialog]")) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} aria-hidden="true" />
      <aside
        data-trucks-panel
        aria-label="Trucks and delivery challans"
        className="absolute inset-y-0 right-0 flex w-full flex-col border-l border-border bg-background shadow-2xl sm:w-[46rem]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Truck className="size-5 text-primary" />
              Trucks for {order.orderNumber}
            </h2>
            <p className="text-sm text-muted-foreground">Send this order&apos;s items on one or more vehicles.</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X />
          </Button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <ChallansSection order={order} venue={venue} onAccepted={onClose} />
        </div>
      </aside>
    </div>,
    document.body,
  );
}

/** The three things to do, with the one that matters now marked. */
function HowItWorks({ current }: { current: 1 | 2 | 3 | 4 }) {
  const steps = [
    { title: "Add a vehicle", hint: "Our truck or a hired one, and what it carries" },
    { title: "Print and load", hint: "Print its challan and load the items" },
    { title: "Confirm loaded", hint: "Press Confirm loaded once it is full" },
  ];
  return (
    <ol className="grid gap-2 sm:grid-cols-3">
      {steps.map((step, i) => {
        const n = i + 1;
        const done = current > n;
        const now = current === n;
        return (
          <li
            key={step.title}
            className={cn(
              "flex gap-2.5 rounded-xl border p-3",
              now ? "border-primary bg-primary/5" : "border-border",
              done && "opacity-70",
            )}
          >
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                done ? "bg-[var(--success)] text-white" : now ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {done ? <CheckCircle2 className="size-4" /> : n}
            </span>
            <span>
              <span className="block text-sm font-semibold">{step.title}</span>
              <span className="block text-xs text-muted-foreground">{step.hint}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Pieces of the order: still to load, on vehicles waiting, already sent. */
function totalsOf(data: ChallanBoard) {
  const ordered = data.items.reduce((s, i) => s + i.ordered, 0) + data.oneTimeItems.reduce((s, i) => s + i.ordered, 0);
  const sent =
    data.items.reduce((s, i) => s + i.dispatched, 0) +
    data.challans.filter((c) => c.status === "LOADED").flatMap((c) => c.lines).filter((l) => l.productId == null).reduce((s, l) => s + (l.loadedQuantity ?? 0), 0);
  const waiting = data.challans.filter((c) => c.status === "OPEN").flatMap((c) => c.lines).reduce((s, l) => s + l.quantity, 0);
  return { ordered, sent, waiting, left: Math.max(ordered - sent - waiting, 0) };
}

/**
 * Trucks and hired vehicles for an order, in plain words: how far along it is, what to do next, each vehicle as a card,
 * and what is still waiting in which warehouse.
 */
function ChallansSection({ order, venue, onAccepted }: { order: OrderView; venue: string | null; onAccepted: () => void }) {
  const queryClient = useQueryClient();
  const canManage = useCan("STOCK_MOVE");
  const canAccept = useCan("STOCK_LOAD_ACCEPT");
  const board = useChallanBoard(order.id);
  const [editing, setEditing] = useState<{ challan?: Challan; warehouseId?: number } | null>(null);
  const [accepting, setAccepting] = useState<Challan | null>(null);
  const [removing, setRemoving] = useState<Challan | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);

  const dispatchable = order.status === "CONFIRMED" || order.status === "DISPATCHED";
  const data = board.data;
  if (board.isPending) return <Skeleton className="h-64" />;
  if (board.isError || !data) return <Alert tone="error" title="Could not load the trucks of this order. Close this and try again." />;

  const totals = totalsOf(data);
  const waiting = data.challans.filter((c) => c.status === "OPEN");
  const loaded = data.challans.filter((c) => c.status === "LOADED");
  const cancelled = data.challans.filter((c) => c.status === "CANCELLED");
  const unplaced = data.items.filter((item) => item.left > 0 && !data.stock.some((row) => rowIsFor(row, item)));
  const canAdd = canManage && dispatchable && totals.left > 0;
  const current: 1 | 2 | 3 | 4 =
    totals.left === 0 && waiting.length === 0 ? 4 : waiting.length > 0 ? (totals.left > 0 ? 1 : 3) : 1;
  const pct = (n: number) => (totals.ordered ? Math.round((n / totals.ordered) * 100) : 0);

  // What is still to load, warehouse by warehouse.
  const byWarehouse = [...new Map(data.stock.map((row) => [row.warehouseId, row.warehouseName])).entries()]
    .map(([warehouseId, name]) => ({
      warehouseId,
      name,
      rows: data.stock
        .filter((row) => row.warehouseId === warehouseId)
        .map((row) => ({ row, n: Math.min(row.free, data.items.find((item) => rowIsFor(row, item))?.left ?? 0) }))
        .filter(({ n }) => n > 0),
    }))
    .filter((group) => group.rows.length > 0);

  return (
    <div className="space-y-5">
      {dispatchable ? <HowItWorks current={current} /> : null}

      <section className="space-y-2 rounded-xl border border-border p-4" aria-label="Progress">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="tabular text-2xl font-semibold text-[var(--warning)]">{totals.left}</p>
            <p className="text-xs text-muted-foreground">still to load</p>
          </div>
          <div>
            <p className="tabular text-2xl font-semibold text-primary">{totals.waiting}</p>
            <p className="text-xs text-muted-foreground">on vehicles, waiting</p>
          </div>
          <div>
            <p className="tabular text-2xl font-semibold text-[var(--success)]">{totals.sent}</p>
            <p className="text-xs text-muted-foreground">sent</p>
          </div>
        </div>
        <div className="flex h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${totals.sent} sent, ${totals.waiting} waiting, ${totals.left} still to load, of ${totals.ordered}`}>
          <span className="bg-[var(--success)]" style={{ width: `${pct(totals.sent)}%` }} />
          <span className="bg-primary" style={{ width: `${pct(totals.waiting)}%` }} />
        </div>
        <p className="text-center text-xs text-muted-foreground">{totals.ordered} pieces in this order</p>
      </section>

      {data.paymentBlocker && dispatchable ? (
        <div className="flex gap-3 rounded-xl border border-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-3 text-sm">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-[var(--warning)]" />
          <p>
            <strong>Payment not received yet.</strong>{" "}
            <span className="text-muted-foreground">You can prepare vehicles now. When you confirm loading, you will be asked whether to send without payment.</span>
          </p>
        </div>
      ) : null}

      {canAdd ? (
        <Button size="lg" className="h-12 w-full text-base" onClick={() => setEditing({})}>
          <Plus />
          Add a vehicle
        </Button>
      ) : dispatchable && totals.left === 0 && waiting.length === 0 && data.challans.length > 0 ? (
        <p className="flex items-center gap-2 rounded-xl border border-[color-mix(in_srgb,var(--success)_40%,transparent)] p-3 text-sm font-semibold text-[var(--success)]">
          <CheckCircle2 className="size-5" />
          All done. Every item of this order has been sent.
        </p>
      ) : null}

      {/* Vehicles: waiting ones first, they need action. */}
      {waiting.length || loaded.length ? (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Vehicles</h3>
          <ul className="space-y-3">
            {[...waiting, ...loaded].map((challan) => (
              <VehicleCard
                key={challan.id}
                orderId={order.id}
                challan={challan}
                canEdit={canManage && dispatchable && challan.status === "OPEN"}
                canAccept={canAccept && dispatchable && challan.status === "OPEN"}
                onEdit={() => setEditing({ challan })}
                onAccept={() => setAccepting(challan)}
                onRemove={() => setRemoving(challan)}
              />
            ))}
          </ul>
          {waiting.length + loaded.length > 1 ? (
            <Link href={`/orders/challan?id=${order.id}&challan=all`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-full")}>
              <Printer />
              Print all challans together
            </Link>
          ) : null}
        </section>
      ) : dispatchable ? (
        <div className="rounded-xl border border-dashed border-border p-6 text-center">
          <Truck className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-2 font-semibold">No vehicle yet</p>
          <p className="text-sm text-muted-foreground">Press “Add a vehicle” to choose a truck and the items it will carry.</p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">This order had no vehicles.</p>
      )}

      {dispatchable && (byWarehouse.length || unplaced.length) ? (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Still to load</h3>
          {byWarehouse.map((group) => (
            <WarehouseLeft
              key={group.warehouseId}
              name={group.name}
              rows={group.rows.map(({ row, n }) => ({ name: row.name, n }))}
              onAdd={canAdd ? () => setEditing({ warehouseId: group.warehouseId }) : undefined}
            />
          ))}
          {unplaced.length ? (
            <div className="flex gap-3 rounded-xl border border-dashed border-[var(--warning)] p-3 text-sm">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-[var(--warning)]" />
              <div>
                <p className="font-semibold">Not in any warehouse</p>
                <p className="text-muted-foreground">
                  {unplaced.map((item) => `${item.name} (${item.left})`).join(", ")}. These can&apos;t go on a vehicle until their stock is added
                  to a warehouse.
                </p>
                <Link href="/master-data/warehouses" className="font-medium text-primary hover:underline">
                  Go to Warehouses
                </Link>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {cancelled.length ? (
        <section>
          <button type="button" onClick={() => setShowCancelled((v) => !v)} className="text-xs text-muted-foreground hover:text-foreground" aria-expanded={showCancelled}>
            {showCancelled ? "Hide" : "Show"} {cancelled.length} removed vehicle{cancelled.length === 1 ? "" : "s"}
          </button>
          {showCancelled ? (
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {cancelled.map((c) => (
                <li key={c.id}>
                  {c.challanNumber} · {vehicleLine(c, vehicleTypeLabel)} · removed
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {editing ? (
        <ChallanDialog board={data} existing={editing.challan} focusWarehouseId={editing.warehouseId} venue={venue} onClose={() => setEditing(null)} />
      ) : null}
      {accepting ? (
        <AcceptChallanDialog
          orderId={order.id}
          challan={accepting}
          paymentBlocker={data.paymentBlocker}
          onClose={() => setAccepting(null)}
          onAccepted={onAccepted}
        />
      ) : null}
      {removing ? (
        <ConfirmDialog
          title={`Remove this vehicle?`}
          description={`${removing.challanNumber} (${vehicleLine(removing, vehicleTypeLabel)}) is removed and its items go back to “still to load”. Nothing has left yet, so nothing else changes.`}
          confirmLabel="Remove vehicle"
          fallbackError="Could not remove the vehicle."
          action={() => cancelChallan(removing.id, "")}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: challanKeys.board(order.id) });
            toast.success("Vehicle removed");
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}

/** One warehouse's items still to load, folded to a line until opened. */
function WarehouseLeft({ name, rows, onAdd }: { name: string; rows: { name: string; n: number }[]; onAdd?: () => void }) {
  const [open, setOpen] = useState(false);
  const pieces = rows.reduce((s, r) => s + r.n, 0);
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="flex items-center gap-3 px-3 py-2.5">
        <Warehouse className="size-5 shrink-0 text-primary" />
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="min-w-0 flex-1 text-left">
          <span className="block text-sm font-semibold">{name}</span>
          <span className="block text-xs text-muted-foreground">
            {pieces} pieces of {rows.length} item{rows.length === 1 ? "" : "s"} waiting · {open ? "hide list" : "see list"}
          </span>
        </button>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        {onAdd ? (
          <Button size="sm" variant="outline" onClick={onAdd}>
            <Plus />
            Add a vehicle here
          </Button>
        ) : null}
      </div>
      {open ? (
        <ul className="divide-y divide-border border-t border-border px-3 text-sm">
          {rows.map((r) => (
            <li key={r.name} className="flex justify-between gap-3 py-1.5">
              <span>{r.name}</span>
              <span className="tabular text-muted-foreground">{r.n}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function VehicleCard({
  orderId,
  challan,
  canEdit,
  canAccept,
  onEdit,
  onAccept,
  onRemove,
}: {
  orderId: string;
  challan: Challan;
  canEdit: boolean;
  canAccept: boolean;
  onEdit: () => void;
  onAccept: () => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const isLoaded = challan.status === "LOADED";
  const pickups = [...new Set(challan.lines.map((line) => line.warehouseName).filter(Boolean))];
  const pieces = challan.lines.reduce((sum, line) => sum + (isLoaded ? (line.loadedQuantity ?? 0) : line.quantity), 0);
  const leftBehind = challan.lines.filter((line) => line.notLoadedReason);
  const Icon = challan.transportMode === "PORTER" ? UserRound : Truck;
  const printHref = `/orders/challan?id=${orderId}&challan=${challan.id}`;

  return (
    <li className={cn("overflow-hidden rounded-xl border", isLoaded ? "border-[color-mix(in_srgb,var(--success)_40%,transparent)]" : "border-primary/50")}>
      <div className="flex items-start gap-3 p-4">
        <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", isLoaded ? "bg-[color-mix(in_srgb,var(--success)_14%,transparent)] text-[var(--success)]" : "bg-primary/10 text-primary")}>
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base font-semibold">{vehicleLine(challan, vehicleTypeLabel)}</p>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                isLoaded ? "bg-[var(--success)] text-white" : "bg-[color-mix(in_srgb,var(--warning)_18%,transparent)] text-[var(--warning)]",
              )}
            >
              {isLoaded ? "Loaded and sent" : "Waiting to load"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">Challan {challan.challanNumber}</p>
          <p className="mt-1.5 text-sm">
            <strong>{pieces}</strong> pieces from {pickups.join(" and ") || "—"}
            {challan.driverName || challan.driverPhone ? <> · Driver {[challan.driverName, challan.driverPhone].filter(Boolean).join(", ")}</> : null}
            {challan.dispatchOn ? <> · Leaves {formatEventDate(challan.dispatchOn)}{challan.dispatchTime ? ` ${challan.dispatchTime}` : ""}</> : null}
          </p>
          {isLoaded ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Confirmed by {challan.loadedBy}
              {challan.sentWithoutPayment ? " · sent before payment" : ""}
            </p>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">Next: print the challan, load the vehicle, then press Confirm loaded.</p>
          )}
          {leftBehind.length ? (
            <p className="mt-1 text-xs text-[var(--warning)]">
              Left behind:{" "}
              {leftBehind
                .map((l) => `${l.quantity - (l.loadedQuantity ?? 0)} ${l.itemName} (${NOT_LOADED_LABEL[l.notLoadedReason!].toLowerCase()}${l.notLoadedNote ? `: ${l.notLoadedNote}` : ""})`)
                .join(", ")}
            </p>
          ) : null}
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-1.5 text-xs font-medium text-primary hover:underline">
            {open ? "Hide items" : `See the ${challan.lines.length} item${challan.lines.length === 1 ? "" : "s"}`}
          </button>
          {open ? (
            <ul className="mt-1.5 divide-y divide-border rounded-lg border border-border text-sm">
              {challan.lines.map((line) => (
                <li key={line.id} className="flex justify-between gap-3 px-3 py-1.5">
                  <span className="min-w-0">
                    {line.itemName}
                    {line.warehouseName && pickups.length > 1 ? <span className="text-xs text-muted-foreground"> · {line.warehouseName}</span> : null}
                  </span>
                  <span className="tabular shrink-0 text-muted-foreground">
                    {isLoaded ? `${line.loadedQuantity ?? 0} of ${line.quantity}` : line.quantity}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/30 px-4 py-2.5">
        <Link href={printHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <Printer />
          Print challan
        </Link>
        {canEdit ? (
          <Button size="sm" variant="ghost" onClick={onEdit}>
            <Pencil />
            Change
          </Button>
        ) : null}
        {canEdit ? (
          <Button size="sm" variant="ghost" onClick={onRemove} className="text-destructive hover:text-destructive">
            <Trash2 />
            Remove
          </Button>
        ) : null}
        {canAccept ? (
          <Button size="sm" onClick={onAccept} className="ml-auto">
            <PackageCheck />
            Confirm loaded
          </Button>
        ) : null}
      </div>
    </li>
  );
}
