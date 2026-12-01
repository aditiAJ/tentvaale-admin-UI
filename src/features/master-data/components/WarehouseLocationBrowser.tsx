"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, Columns3, LayoutGrid, Layers, MapPin, Rows3, Search, type LucideIcon } from "lucide-react";
import { listLocations, masterDataKeys } from "@/features/master-data/api";
import { LOCATION_TYPE_LABEL, type LocationType, type StorageLocationView } from "@/features/master-data/types";
import { cn } from "@/lib/utils";
import { formatCount } from "@/components/ui/stat";
import { Input } from "@/components/ui/input";

const TYPE_ICON: Record<LocationType, LucideIcon> = {
  ZONE: LayoutGrid,
  BAY: Columns3,
  RACK: Rows3,
  LEVEL: Layers,
};

/**
 * Picks a place in a warehouse by looking at it: the zones as boxes; pressing one chooses it and opens what is inside
 * it as the next row of boxes, down to the level. Any step can be the choice, so a rack is as good an answer as a
 * level on it. Only the opened places are fetched. Typing a code or name shows every match, whatever its level.
 */
export function WarehouseLocationBrowser({
  warehouseId,
  value,
  onChange,
  excludeId,
}: {
  warehouseId: string;
  value: StorageLocationView | null;
  onChange: (location: StorageLocationView | null) => void;
  /** A place that cannot be the answer (where the stock is now). What is inside it still can. */
  excludeId?: string;
}) {
  // The opened boxes, from the zone down.
  const [path, setPath] = useState<StorageLocationView[]>([]);
  const [text, setText] = useState("");
  const term = text.trim();
  const found = useQuery({
    queryKey: [...masterDataKeys.warehouseLayout(warehouseId), "picker", term],
    queryFn: ({ signal }) => listLocations(warehouseId, { flat: true, q: term, size: 30 }, signal),
    enabled: Boolean(term),
  });

  const choosable = (location: StorageLocationView) => location.active && location.id !== excludeId;

  const open = (depth: number, location: StorageLocationView) => {
    setPath((current) => [...current.slice(0, depth), location]);
    onChange(choosable(location) ? location : null);
  };

  // The names down to the choice, when it was reached box by box.
  const walked = value && path.at(-1)?.id === value.id ? path : value ? [value] : [];

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={text}
          onChange={(event) => setText(event.target.value)}
          // Enter here must not send the form.
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          placeholder="Know the code? Search by code or name"
          aria-label="Search a location by code or name"
          className="pl-8"
        />
      </div>

      {term ? (
        <BoxRow
          title="Matches"
          pending={found.isPending}
          failed={found.isError}
          locations={found.data ?? []}
          emptyText="No location found"
          showCode
          selectedId={value?.id}
          disabled={(location) => !choosable(location)}
          onPress={(location) => onChange(location)}
        />
      ) : (
        <>
          <ChildRow
            warehouseId={warehouseId}
            parent={null}
            openId={path[0]?.id}
            selectedId={value?.id}
            excludeId={excludeId}
            onPress={(location) => open(0, location)}
          />
          {path.map((parent, index) =>
            parent.childCount > 0 ? (
              <ChildRow
                key={parent.id}
                warehouseId={warehouseId}
                parent={parent}
                openId={path[index + 1]?.id}
                selectedId={value?.id}
                excludeId={excludeId}
                onPress={(location) => open(index + 1, location)}
              />
            ) : null,
          )}
        </>
      )}

      <p
        role="status"
        className={cn(
          "flex flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-lg px-3 py-2 text-sm",
          value ? "bg-primary/10" : "bg-muted/50 text-muted-foreground",
        )}
      >
        <MapPin className={cn("size-4 shrink-0", value && "text-primary")} aria-hidden="true" />
        {value ? (
          <>
            {walked.map((step, index) => (
              <span key={step.id} className="flex items-center gap-1.5">
                {index ? <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" /> : null}
                <span className={cn(index === walked.length - 1 && "font-semibold")}>{step.name}</span>
              </span>
            ))}
            <span className="ml-1 font-mono text-xs text-muted-foreground">{value.fullCode}</span>
          </>
        ) : path.at(-1)?.id === excludeId && excludeId ? (
          "The stock is here now. Choose another place."
        ) : (
          "No place chosen yet"
        )}
      </p>
    </div>
  );
}

/** What is directly inside one place (the zones, when there is no parent). */
function ChildRow({
  warehouseId,
  parent,
  openId,
  selectedId,
  excludeId,
  onPress,
}: {
  warehouseId: string;
  parent: StorageLocationView | null;
  openId?: string;
  selectedId?: string;
  excludeId?: string;
  onPress: (location: StorageLocationView) => void;
}) {
  const children = useQuery({
    queryKey: [...masterDataKeys.warehouseLayout(warehouseId), "children", parent?.id ?? "root"],
    queryFn: ({ signal }) => listLocations(warehouseId, parent ? { parentId: parent.id } : {}, signal),
  });
  return (
    <BoxRow
      title={parent ? `Inside ${parent.name}` : "Zones"}
      pending={children.isPending}
      failed={children.isError}
      // The server lists codes as text (L1, L10, L2); numbers read in number order here.
      locations={[...(children.data ?? [])].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))}
      emptyText={parent ? "Nothing inside" : "This warehouse has no zones yet. Add them in the Layout tab."}
      openId={openId}
      selectedId={selectedId}
      // A box that cannot be chosen can still be pressed when there is something inside it.
      disabled={(location) => (!location.active || location.id === excludeId) && location.childCount === 0}
      onPress={onPress}
    />
  );
}

function BoxRow({
  title,
  pending,
  failed,
  locations,
  emptyText,
  showCode = false,
  openId,
  selectedId,
  disabled,
  onPress,
}: {
  title: string;
  pending: boolean;
  failed: boolean;
  locations: StorageLocationView[];
  emptyText: string;
  /** For search matches, where the full code says where the place is, in place of what is inside. */
  showCode?: boolean;
  openId?: string;
  selectedId?: string;
  disabled: (location: StorageLocationView) => boolean;
  onPress: (location: StorageLocationView) => void;
}) {
  return (
    <div role="group" aria-label={title}>
      <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
      {pending ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : failed ? (
        <p className="text-sm text-destructive">Could not load the places. Close this and try again.</p>
      ) : !locations.length ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-1.5">
          {locations.map((location) => {
            const Icon = TYPE_ICON[location.type];
            const selected = location.id === selectedId;
            const opened = location.id === openId;
            const details = [
              location.childCount ? `${location.childCount} inside` : null,
              location.unitsInside ? `${formatCount(location.unitsInside)} units` : "empty",
            ].filter(Boolean);
            return (
              <li key={location.id}>
                <button
                  type="button"
                  onClick={() => onPress(location)}
                  disabled={disabled(location)}
                  aria-pressed={selected}
                  title={`${location.name} · ${LOCATION_TYPE_LABEL[location.type]} ${location.fullCode}`}
                  className={cn(
                    "flex h-full w-full items-center gap-1.5 rounded-lg border p-1.5 text-left transition-all duration-200",
                    "disabled:cursor-not-allowed disabled:opacity-45",
                    selected
                      ? "border-primary bg-primary/10 ring-1 ring-primary"
                      : opened
                        ? "border-primary/60 bg-muted/60"
                        : "border-border hover:border-primary/60 hover:bg-muted/50",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-md [&_svg]:size-3.5",
                      selected ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
                    )}
                  >
                    {selected ? <Check aria-hidden="true" /> : <Icon aria-hidden="true" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs leading-4 font-medium">{location.name}</span>
                    <span className="block truncate text-[10px] leading-3.5 text-muted-foreground">
                      {showCode ? location.fullCode : location.active ? details.join(" · ") : "Inactive"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
