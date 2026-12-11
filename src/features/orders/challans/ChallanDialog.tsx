"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Loader2, PackagePlus, Plus, Truck, UserRound, Warehouse } from "lucide-react";
import { toast } from "sonner";
import { listDrivers, listTrucks, masterDataKeys } from "@/features/master-data/api";
import { DriverDialog, TruckDialog } from "@/features/master-data";
import { VEHICLE_TYPES, truckStatus, vehicleTypeLabel } from "@/features/master-data/trucks";
import { formatPhone } from "@/features/master-data/drivers";
import { useCan } from "@/features/auth";
import { ApiError } from "@/services/api-client";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { QuantityStepper } from "./QuantityStepper";
import {
  challanKeys,
  createChallan,
  rowIsFor,
  sameStock,
  updateChallan,
  type Challan,
  type ChallanBoard,
  type ChallanRequest,
  type ChallanStockRow,
  type TransportMode,
} from "./api";

export const rowKey = (row: { warehouseId: number; productId: number; variantId: number | null; colourId?: number | null }) =>
  `${row.warehouseId}:${row.productId}:${row.variantId ?? ""}:${row.colourId ?? ""}`;
const count = (text: string | undefined) => (text && /^\d+$/.test(text.trim()) ? Number(text) : 0);

/**
 * Adds a vehicle to an order, or changes one that is still waiting to load, in two plain steps: the vehicle (our own
 * truck or a hired one), then what goes on it from each warehouse. A vehicle can collect from several warehouses; a
 * warehouse can fill several vehicles (one challan each). The numbers here guide; the server checks them again.
 */
export function ChallanDialog({
  board,
  existing,
  focusWarehouseId,
  chosen,
  venue,
  onClose,
  onSaved,
  inline = false,
}: {
  board: ChallanBoard;
  existing?: Challan;
  /** The warehouse whose "Add a vehicle from here" opened this: listed first and open. */
  focusWarehouseId?: number;
  /** Items already ticked on the dispatch list (same keys as the quantities here): then only the vehicle is asked. */
  chosen?: Record<string, string>;
  /** The event venue, where a new vehicle goes unless changed. */
  venue: string | null;
  onClose: () => void;
  onSaved?: () => void;
  /** Drawn in the page as a step of the dispatch flow, not as a pop-up. Cancel then reads Back. */
  inline?: boolean;
}) {
  const queryClient = useQueryClient();
  const canAddTruck = useCan("TRUCK_ADD");
  const [step, setStep] = useState<1 | 2>(1);
  const [mode, setMode] = useState<TransportMode>(existing?.transportMode ?? "OWN_TRUCK");
  const [truckId, setTruckId] = useState(existing?.truckId ? String(existing.truckId) : "");
  const [addingTruck, setAddingTruck] = useState(false);
  // Who drives our own truck: a driver's id from the drivers list, "typed" for a driver typed on this challan before
  // the list existed (kept as it is until another is picked), or "" for nobody yet.
  const [driver, setDriver] = useState(() => {
    if (existing?.transportMode !== "OWN_TRUCK") return "";
    if (existing.driverId != null) return String(existing.driverId);
    return existing.driverName || existing.driverPhone ? "typed" : "";
  });
  const [addingDriver, setAddingDriver] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [text, setText] = useState({
    // Typed for a hired vehicle only; our own truck's driver is picked from the list.
    driverName: existing?.transportMode === "PORTER" ? (existing.driverName ?? "") : "",
    driverPhone: existing?.transportMode === "PORTER" ? (existing.driverPhone ?? "") : "",
    vehicleNumber: existing?.transportMode === "PORTER" ? (existing.vehicleNumber ?? "") : "",
    vehicleType: existing?.transportMode === "PORTER" ? (existing.vehicleType ?? "") : "",
    porterCompany: existing?.porterCompany ?? "",
    bookingReference: existing?.bookingReference ?? "",
    fare: existing?.fare != null ? String(existing.fare) : "",
    dropAddress: existing?.dropAddress ?? venue ?? "",
    dispatchOn: existing?.dispatchOn ?? "",
    dispatchTime: existing?.dispatchTime ?? "",
    notes: existing?.notes ?? "",
  });
  const set = (field: keyof typeof text) => (event: { target: { value: string } }) =>
    setText((current) => ({ ...current, [field]: event.target.value }));
  const [error, setError] = useState<string | null>(null);

  // What this vehicle already carries counts as available to it while it is changed.
  const mine = useMemo(() => {
    const quantities: Record<string, string> = {};
    for (const line of existing?.lines ?? []) {
      const key =
        line.productId != null
          ? rowKey({ warehouseId: line.warehouseId!, productId: line.productId, variantId: line.variantId, colourId: line.colourId })
          : `one:${line.orderLineId}`;
      quantities[key] = String(line.quantity + count(quantities[key]));
    }
    return quantities;
  }, [existing]);
  const [qty, setQty] = useState<Record<string, string>>(chosen ?? mine);
  const vehicleOnly = chosen !== undefined;
  const mineOf = (key: string) => count(mine[key]);

  const trucks = useQuery({ queryKey: masterDataKeys.trucks, queryFn: ({ signal }) => listTrucks(signal) });
  const usable = (trucks.data ?? []).filter((truck) => truckStatus(truck) === "available" || String(truck.id) === truckId);
  const busy = (id: string) =>
    board.challans.find((challan) => challan.status === "OPEN" && challan.id !== existing?.id && String(challan.truckId) === id);

  const drivers = useQuery({ queryKey: masterDataKeys.drivers, queryFn: ({ signal }) => listDrivers(signal) });
  // On another vehicle of this order that is still waiting to load: a warning, not a block.
  const driverBusy = (id: string) =>
    board.challans.find((challan) => challan.status === "OPEN" && challan.id !== existing?.id && String(challan.driverId) === id);
  // The driver this challan has now when the list no longer offers them (typed before the list, or deleted since):
  // shown first, so it can be kept. Saving keeps the challan's own copy.
  const keptDriver =
    existing?.transportMode === "OWN_TRUCK" &&
    (existing.driverName || existing.driverPhone) &&
    (existing.driverId == null || (drivers.isSuccess && !drivers.data.some((d) => d.id === String(existing.driverId))))
      ? {
          value: existing.driverId == null ? "typed" : String(existing.driverId),
          name: existing.driverName || "Driver",
          phone: existing.driverPhone,
          note: existing.driverId == null ? "Typed earlier" : "No longer in Drivers",
        }
      : null;
  const driverOptions = [
    ...(keptDriver ? [keptDriver] : []),
    ...(drivers.data ?? []).map((d) => ({ value: d.id, name: d.name, phone: d.phone as string | null, note: null as string | null })),
  ];

  // Warehouses, the one that opened this first.
  const warehouses = useMemo(() => {
    const groups = new Map<number, { name: string; rows: ChallanStockRow[] }>();
    for (const row of board.stock) {
      const group = groups.get(row.warehouseId) ?? { name: row.warehouseName, rows: [] };
      group.rows.push(row);
      groups.set(row.warehouseId, group);
    }
    // A line this vehicle still carries but the warehouse no longer lists stays visible, so it can be changed.
    for (const line of existing?.lines ?? []) {
      if (line.productId == null || line.warehouseId == null) continue;
      const group = groups.get(line.warehouseId) ?? { name: line.warehouseName ?? "Warehouse", rows: [] };
      if (!group.rows.some((row) => row.productId === line.productId && row.variantId === line.variantId && (row.colourId ?? null) === (line.colourId ?? null))) {
        group.rows.push({ warehouseId: line.warehouseId, warehouseName: group.name, productId: line.productId, variantId: line.variantId, colourId: line.colourId, name: line.itemName, available: 0, onChallans: 0, free: 0 });
      }
      groups.set(line.warehouseId, group);
    }
    return [...groups.entries()].sort(([a], [b]) => (a === focusWarehouseId ? -1 : b === focusWarehouseId ? 1 : 0));
  }, [board.stock, existing, focusWarehouseId]);
  const [openWarehouses, setOpenWarehouses] = useState<Set<number>>(
    () => new Set(focusWarehouseId != null ? [focusWarehouseId] : warehouses.slice(0, 1).map(([id]) => id)),
  );
  const toggleWarehouse = (id: number) =>
    setOpenWarehouses((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** How many of an order item can still go on this vehicle: what no other vehicle took, plus what this one has. */
  const leftFor = (row: ChallanStockRow) => {
    const item = board.items.find((candidate) => rowIsFor(row, candidate));
    if (!item) return 0;
    const alreadyHere = warehouses.flatMap(([, g]) => g.rows).filter((c) => rowIsFor(c, item)).reduce((sum, c) => sum + mineOf(rowKey(c)), 0);
    return item.left + alreadyHere;
  };
  const typedFor = (row: ChallanStockRow, from = qty) => {
    const item = board.items.find((candidate) => rowIsFor(row, candidate));
    return item ? warehouses.flatMap(([, g]) => g.rows).filter((c) => rowIsFor(c, item)).reduce((sum, c) => sum + count(from[rowKey(c)]), 0) : 0;
  };
  /** The most this warehouse can put on this vehicle of this item, given what is typed elsewhere. */
  const maxAt = (row: ChallanStockRow, from = qty) => {
    // Colour rows of one product share the warehouse's free units.
    const pool = warehouses.flatMap(([, g]) => g.rows).filter((c) => sameStock(c, row));
    const shelf = row.free + pool.reduce((sum, c) => sum + mineOf(rowKey(c)) - (rowKey(c) === rowKey(row) ? 0 : count(from[rowKey(c)])), 0);
    return Math.max(Math.min(shelf, leftFor(row) - (typedFor(row, from) - count(from[rowKey(row)]))), 0);
  };

  const loadAll = (rows: ChallanStockRow[]) =>
    setQty((current) => {
      const next = { ...current };
      for (const row of rows) {
        const room = maxAt(row, next);
        if (room > 0) next[rowKey(row)] = String(room);
      }
      return next;
    });
  const clearWarehouse = (rows: ChallanStockRow[]) =>
    setQty((current) => {
      const next = { ...current };
      for (const row of rows) delete next[rowKey(row)];
      return next;
    });

  const unplaced = board.items.filter((item) => item.left > 0 && !board.stock.some((row) => rowIsFor(row, item)));
  const piecesChosen = Object.values(qty).reduce((sum, value) => sum + count(value), 0);
  const chosenTruck = usable.find((truck) => String(truck.id) === truckId);

  const save = useMutation({
    mutationFn: (request: ChallanRequest) => (existing ? updateChallan(existing.id, request) : createChallan(board.orderId, request)),
    onSuccess: (challan) => {
      queryClient.invalidateQueries({ queryKey: challanKeys.board(board.orderId) });
      toast.success(existing ? "Vehicle updated" : "Vehicle added", {
        description: `Challan ${challan.challanNumber}. Next: print it and load the vehicle.`,
      });
      onSaved?.();
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not save. Please try again."),
  });

  /** The vehicle step is filled in; says what is missing otherwise. */
  function vehicleReady() {
    setError(null);
    if (mode === "OWN_TRUCK" && !truckId) setError("Choose one of your trucks, or add a new one.");
    else if (mode === "PORTER" && !text.driverPhone.trim()) setError("Enter the driver's phone number.");
    else return true;
    return false;
  }
  const next = () => vehicleReady() && setStep(2);

  function submit() {
    setError(null);
    const lines: ChallanRequest["lines"] = [];
    for (const [key, value] of Object.entries(qty)) {
      const n = count(value);
      if (n <= 0) continue;
      if (key.startsWith("one:")) {
        lines.push({ orderLineId: key.slice(4), quantity: n });
      } else {
        const [warehouseId, productId, variantId, colourId] = key.split(":");
        lines.push({ warehouseId: Number(warehouseId), productId: Number(productId), variantId: variantId ? Number(variantId) : null, colourId: colourId ? Number(colourId) : null, quantity: n });
      }
    }
    if (lines.length === 0) return setError("Choose at least one item to put on this vehicle.");
    save.mutate({
      transportMode: mode,
      truckId: mode === "OWN_TRUCK" ? Number(truckId) : null,
      vehicleNumber: mode === "PORTER" ? text.vehicleNumber : undefined,
      vehicleType: mode === "PORTER" ? text.vehicleType : undefined,
      // Our own truck: the server copies the picked driver's name and phone. A driver typed before the list is sent back as it is.
      driverId: mode === "OWN_TRUCK" && driver && driver !== "typed" ? Number(driver) : null,
      driverName: mode === "PORTER" ? text.driverName : driver === "typed" ? (existing?.driverName ?? "") : undefined,
      driverPhone: mode === "PORTER" ? text.driverPhone : driver === "typed" ? (existing?.driverPhone ?? "") : undefined,
      porterCompany: mode === "PORTER" ? text.porterCompany : undefined,
      bookingReference: mode === "PORTER" ? text.bookingReference : undefined,
      fare: mode === "PORTER" && text.fare.trim() ? Number(text.fare) : null,
      dropAddress: text.dropAddress,
      dispatchOn: text.dispatchOn || null,
      dispatchTime: text.dispatchTime,
      notes: text.notes,
      lines,
    });
  }

  const Shell = inline ? InlineShell : Dialog;
  const steps = [
    { n: 1, label: "Vehicle" },
    { n: 2, label: "Items" },
  ] as const;

  return (
    <>
      <Shell
        open
        onClose={onClose}
        title={existing ? `Change vehicle · ${existing.challanNumber}` : "Add a vehicle"}
        description={
          vehicleOnly
            ? `Which vehicle takes the ${piecesChosen} pieces you ticked?`
            : step === 1 ? "Step 1 of 2: which vehicle is taking the items?" : "Step 2 of 2: what goes on this vehicle?"
        }
        className="flex max-h-[calc(100dvh-2rem)] max-w-3xl flex-col"
        bodyClassName="min-h-0 flex-1 overflow-y-auto"
        footer={
          vehicleOnly ? (
            <>
              <Button variant="outline" onClick={onClose} disabled={save.isPending}>
                {inline ? (
                  <>
                    <ArrowLeft />
                    Back to products
                  </>
                ) : (
                  "Cancel"
                )}
              </Button>
              <Button onClick={() => vehicleReady() && submit()} disabled={save.isPending}>
                {save.isPending ? <Loader2 className="animate-spin" /> : <Check />}
                Save vehicle
              </Button>
            </>
          ) : step === 1 ? (
            <>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={next}>
                Next: choose items
                <ArrowRight />
              </Button>
            </>
          ) : (
            <>
              <span className="mr-auto self-center text-sm text-muted-foreground">
                {piecesChosen ? (
                  <>
                    <strong className="text-foreground">{piecesChosen}</strong> pieces on this vehicle
                  </>
                ) : (
                  "Nothing chosen yet"
                )}
              </span>
              <Button variant="outline" onClick={() => setStep(1)} disabled={save.isPending}>
                <ArrowLeft />
                Back
              </Button>
              <Button onClick={submit} disabled={save.isPending || piecesChosen === 0}>
                {save.isPending ? <Loader2 className="animate-spin" /> : <Check />}
                {existing ? "Save changes" : "Save vehicle"}
              </Button>
            </>
          )
        }
      >
        <div className="space-y-5">
          <ol className={cn("flex items-center gap-2", vehicleOnly && "hidden")} aria-label="Steps">
            {steps.map((s, i) => (
              <li key={s.n} className="flex items-center gap-2">
                {i ? <span className="h-px w-8 bg-border" aria-hidden="true" /> : null}
                <span
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full text-xs font-semibold",
                    step === s.n ? "bg-primary text-primary-foreground" : step > s.n ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground",
                  )}
                >
                  {step > s.n ? <Check className="size-3.5" /> : s.n}
                </span>
                <span className={cn("text-sm", step === s.n ? "font-semibold" : "text-muted-foreground")}>{s.label}</span>
              </li>
            ))}
          </ol>

          {error ? <Alert tone="error" title={error} /> : null}

          {step === 1 ? (
            <div className="space-y-5">
              {vehicleOnly ? (
                <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
                  <span className="text-muted-foreground">Carries: </span>
                  {Object.entries(qty)
                    .map(([key, n]) => {
                      const name = key.startsWith("one:")
                        ? board.oneTimeItems.find((item) => `one:${item.orderLineId}` === key)?.name
                        : board.stock.find((row) => rowKey(row) === key)?.name;
                      return `${name ?? "Item"} × ${n}`;
                    })
                    .join(", ")}
                </p>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Vehicle kind">
                {(
                  [
                    ["OWN_TRUCK", "Our own truck", "One of the trucks saved in Trucks", Truck],
                    ["PORTER", "Hired vehicle", "Porter app, a tempo or any outside vehicle", UserRound],
                  ] as const
                ).map(([value, title, hint, Icon]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={mode === value}
                    onClick={() => setMode(value)}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border-2 p-4 text-left transition-colors",
                      mode === value ? "border-primary bg-primary/5" : "border-border hover:border-primary/40",
                    )}
                  >
                    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", mode === value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                      <Icon className="size-5" />
                    </span>
                    <span>
                      <span className="block font-semibold">{title}</span>
                      <span className="block text-xs text-muted-foreground">{hint}</span>
                    </span>
                  </button>
                ))}
              </div>

              {mode === "OWN_TRUCK" ? (
                <div className="space-y-2">
                  <p className="text-sm font-semibold">Which truck?</p>
                  {trucks.isPending ? <p className="text-sm text-muted-foreground">Loading your trucks…</p> : null}
                  <div className="grid gap-2 sm:grid-cols-2">
                    {usable.map((truck) => {
                      const selected = String(truck.id) === truckId;
                      const other = busy(String(truck.id));
                      return (
                        <button
                          key={truck.id}
                          type="button"
                          onClick={() => setTruckId(String(truck.id))}
                          aria-pressed={selected}
                          className={cn(
                            "flex items-center gap-3 rounded-lg border p-3 text-left transition-colors",
                            selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-primary/40",
                          )}
                        >
                          <Truck className={cn("size-5 shrink-0", selected ? "text-primary" : "text-muted-foreground")} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-mono text-sm font-semibold">{truck.registration}</span>
                            <span className="block text-xs text-muted-foreground">
                              {vehicleTypeLabel(truck.vehicleType) ?? "Truck"}
                              {other ? ` · already on ${other.challanNumber}` : ""}
                            </span>
                          </span>
                          {selected ? <Check className="size-4 text-primary" /> : null}
                        </button>
                      );
                    })}
                    {canAddTruck ? (
                      <button
                        type="button"
                        onClick={() => setAddingTruck(true)}
                        className="flex items-center gap-3 rounded-lg border border-dashed border-border p-3 text-left text-sm font-medium text-primary transition-colors hover:border-primary"
                      >
                        <Plus className="size-5" />
                        Add a new truck
                      </button>
                    ) : null}
                  </div>
                  {trucks.isSuccess && usable.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No truck is free right now (trucks in repair are not shown).</p>
                  ) : null}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Vehicle number">
                    {(props) => <Input {...props} value={text.vehicleNumber} onChange={set("vehicleNumber")} placeholder="GJ06 AB 1234" />}
                  </Field>
                  <Field label="Company or owner">
                    {(props) => <Input {...props} value={text.porterCompany} onChange={set("porterCompany")} placeholder="Porter, local tempo…" />}
                  </Field>
                </div>
              )}

              {mode === "OWN_TRUCK" ? (
                <div className="space-y-2">
                  <p className="text-sm font-semibold">
                    Who is driving? <span className="font-normal text-muted-foreground">(can be added later)</span>
                  </p>
                  {drivers.isPending ? <p className="text-sm text-muted-foreground">Loading your drivers…</p> : null}
                  <div className="grid gap-2 sm:grid-cols-2">
                    {driverOptions.map((option) => {
                      const selected = option.value === driver;
                      const other = option.value === "typed" ? undefined : driverBusy(option.value);
                      return (
                        <button
                          key={option.value}
                          type="button"
                          // A second tap clears it: a vehicle can be saved before its driver is known.
                          onClick={() => setDriver(selected ? "" : option.value)}
                          aria-pressed={selected}
                          className={cn(
                            "flex items-center gap-3 rounded-lg border p-3 text-left transition-colors",
                            selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-primary/40",
                          )}
                        >
                          <UserRound className={cn("size-5 shrink-0", selected ? "text-primary" : "text-muted-foreground")} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{option.name}</span>
                            <span className="block text-xs text-muted-foreground">
                              {[option.phone ? formatPhone(option.phone) : null, option.note].filter(Boolean).join(" · ")}
                            </span>
                            {other ? (
                              <span className="block text-xs font-medium text-[var(--warning)]">Already on {other.challanNumber}</span>
                            ) : null}
                          </span>
                          {selected ? <Check className="size-4 text-primary" /> : null}
                        </button>
                      );
                    })}
                    {canAddTruck ? (
                      <button
                        type="button"
                        onClick={() => setAddingDriver(true)}
                        className="flex items-center gap-3 rounded-lg border border-dashed border-border p-3 text-left text-sm font-medium text-primary transition-colors hover:border-primary"
                      >
                        <Plus className="size-5" />
                        Add a new driver
                      </button>
                    ) : null}
                  </div>
                  {drivers.isSuccess && driverOptions.length === 0 && !canAddTruck ? (
                    <p className="text-sm text-muted-foreground">No drivers saved yet. Someone who looks after Trucks can add them.</p>
                  ) : null}
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                {mode === "PORTER" ? (
                  <>
                    <Field label="Driver name">
                      {(props) => <Input {...props} value={text.driverName} onChange={set("driverName")} placeholder="Ramesh" />}
                    </Field>
                    <Field label="Driver phone" required>
                      {(props) => <Input {...props} value={text.driverPhone} onChange={set("driverPhone")} inputMode="tel" placeholder="+91 98250 00000" />}
                    </Field>
                  </>
                ) : null}
                <Field label="Leaving on">
                  {(props) => <Input {...props} type="date" value={text.dispatchOn} onChange={set("dispatchOn")} />}
                </Field>
                <Field label="At what time">
                  {(props) => <Input {...props} type="time" value={text.dispatchTime} onChange={set("dispatchTime")} />}
                </Field>
              </div>

              <div className="rounded-lg border border-border">
                <button
                  type="button"
                  onClick={() => setMoreOpen((value) => !value)}
                  aria-expanded={moreOpen}
                  className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-medium"
                >
                  <span>
                    More details <span className="font-normal text-muted-foreground">(optional: delivery address{mode === "PORTER" ? ", booking, fare" : ""}, notes)</span>
                  </span>
                  <ChevronDown className={cn("size-4 transition-transform", moreOpen && "rotate-180")} />
                </button>
                {moreOpen ? (
                  <div className="space-y-3 border-t border-border p-3">
                    <Field label="Deliver to" hint="Filled with the event venue. Change it only if this vehicle goes somewhere else.">
                      {(props) => <Input {...props} value={text.dropAddress} onChange={set("dropAddress")} />}
                    </Field>
                    {mode === "PORTER" ? (
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Field label="Vehicle type">
                          {(props) => (
                            <Select {...props} value={text.vehicleType} onChange={set("vehicleType")}>
                              <option value="">Not given</option>
                              {VEHICLE_TYPES.map((type) => (
                                <option key={type.code} value={type.code}>
                                  {type.label}
                                </option>
                              ))}
                            </Select>
                          )}
                        </Field>
                        <Field label="Booking number">
                          {(props) => <Input {...props} value={text.bookingReference} onChange={set("bookingReference")} />}
                        </Field>
                        <Field label="Fare (₹)">
                          {(props) => <Input {...props} value={text.fare} onChange={set("fare")} inputMode="decimal" className="tabular" />}
                        </Field>
                      </div>
                    ) : null}
                    <Field label="Notes for the driver">
                      {(props) => <Textarea {...props} value={text.notes} onChange={set("notes")} rows={2} />}
                    </Field>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
                <strong>{mode === "OWN_TRUCK" ? (chosenTruck?.registration ?? "Truck") : text.vehicleNumber || "Hired vehicle"}</strong>
                <span className="text-muted-foreground"> · choose the items from each warehouse this vehicle stops at. Use + and −, or “Load everything”.</span>
              </p>

              {warehouses.length === 0 && board.oneTimeItems.every((item) => item.left === 0) ? (
                <Alert tone="info" title="Nothing is left to load. Every item of this order is already on a vehicle." />
              ) : null}

              {warehouses.map(([warehouseId, group]) => {
                const open = openWarehouses.has(warehouseId);
                const chosenHere = group.rows.reduce((sum, row) => sum + count(qty[rowKey(row)]), 0);
                const roomHere = group.rows.reduce((sum, row) => sum + maxAt(row), 0);
                return (
                  <section key={warehouseId} className={cn("overflow-hidden rounded-xl border", chosenHere ? "border-primary/60" : "border-border")}>
                    <button
                      type="button"
                      onClick={() => toggleWarehouse(warehouseId)}
                      aria-expanded={open}
                      className="flex w-full items-center gap-3 bg-muted/30 px-3 py-2.5 text-left"
                    >
                      <Warehouse className="size-5 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">Pick up from {group.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {chosenHere ? `${chosenHere} pieces chosen` : "Nothing chosen from here"}
                        </span>
                      </span>
                      <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
                    </button>
                    {open ? (
                      <div className="space-y-2 p-3">
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" size="sm" onClick={() => loadAll(group.rows)} disabled={roomHere === 0}>
                            <PackagePlus />
                            Load everything from here
                          </Button>
                          {chosenHere ? (
                            <Button type="button" size="sm" variant="ghost" onClick={() => clearWarehouse(group.rows)}>
                              Clear
                            </Button>
                          ) : null}
                        </div>
                        <ul className="divide-y divide-border">
                          {group.rows.map((row) => {
                            const key = rowKey(row);
                            const max = maxAt(row);
                            const value = qty[key] ?? "";
                            // Already all on other vehicles: nothing to choose, so not listed.
                            if (max <= 0 && count(value) === 0) return null;
                            return (
                              <li key={key} className="flex flex-wrap items-center gap-3 py-2">
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-medium">{row.name}</span>
                                  <span className="block text-xs text-muted-foreground">Up to {Math.max(max, count(value))} can go</span>
                                </span>
                                <QuantityStepper
                                  value={value}
                                  max={Math.max(max, 0)}
                                  label={row.name}
                                  onChange={(v) => setQty((current) => ({ ...current, [key]: v }))}
                                />
                              </li>
                            );
                          })}
                        </ul>
                        {group.rows.some((row) => maxAt(row) <= 0 && count(qty[rowKey(row)]) === 0) ? (
                          <p className="text-xs text-muted-foreground">
                            {group.rows.filter((row) => maxAt(row) <= 0 && count(qty[rowKey(row)]) === 0).length} other items from here are
                            already on other vehicles.
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </section>
                );
              })}

              {board.oneTimeItems.some((item) => item.left > 0 || mineOf(`one:${item.orderLineId}`) > 0) ? (
                <section className="space-y-2 rounded-xl border border-border p-3">
                  <p className="text-sm font-semibold">Other items</p>
                  <p className="text-xs text-muted-foreground">Typed on the quotation, not kept in a warehouse. They are printed on this challan.</p>
                  <ul className="divide-y divide-border">
                    {board.oneTimeItems.map((item) => {
                      const key = `one:${item.orderLineId}`;
                      const max = item.left + mineOf(key);
                      return max > 0 ? (
                        <li key={key} className="flex flex-wrap items-center gap-3 py-2">
                          <span className="min-w-0 flex-1 text-sm font-medium">{item.name}</span>
                          <QuantityStepper value={qty[key] ?? ""} max={max} label={item.name} onChange={(v) => setQty((current) => ({ ...current, [key]: v }))} />
                        </li>
                      ) : null;
                    })}
                  </ul>
                </section>
              ) : null}

              {unplaced.length ? (
                <Alert tone="warning" title="Some items are not in any warehouse, so they can't go on a vehicle yet">
                  {unplaced.map((item) => item.name).join(", ")}. Add their stock in Warehouses first.
                </Alert>
              ) : null}
            </div>
          )}
        </div>
      </Shell>

      {/* Outside the vehicle form: a form inside a form would save the vehicle when the truck is saved. */}
      {addingTruck ? (
        <TruckDialog
          onClose={() => setAddingTruck(false)}
          onCreated={(truck) => {
            setTruckId(String(truck.id));
            queryClient.invalidateQueries({ queryKey: masterDataKeys.trucks });
          }}
        />
      ) : null}
      {addingDriver ? (
        <DriverDialog onClose={() => setAddingDriver(false)} onCreated={(created) => setDriver(created.id)} />
      ) : null}
    </>
  );
}

/** The form as a card in the page: the same title, body and buttons as the pop-up. */
function InlineShell({ title, description, footer, children }: React.ComponentProps<typeof Dialog>) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <header className="border-b border-border px-4 py-3 sm:px-5">
        <h3 className="font-semibold">{title}</h3>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </header>
      <div className="p-4 sm:p-5">{children}</div>
      {footer ? <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/30 px-4 py-3 sm:px-5">{footer}</footer> : null}
    </section>
  );
}
