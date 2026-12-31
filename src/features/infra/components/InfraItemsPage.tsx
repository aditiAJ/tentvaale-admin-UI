"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Construction, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/features/auth";
import { deleteInfraItem, infraKeys, listInfraItems } from "@/features/infra/api";
import { ITEM_TYPES, ITEM_TYPE_LABELS, type InfraItemType } from "@/features/infra/items";
import type { InfraItem } from "@/features/infra/types";
import { InfraItemDialog } from "@/features/infra/components/InfraItemDialog";
import { RowActions } from "@/features/master-data/components/RowActions";
import { PageHeader } from "@/components/page-header";
import { FilterChip, FilterRow } from "@/components/ui/filter-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Filter = "ALL" | InfraItemType;

/**
 * The infra item master: which products the calculators use and their sizes, with what each active warehouse owns.
 * Viewing needs Infra View; adding, changing and deleting need Infra "Set up and calculate".
 */
export function InfraItemsPage() {
  const canEdit = useCan("INFRA_MANAGE");
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<InfraItem | null>(null);
  const [removing, setRemoving] = useState<InfraItem | null>(null);

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: infraKeys.items,
    queryFn: ({ signal }) => listInfraItems(signal),
  });
  const items = useMemo(() => data ?? [], [data]);
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter(
      (item) =>
        (filter === "ALL" || item.itemType === filter) &&
        (!term ||
          `${item.sizeLabel} ${item.productName ?? ""} ${item.sku ?? ""} ${item.variantName ?? ""}`.toLowerCase().includes(term)),
    );
  }, [items, filter, search]);
  const counts = useMemo(() => {
    const c: Partial<Record<InfraItemType, number>> = {};
    for (const item of items) c[item.itemType] = (c[item.itemType] ?? 0) + 1;
    return c;
  }, [items]);

  const addButton = canEdit ? (
    <Button onClick={() => setCreating(true)}>
      <Plus />
      New infra item
    </Button>
  ) : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Infra items"
        description="The products the calculators count. Their stock stays where it is."
        actions={addButton}
      />

      {items.length ? (
        <div className="flex flex-wrap items-center gap-2">
          <FilterRow aria-label="Show items of type">
            {(["ALL", ...ITEM_TYPES] as Filter[]).map((f) => {
              const count = f === "ALL" ? items.length : (counts[f] ?? 0);
              if (f !== "ALL" && !count) return null;
              return (
                <FilterChip key={f} active={filter === f} count={count} onClick={() => setFilter(f)}>
                  {f === "ALL" ? "All" : ITEM_TYPE_LABELS[f]}
                </FilterChip>
              );
            })}
          </FilterRow>
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search infra items"
              className="pl-8"
              placeholder="Search size, product or SKU"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      ) : null}

      <Card>
        <TableWrapper>
          <Table className="stacked">
            <THead>
              <tr>
                <TH>Item</TH>
                <TH>Product</TH>
                <TH className="text-right">Stock</TH>
                {canEdit ? (
                  <TH className="text-right">
                    <span className="sr-only">Actions</span>
                  </TH>
                ) : null}
              </tr>
            </THead>
            <TBody>
              {isPending ? <TableSkeleton columns={canEdit ? 4 : 3} /> : null}
              {rows.map((item) => (
                <TR key={item.id}>
                  <TD data-wide>
                    <div className="font-medium">{item.sizeLabel}</div>
                    <div className="text-xs text-muted-foreground">{ITEM_TYPE_LABELS[item.itemType]}</div>
                  </TD>
                  <TD data-label="Product" className="whitespace-normal">
                    {item.productFound ? (
                      <>
                        <div>
                          {item.productName}
                          {item.variantName ? <span className="text-muted-foreground"> · {item.variantName}</span> : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                          <span>{item.sku}</span>
                          {!item.productActive ? <Badge variant="warning">Product inactive</Badge> : null}
                        </div>
                      </>
                    ) : (
                      <Badge variant="destructive">Product no longer exists</Badge>
                    )}
                  </TD>
                  <TD data-label="Stock" className="text-right align-top">
                    <div className={cn("font-medium tabular-nums", item.stock === 0 && "text-muted-foreground")}>
                      {item.stock}
                      {item.itemType === "FABRIC" ? (item.rateType === "SQFT" ? " sq ft" : " ft") : null}
                      {item.stockFeet != null ? <span className="text-xs font-normal text-muted-foreground"> ({item.stockFeet} ft)</span> : null}
                    </div>
                    {item.warehouses.length ? (
                      <div className="text-xs text-muted-foreground">
                        {item.warehouses.map((w) => `${w.warehouseName} ${w.quantity}`).join(" · ")}
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground">None in active warehouses</div>
                    )}
                  </TD>
                  {canEdit ? (
                    <TD data-wide>
                      <div className="flex justify-end">
                        <RowActions
                          label={item.sizeLabel}
                          onEdit={item.productFound ? () => setEditing(item) : undefined}
                          onRemove={() => setRemoving(item)}
                        />
                      </div>
                    </TD>
                  ) : null}
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrapper>

        {isError ? (
          <EmptyState
            title="Could not load the infra items"
            description={error instanceof Error ? error.message : undefined}
            action={
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            }
          />
        ) : null}
        {!isPending && !isError && items.length === 0 ? (
          <EmptyState
            icon={<Construction />}
            title="No infra items yet"
            description="Add the products the calculators should count, such as a 12 ft pillar or a 4×8 platform, with their sizes."
            action={addButton}
          />
        ) : null}
        {items.length > 0 && rows.length === 0 ? (
          <EmptyState title="Nothing matches" description="Try another type or search." />
        ) : null}
      </Card>

      {creating ? <InfraItemDialog onClose={() => setCreating(false)} /> : null}
      {editing ? <InfraItemDialog existing={editing} onClose={() => setEditing(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          title="Remove this infra item?"
          description={`${removing.sizeLabel} will no longer be counted by the calculators. The product and its stock stay as they are.`}
          confirmLabel="Remove item"
          fallbackError="Could not remove the item."
          action={() => deleteInfraItem(removing.id)}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: infraKeys.items });
            toast.success("Infra item removed");
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}
