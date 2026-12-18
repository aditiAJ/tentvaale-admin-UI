"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Download,
  FileText,
  PackageCheck,
  Pencil,
  Printer,
  Search,
  Trash2,
  Truck,
  Undo2,
  UserRound,
  Warehouse,
} from "lucide-react";
import { vehicleTypeLabel } from "@/features/master-data/trucks";
import { formatPhone } from "@/features/master-data/drivers";
import { listProducts, masterDataKeys } from "@/features/master-data/api";
import { ProductPicture } from "@/features/master-data/components/BundleProductLibrary";
import { useCan } from "@/features/auth";
import { formatEventDate } from "@/features/orders/display";
import type { OrderView } from "@/features/orders/types";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { ApiError } from "@/services/api-client";
import { Skeleton } from "@/components/ui/skeleton";
import { AcceptChallanDialog } from "./AcceptChallanDialog";
import { ChallanDialog, rowKey } from "./ChallanDialog";
import { QuantityStepper } from "./QuantityStepper";
import {
  NOT_LOADED_LABEL,
  cancelChallan,
  challanKeys,
  markNotDeliverable,
  removeNotDeliverable,
  rowIsFor,
  sameStock,
  useChallanBoard,
  vehicleLine,
  type Challan,
  type ChallanBoard,
  type ChallanStockRow,
  type NotDeliverableMark,
} from "./api";

type Step = "lists" | "products" | "vehicle";
/** A warehouse's dispatch list by its id, or the typed-in items. */
type ListId = number | "other";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const num = (text: string | undefined) => Number(text) || 0;

/** Pieces of the order: still to load, on vehicles waiting, already sent. */
function totalsOf(data: ChallanBoard) {
  const ordered = data.items.reduce((s, i) => s + i.ordered, 0) + data.oneTimeItems.reduce((s, i) => s + i.ordered, 0);
  const sent =
    data.items.reduce((s, i) => s + i.dispatched, 0) +
    data.challans.filter((c) => c.status === "LOADED").flatMap((c) => c.lines).filter((l) => l.productId == null).reduce((s, l) => s + (l.loadedQuantity ?? 0), 0);
  const waiting = data.challans.filter((c) => c.status === "OPEN").flatMap((c) => c.lines).reduce((s, l) => s + l.quantity, 0);
  // Absent from a backend older than the not-deliverable marks.
  const aside = (data.notDeliverable ?? []).reduce((s, m) => s + m.quantity, 0);
  return { ordered, sent, waiting, aside, left: Math.max(ordered - sent - waiting - aside, 0) };
}

/**
 * Dispatch and trucks, inside the order page. Two clearly apart things side by side: on the left the work, in three
 * steps (choose a warehouse's dispatch list, tick its products, give them a vehicle); on the right the vehicles made so
 * far, each with its own challan to print, load and confirm. Ticks are kept while moving between lists, so one vehicle
 * can collect from several warehouses.
 */
export function DispatchWorkspace({ order, venue }: { order: OrderView; venue: string | null }) {
  const queryClient = useQueryClient();
  const canManage = useCan("STOCK_MOVE");
  const canAccept = useCan("STOCK_LOAD_ACCEPT");
  const board = useChallanBoard(order.id);
  const products = useQuery({ queryKey: masterDataKeys.products, queryFn: ({ signal }) => listProducts(signal) });
  const [step, setStep] = useState<Step>("lists");
  const [listId, setListId] = useState<ListId | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Challan | null>(null);
  const [accepting, setAccepting] = useState<Challan | null>(null);
  const [removing, setRemoving] = useState<Challan | null>(null);
  const [marking, setMarking] = useState<MarkTarget | null>(null);
  const flowTop = useRef<HTMLDivElement>(null);
  // Each step starts at the top of the flow, not of the page.
  const toFlow = () => flowTop.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  const dispatchable = order.status === "CONFIRMED" || order.status === "DISPATCHED" || order.status === "INSTALLATION";
  const data = board.data;
  if (board.isPending) return <Skeleton className="h-96" />;
  if (board.isError || !data) return <Alert tone="error" title="Could not load the dispatch lists and vehicles of this order. Reload the page to try again." />;

  const totals = totalsOf(data);
  const itemOf = (row: ChallanStockRow) => data.items.find((item) => rowIsFor(row, item));
  const leftAt = (row: ChallanStockRow) => Math.min(row.free, itemOf(row)?.left ?? 0);
  /** The most this row can take, given what other warehouses' rows of the same item have ticked. */
  const maxAt = (row: ChallanStockRow, from: Record<string, string>) => {
    const item = itemOf(row);
    if (!item) return 0;
    const elsewhere = data.stock.filter((other) => other !== row && rowIsFor(other, item)).reduce((s, other) => s + num(from[rowKey(other)]), 0);
    // Colour rows of one product share the warehouse's free units.
    const shared = data.stock.filter((other) => other !== row && sameStock(other, row)).reduce((s, other) => s + num(from[rowKey(other)]), 0);
    return Math.max(Math.min(row.free - shared, item.left - elsewhere), 0);
  };

  /** A product is set aside for the whole order, not per warehouse: the order item a stock row belongs to. */
  const markTargetOf = (row: ChallanStockRow): MarkTarget | null => {
    const item = itemOf(row);
    return item
      ? {
          name: item.name,
          left: item.left,
          productId: item.productId,
          variantId: item.variantId,
          colourId: item.colourId,
          keys: data.stock.filter((other) => rowIsFor(other, item)).map(rowKey),
        }
      : null;
  };

  const lists = [...new Map(data.stock.map((row) => [row.warehouseId, row.warehouseName])).entries()]
    .map(([id, name]) => ({ id, name, rows: data.stock.filter((row) => row.warehouseId === id && leftAt(row) > 0) }))
    .filter((list) => list.rows.length > 0);
  const oneTime = data.oneTimeItems.filter((item) => item.left > 0);
  const unplaced = data.items.filter((item) => item.left > 0 && !data.stock.some((row) => rowIsFor(row, item)));
  const short = data.items
    .filter((item) => !unplaced.includes(item))
    .map((item) => ({ item, missing: item.left - data.stock.filter((row) => rowIsFor(row, item)).reduce((s, row) => s + row.free, 0) }))
    .filter(({ missing }) => missing > 0);

  const tickedIn = (id: ListId) =>
    Object.entries(picked)
      .filter(([key]) => (id === "other" ? key.startsWith("one:") : key.startsWith(`${id}:`)))
      .reduce((s, [, v]) => s + num(v), 0);
  const tickedPieces = Object.values(picked).reduce((s, v) => s + num(v), 0);
  const tickedItems = Object.values(picked).filter((v) => num(v) > 0).length;
  const tickedLists = [...lists.map((l) => l.id as ListId), "other" as const].filter((id) => tickedIn(id) > 0).length;
  const canPick = canManage && dispatchable;
  const chosen = Object.fromEntries(Object.entries(picked).filter(([, v]) => num(v) > 0));

  const live = data.challans.filter((c) => c.status !== "CANCELLED");
  const nothingLeft = lists.length === 0 && oneTime.length === 0;
  const open = (id: ListId) => {
    setListId(id);
    setStep("products");
    toFlow();
  };

  const flow = dispatchable ? (
    <div ref={flowTop} className="min-w-0 scroll-mt-4 space-y-4">
      <FlowSteps
        step={step}
        canProducts={listId !== null}
        canVehicle={tickedPieces > 0}
        onGo={setStep}
      />

      {step === "lists" ? (
        <section className="space-y-3" aria-labelledby="lists-title">
          <div>
            <h3 id="lists-title" className="text-base font-semibold">
              Choose a dispatch list
            </h3>
            <p className="text-sm text-muted-foreground">One list per warehouse. Open a list and tick its products. A vehicle can take products from more than one list.</p>
          </div>
          {nothingLeft ? (
            <p className="flex items-center gap-2 rounded-xl border border-[color-mix(in_srgb,var(--success)_40%,transparent)] p-4 text-sm font-semibold text-[var(--success)]">
              <CheckCircle2 className="size-5 shrink-0" />
              {totals.left === 0 && totals.waiting === 0 ? "All done. Every item of this order has been sent." : "Every item is on a vehicle. Load them and confirm on the right."}
            </p>
          ) : (
            <div className="grid gap-3 @xl:grid-cols-2">
              {lists.map((list) => (
                <ListCard
                  key={list.id}
                  icon={<Warehouse className="size-5" />}
                  title={list.name}
                  detail={`${plural(list.rows.length, "product")} · ${list.rows.reduce((s, r) => s + leftAt(r), 0)} pieces to load`}
                  ticked={tickedIn(list.id)}
                  pdf={`/orders/dispatch?id=${order.id}&warehouse=${list.id}`}
                  onOpen={() => open(list.id)}
                />
              ))}
              {oneTime.length ? (
                <ListCard
                  icon={<ClipboardList className="size-5" />}
                  title="Other items"
                  detail={`${plural(oneTime.length, "item")} typed on the quotation, not from a warehouse`}
                  ticked={tickedIn("other")}
                  onOpen={() => open("other")}
                />
              ) : null}
            </div>
          )}
          <StockNotes unplaced={unplaced.map((i) => `${i.name} (${i.left})`)} short={short.map(({ item, missing }) => `${item.name}: ${missing} more needed`)} />
          <NotDeliverableList orderId={order.id} marks={data.notDeliverable ?? []} canUndo={canPick} />
        </section>
      ) : null}

      {step === "products" && listId !== null ? (
        <ProductsStep
          key={String(listId)}
          title={listId === "other" ? "Other items" : `Dispatch list · ${lists.find((l) => l.id === listId)?.name ?? "Warehouse"}`}
          pdf={listId === "other" ? null : `/orders/dispatch?id=${order.id}&warehouse=${listId}`}
          rows={
            listId === "other"
              ? oneTime.map((item) => ({
                  key: `one:${item.orderLineId}`,
                  name: item.name,
                  left: item.left,
                  max: item.left,
                  picture: null,
                  target: { name: item.name, left: item.left, orderLineId: item.orderLineId, keys: [`one:${item.orderLineId}`] },
                }))
              : (lists.find((l) => l.id === listId)?.rows ?? []).map((row) => ({
                  key: rowKey(row),
                  name: row.name,
                  left: leftAt(row),
                  max: maxAt(row, picked),
                  target: markTargetOf(row),
                  picture: (
                    <ProductPicture
                      product={products.data?.find((p) => p.id === String(row.productId))}
                      variantId={row.variantId != null ? String(row.variantId) : undefined}
                      className="size-12 rounded-lg border border-border"
                    />
                  ),
                }))
          }
          picked={picked}
          setPicked={setPicked}
          canPick={canPick}
          onBack={() => setStep("lists")}
          onMark={setMarking}
        />
      ) : null}

      {step === "vehicle" && tickedPieces > 0 ? (
        <ChallanDialog
          inline
          board={data}
          chosen={chosen}
          venue={venue}
          onClose={() => {
            setStep(listId === null ? "lists" : "products");
            toFlow();
          }}
          onSaved={() => {
            setPicked({});
            setListId(null);
            setStep("lists");
            toFlow();
          }}
        />
      ) : null}

      {step !== "vehicle" && tickedPieces > 0 && canPick ? (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-primary/50 bg-card/95 p-3 shadow-lg backdrop-blur sm:gap-3">
          <p className="mr-auto text-sm">
            <strong>{tickedItems}</strong> {tickedItems === 1 ? "product" : "products"} · <strong>{tickedPieces}</strong> pieces ticked
            {tickedLists > 1 ? <span className="text-muted-foreground"> from {tickedLists} lists</span> : null}
          </p>
          <Button variant="ghost" size="sm" onClick={() => setPicked({})}>
            Clear
          </Button>
          <Button
            onClick={() => {
              setStep("vehicle");
              toFlow();
            }}
          >
            <Truck />
            Assign a vehicle
            <ArrowRight />
          </Button>
        </div>
      ) : null}
    </div>
  ) : null;

  return (
    <div className="@container space-y-4">
      <Summary totals={totals} vehicles={live.length} />

      {data.paymentBlocker && dispatchable ? (
        <div className="flex gap-3 rounded-xl border border-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-3 text-sm">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-[var(--warning)]" />
          <p>
            <strong>Payment not received yet.</strong>{" "}
            <span className="text-muted-foreground">You can prepare vehicles now. When you confirm loading, you will be asked whether to send without payment.</span>
          </p>
        </div>
      ) : null}

      <div className={cn("grid items-start gap-4", flow && "@3xl:grid-cols-[minmax(0,1fr)_20rem] @5xl:grid-cols-[minmax(0,1fr)_23rem]")}>
        {flow}
        <VehiclesColumn
          orderId={order.id}
          challans={data.challans}
          canEdit={canManage && dispatchable}
          canAccept={canAccept && dispatchable}
          onEdit={setEditing}
          onAccept={setAccepting}
          onRemove={setRemoving}
        />
      </div>

      {editing ? <ChallanDialog board={data} existing={editing} venue={venue} onClose={() => setEditing(null)} /> : null}
      {marking ? (
        <MarkDialog
          orderId={order.id}
          target={marking}
          onClose={() => setMarking(null)}
          onDone={() =>
            // Its ticks go: what was ticked may now be more than is left.
            setPicked((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !marking.keys.includes(key))))
          }
        />
      ) : null}
      {accepting ? (
        <AcceptChallanDialog orderId={order.id} challan={accepting} paymentBlocker={data.paymentBlocker} onClose={() => setAccepting(null)} />
      ) : null}
      {removing ? (
        <ConfirmDialog
          title="Remove this vehicle?"
          description={`${removing.challanNumber} (${vehicleLine(removing, vehicleTypeLabel)}) is removed and its products go back to their dispatch lists. Nothing has left yet, so nothing else changes.`}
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

/** How far the order is: still to load, on vehicles waiting, sent. */
function Summary({ totals, vehicles }: { totals: ReturnType<typeof totalsOf>; vehicles: number }) {
  const pct = (n: number) => (totals.ordered ? Math.round((n / totals.ordered) * 100) : 0);
  const tiles = [
    { n: totals.left, label: "still to load", tone: "text-[var(--warning)]" },
    { n: totals.waiting, label: `on ${plural(vehicles, "vehicle")}, waiting`, tone: "text-primary" },
    { n: totals.sent, label: "sent", tone: "text-[var(--success)]" },
    ...(totals.aside ? [{ n: totals.aside, label: "not deliverable", tone: "text-destructive" }] : []),
  ];
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-4" aria-label="Progress">
      <div className={cn("grid divide-x divide-border text-center", tiles.length === 4 ? "grid-cols-2 gap-y-3 sm:grid-cols-4" : "grid-cols-3")}>
        {tiles.map((tile) => (
          <div key={tile.label} className="px-2">
            <p className={cn("tabular text-2xl font-semibold sm:text-3xl", tile.tone)}>{tile.n}</p>
            <p className="text-xs text-muted-foreground">{tile.label}</p>
          </div>
        ))}
      </div>
      <div
        className="flex h-2 overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${totals.sent} sent, ${totals.waiting} waiting, ${totals.left} still to load, of ${totals.ordered}`}
      >
        <span className="bg-[var(--success)]" style={{ width: `${pct(totals.sent)}%` }} />
        <span className="bg-primary" style={{ width: `${pct(totals.waiting)}%` }} />
      </div>
      <p className="text-center text-xs text-muted-foreground">{totals.ordered} pieces in this order</p>
    </section>
  );
}

/** 1 Dispatch list · 2 Products · 3 Vehicle. A step already reachable can be clicked. */
function FlowSteps({ step, canProducts, canVehicle, onGo }: { step: Step; canProducts: boolean; canVehicle: boolean; onGo: (step: Step) => void }) {
  const steps: { key: Step; label: string; ok: boolean }[] = [
    { key: "lists", label: "Dispatch list", ok: true },
    { key: "products", label: "Products", ok: canProducts },
    { key: "vehicle", label: "Vehicle", ok: canVehicle },
  ];
  const at = steps.findIndex((s) => s.key === step);
  return (
    <ol className="flex items-center gap-1.5 rounded-2xl border border-border bg-card p-1.5 sm:gap-2" aria-label="Steps">
      {steps.map((s, i) => {
        const now = i === at;
        const done = i < at;
        return (
          <li key={s.key} className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={!s.ok || now}
              onClick={() => onGo(s.key)}
              aria-current={now ? "step" : undefined}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-2 text-left text-sm transition-colors sm:px-3",
                now ? "bg-primary text-primary-foreground" : s.ok ? "hover:bg-muted" : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                  now ? "bg-primary-foreground text-primary" : done ? "bg-[var(--success)] text-white" : "bg-muted",
                )}
              >
                {done ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className="truncate font-medium">{s.label}</span>
            </button>
            {i < steps.length - 1 ? <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground sm:block" /> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** One dispatch list to choose: a warehouse, or the typed-in items. */
function ListCard({
  icon,
  title,
  detail,
  ticked,
  pdf,
  onOpen,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  ticked: number;
  pdf?: string;
  onOpen: () => void;
}) {
  return (
    <div className={cn("flex flex-col overflow-hidden rounded-2xl border bg-card transition-colors", ticked ? "border-primary" : "border-border hover:border-primary/50")}>
      <button type="button" onClick={onOpen} className="flex flex-1 items-start gap-3 p-4 text-left">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium tracking-wide text-muted-foreground uppercase">Dispatch list</span>
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-muted-foreground">{detail}</span>
          {ticked ? (
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
              <Check className="size-3" /> {ticked} pieces ticked
            </span>
          ) : null}
        </span>
      </button>
      <div className="flex items-center gap-2 border-t border-border bg-muted/30 px-4 py-2">
        {pdf ? (
          <Link href={pdf} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <Download />
            PDF
          </Link>
        ) : null}
        <Button size="sm" variant="outline" className="ml-auto" onClick={onOpen}>
          Open list
          <ArrowRight />
        </Button>
      </div>
    </div>
  );
}

interface ProductRow {
  key: string;
  name: string;
  left: number;
  /** The most that can be ticked now (another list may have ticked some of the same product). */
  max: number;
  picture: React.ReactNode;
  /** What the "not deliverable" button sets aside: the whole order item, across warehouses. */
  target: MarkTarget | null;
}

/** An order item to set aside: a product (as the board keys it) or a one-time item, and the ticks it covers. */
interface MarkTarget {
  name: string;
  left: number;
  productId?: number;
  variantId?: number | null;
  colourId?: number | null;
  orderLineId?: string;
  keys: string[];
}

/** Step 2: one dispatch list's products, with tick boxes and − / + to send fewer than all. */
function ProductsStep({
  title,
  pdf,
  rows,
  picked,
  setPicked,
  canPick,
  onBack,
  onMark,
}: {
  title: string;
  pdf: string | null;
  rows: ProductRow[];
  picked: Record<string, string>;
  setPicked: (update: (current: Record<string, string>) => Record<string, string>) => void;
  canPick: boolean;
  onBack: () => void;
  onMark: (target: MarkTarget) => void;
}) {
  const [search, setSearch] = useState("");
  const shown = rows.filter((row) => row.name.toLowerCase().includes(search.trim().toLowerCase()));
  const allOn = rows.length > 0 && rows.every((row) => row.key in picked || row.max <= 0);
  const setAll = (on: boolean) =>
    setPicked((current) => {
      const next = { ...current };
      for (const row of rows) {
        if (!on) delete next[row.key];
        else if (!(row.key in next) && row.max > 0) next[row.key] = String(row.max);
      }
      return next;
    });

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card" aria-label={title}>
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-3 sm:px-4">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft />
          All lists
        </Button>
        <h3 className="mr-auto min-w-0 font-semibold">{title}</h3>
        {pdf ? (
          <Link href={pdf} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Download />
            PDF
          </Link>
        ) : null}
      </header>
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/30 px-3 py-2 sm:px-4">
        {rows.length > 6 ? (
          <label className="relative min-w-0 flex-1 basis-48">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a product" className="pl-8" aria-label="Find a product" />
          </label>
        ) : (
          <p className="flex-1 text-sm text-muted-foreground">Tick what goes on one vehicle. Change the number to send fewer.</p>
        )}
        {canPick ? (
          <Button size="sm" variant={allOn ? "ghost" : "outline"} onClick={() => setAll(!allOn)}>
            {allOn ? "Untick all" : "Tick all"}
          </Button>
        ) : null}
      </div>
      <ul className="divide-y divide-border">
        {shown.map((row) => {
          const on = row.key in picked;
          return (
            <li key={row.key}>
              <label className={cn("flex items-center gap-3 px-3 py-2.5 sm:px-4", canPick && "cursor-pointer", on && "bg-primary/5")}>
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-[var(--primary)]"
                  checked={on}
                  disabled={!canPick || (!on && row.max <= 0)}
                  onChange={(event) =>
                    setPicked((current) => {
                      const next = { ...current };
                      if (event.target.checked) next[row.key] = String(row.max);
                      else delete next[row.key];
                      return next;
                    })
                  }
                />
                {row.picture}
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{row.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {row.max < row.left && !on ? `${row.left} to load · ${row.max} free (rest ticked in another list)` : `${row.left} to load`}
                  </span>
                </span>
                {on ? (
                  <span onClick={(event) => event.preventDefault()} className="shrink-0">
                    <QuantityStepper
                      value={picked[row.key]}
                      max={Math.max(row.max, num(picked[row.key]))}
                      label={row.name}
                      onChange={(v) => setPicked((current) => ({ ...current, [row.key]: v }))}
                    />
                  </span>
                ) : (
                  <span className="tabular w-12 shrink-0 text-right text-lg font-semibold">{row.left}</span>
                )}
                {canPick && row.target && row.target.left > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9 shrink-0 text-muted-foreground hover:text-destructive"
                    title="Not deliverable"
                    aria-label={`Mark ${row.name} not deliverable`}
                    onClick={(event) => {
                      event.preventDefault();
                      onMark(row.target!);
                    }}
                  >
                    <Ban />
                  </Button>
                ) : null}
              </label>
            </li>
          );
        })}
        {shown.length === 0 ? <li className="px-4 py-6 text-center text-sm text-muted-foreground">No product matches “{search}”.</li> : null}
      </ul>
    </section>
  );
}

/** Products that can't be ticked: in no warehouse, or not enough of them there. */
function StockNotes({ unplaced, short }: { unplaced: string[]; short: string[] }) {
  if (!unplaced.length && !short.length) return null;
  return (
    <div className="flex gap-3 rounded-xl border border-dashed border-[var(--warning)] p-3 text-sm">
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-[var(--warning)]" />
      <div className="space-y-1">
        {unplaced.length ? (
          <p>
            <strong>Not in any warehouse:</strong> <span className="text-muted-foreground">{unplaced.join(", ")}.</span>
          </p>
        ) : null}
        {short.length ? (
          <p>
            <strong>Not enough stock:</strong> <span className="text-muted-foreground">{short.join(", ")}.</span>
          </p>
        ) : null}
        <p className="text-muted-foreground">
          These can&apos;t go on a vehicle until stock is added.{" "}
          <Link href="/master-data/warehouses" className="font-medium text-primary hover:underline">
            Go to Warehouses
          </Link>
        </p>
      </div>
    </div>
  );
}

/** The right side: vehicles and their challans, kept apart from the dispatch lists by its own surface. */
function VehiclesColumn({
  orderId,
  challans,
  canEdit,
  canAccept,
  onEdit,
  onAccept,
  onRemove,
}: {
  orderId: string;
  challans: Challan[];
  canEdit: boolean;
  canAccept: boolean;
  onEdit: (challan: Challan) => void;
  onAccept: (challan: Challan) => void;
  onRemove: (challan: Challan) => void;
}) {
  const [showRemoved, setShowRemoved] = useState(false);
  const waiting = challans.filter((c) => c.status === "OPEN");
  const loaded = challans.filter((c) => c.status === "LOADED");
  const removed = challans.filter((c) => c.status === "CANCELLED");
  const live = [...waiting, ...loaded];
  return (
    <aside className="space-y-3 rounded-2xl border border-border bg-muted/40 p-3 sm:p-4 @3xl:sticky @3xl:top-4" aria-label="Vehicles and challans">
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 items-center justify-center rounded-xl bg-foreground text-background">
          <Truck className="size-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">Vehicles &amp; challans</h3>
          <p className="text-xs text-muted-foreground">Each vehicle has its own challan</p>
        </div>
        {live.length ? <span className="tabular rounded-full bg-foreground px-2 py-0.5 text-xs font-semibold text-background">{live.length}</span> : null}
      </div>

      {live.length ? (
        <ul className="space-y-2.5">
          {live.map((challan) => (
            <VehicleCard
              key={challan.id}
              orderId={orderId}
              challan={challan}
              canEdit={canEdit && challan.status === "OPEN"}
              canAccept={canAccept && challan.status === "OPEN"}
              onEdit={() => onEdit(challan)}
              onAccept={() => onAccept(challan)}
              onRemove={() => onRemove(challan)}
            />
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card p-5 text-center">
          <Truck className="mx-auto size-7 text-muted-foreground" />
          <p className="mt-2 text-sm font-semibold">No vehicle yet</p>
          <p className="text-xs text-muted-foreground">Open a dispatch list, tick products, then assign a vehicle.</p>
        </div>
      )}

      {live.length > 1 ? (
        <Link href={`/orders/challan?id=${orderId}&challan=all`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-full bg-card")}>
          <Printer />
          Print all challans together
        </Link>
      ) : null}

      {removed.length ? (
        <div>
          <button type="button" onClick={() => setShowRemoved((v) => !v)} className="text-xs text-muted-foreground hover:text-foreground" aria-expanded={showRemoved}>
            {showRemoved ? "Hide" : "Show"} {plural(removed.length, "removed vehicle")}
          </button>
          {showRemoved ? (
            <ul className="mt-1.5 space-y-1 text-xs text-muted-foreground">
              {removed.map((c) => (
                <li key={c.id}>
                  {c.challanNumber} · {vehicleLine(c, vehicleTypeLabel)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}

/** A vehicle as a challan ticket: number on top, what it carries, and the next thing to do. */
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

  return (
    <li className={cn("overflow-hidden rounded-xl border bg-card shadow-sm", isLoaded ? "border-[color-mix(in_srgb,var(--success)_45%,transparent)]" : "border-border")}>
      <div className={cn("flex items-center justify-between gap-2 border-b border-dashed px-3 py-1.5 text-xs", isLoaded ? "border-[color-mix(in_srgb,var(--success)_45%,transparent)]" : "border-border")}>
        <span className="flex items-center gap-1.5 font-mono font-semibold">
          <FileText className="size-3.5 text-muted-foreground" />
          {challan.challanNumber}
        </span>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 font-semibold",
            isLoaded ? "bg-[var(--success)] text-white" : "bg-[color-mix(in_srgb,var(--warning)_18%,transparent)] text-[var(--warning)]",
          )}
        >
          {isLoaded ? "Sent" : "Waiting to load"}
        </span>
      </div>
      <div className="space-y-1 p-3">
        <p className="flex items-center gap-2 font-semibold">
          <Icon className={cn("size-4 shrink-0", isLoaded ? "text-[var(--success)]" : "text-primary")} />
          <span className="min-w-0 truncate">{vehicleLine(challan, vehicleTypeLabel)}</span>
        </p>
        <p className="text-sm">
          <strong>{pieces}</strong> pieces · from {pickups.join(", ") || "—"}
        </p>
        {challan.driverName || challan.driverPhone ? (
          <p className="flex items-center gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5 text-sm">
            <UserRound className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0">
              <span className="text-muted-foreground">Driver: </span>
              <span className="font-medium">{challan.driverName ?? "Name not given"}</span>
              {challan.driverPhone ? <span className="tabular text-muted-foreground"> · {formatPhone(challan.driverPhone)}</span> : null}
            </span>
          </p>
        ) : isLoaded ? (
          <p className="text-xs text-muted-foreground">No driver recorded</p>
        ) : (
          <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--warning)]">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            No driver assigned
          </p>
        )}
        {challan.dispatchOn ? (
          <p className="text-xs text-muted-foreground">
            Leaves {formatEventDate(challan.dispatchOn)}
            {challan.dispatchTime ? ` ${challan.dispatchTime}` : ""}
          </p>
        ) : null}
        {isLoaded ? (
          <p className="text-xs text-muted-foreground">
            Confirmed by {challan.loadedBy}
            {challan.sentWithoutPayment ? " · sent before payment" : ""}
          </p>
        ) : null}
        {leftBehind.length ? (
          <p className="text-xs text-[var(--warning)]">
            Left behind:{" "}
            {leftBehind
              .map((l) => `${l.quantity - (l.loadedQuantity ?? 0)} ${l.itemName} (${NOT_LOADED_LABEL[l.notLoadedReason!].toLowerCase()}${l.notLoadedNote ? `: ${l.notLoadedNote}` : ""})`)
              .join(", ")}
          </p>
        ) : null}
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="text-xs font-medium text-primary hover:underline">
          {open ? "Hide products" : `See the ${plural(challan.lines.length, "product")}`}
        </button>
        {open ? (
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {challan.lines.map((line) => (
              <li key={line.id} className="flex justify-between gap-3 px-2.5 py-1.5">
                <span className="min-w-0">
                  {line.itemName}
                  {line.warehouseName && pickups.length > 1 ? <span className="text-xs text-muted-foreground"> · {line.warehouseName}</span> : null}
                </span>
                <span className="tabular shrink-0 text-muted-foreground">{isLoaded ? `${line.loadedQuantity ?? 0} of ${line.quantity}` : line.quantity}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1 border-t border-border bg-muted/30 px-2 py-2">
        <Link href={`/orders/challan?id=${orderId}&challan=${challan.id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <Printer />
          Print
        </Link>
        {canEdit ? (
          <Button size="sm" variant="ghost" onClick={onEdit}>
            <Pencil />
            Change
          </Button>
        ) : null}
        {canEdit ? (
          <Button size="sm" variant="ghost" onClick={onRemove} className="text-destructive hover:text-destructive" aria-label={`Remove ${challan.challanNumber}`}>
            <Trash2 />
          </Button>
        ) : null}
        {canAccept ? (
          <Button size="sm" onClick={onAccept} className="mt-1 w-full">
            <PackageCheck />
            Confirm loaded &amp; dispatch
          </Button>
        ) : null}
      </div>
    </li>
  );
}

const QUICK_REMARKS = ["Damaged", "Not in stock", "Customer does not need it", "Not ready in time"];

/** How many pieces of a product can't be delivered, and why. */
function MarkDialog({ orderId, target, onClose, onDone }: { orderId: string; target: MarkTarget; onClose: () => void; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState(String(target.left));
  const [remark, setRemark] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () =>
      markNotDeliverable(orderId, {
        productId: target.productId,
        variantId: target.variantId,
        colourId: target.colourId,
        orderLineId: target.orderLineId,
        quantity: num(quantity),
        remark: remark.trim(),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: challanKeys.board(orderId) });
      toast.success(`${target.name} set aside as not deliverable`);
      onDone();
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not save. Please try again."),
  });
  const submit = () => {
    setError(null);
    if (num(quantity) < 1 || num(quantity) > target.left) return setError(`Enter between 1 and ${target.left} pieces.`);
    if (!remark.trim()) return setError("Write why it can't be delivered.");
    save.mutate();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title="Not deliverable"
      description={`${target.name}: these pieces leave the dispatch lists. You can undo it later.`}
      className="max-w-lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={submit} disabled={save.isPending}>
            <Ban />
            Mark not deliverable
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="error" title={error} /> : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">How many pieces?</p>
            <p className="text-xs text-muted-foreground">{target.left} still to load</p>
          </div>
          <QuantityStepper value={quantity} max={target.left} label="Pieces not deliverable" onChange={setQuantity} />
        </div>
        <Field label="Why" required>
          {(props) => <Textarea {...props} value={remark} onChange={(event) => setRemark(event.target.value)} rows={2} maxLength={300} placeholder="Example: legs broken, sent for repair" />}
        </Field>
        <div className="flex flex-wrap gap-2">
          {QUICK_REMARKS.map((text) => (
            <button
              key={text}
              type="button"
              onClick={() => setRemark(text)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                remark === text ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50",
              )}
            >
              {text}
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}

/** What was set aside, with the remark and who did it; Undo puts it back on the lists. */
function NotDeliverableList({ orderId, marks, canUndo }: { orderId: string; marks: NotDeliverableMark[]; canUndo: boolean }) {
  const queryClient = useQueryClient();
  const undo = useMutation({
    mutationFn: (id: string) => removeNotDeliverable(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: challanKeys.board(orderId) });
      toast.success("Put back on the dispatch list");
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not undo. Please try again."),
  });
  if (!marks.length) return null;
  return (
    <section className="overflow-hidden rounded-2xl border border-destructive/40" aria-label="Not deliverable">
      <p className="flex items-center gap-2 bg-destructive/5 px-4 py-2.5 text-sm font-semibold text-destructive">
        <Ban className="size-4" />
        Not deliverable · {marks.reduce((s, m) => s + m.quantity, 0)} pieces
      </p>
      <ul className="divide-y divide-border">
        {marks.map((mark) => (
          <li key={mark.id} className="flex items-start gap-3 px-4 py-2.5">
            <span className="tabular w-10 shrink-0 text-lg font-semibold text-destructive">{mark.quantity}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{mark.itemName}</span>
              <span className="block text-sm text-muted-foreground">“{mark.remark}”</span>
              <span className="block text-xs text-muted-foreground">
                {[mark.createdBy, mark.createdAt ? formatEventDate(mark.createdAt.slice(0, 10)) : null].filter(Boolean).join(" · ")}
              </span>
            </span>
            {canUndo ? (
              <Button size="sm" variant="ghost" onClick={() => undo.mutate(mark.id)} disabled={undo.isPending}>
                <Undo2 />
                Undo
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
