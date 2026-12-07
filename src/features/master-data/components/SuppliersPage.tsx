"use client";

import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
} from "lucide-react";
import { listProducts, listSupplierLinks, listSuppliers, masterDataKeys } from "@/features/master-data/api";
import type { SupplierView } from "@/features/master-data/types";
import { SupplierDialog } from "@/features/master-data/components/SupplierDialog";
import { SupplierDetail } from "@/features/master-data/components/SupplierDetail";
import { SkuThumb } from "@/features/master-data/components/SkuThumb";
import { skuImage } from "@/features/master-data/variants";
import { telUrl, whatsappUrl } from "@/features/master-data/supplierUtils";
import { useCan } from "@/features/auth";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Pagination, paginate } from "@/components/ui/pagination";
import { nextSort, SortHeader } from "@/components/ui/sort-header";
import { TableSkeleton } from "@/components/ui/skeleton";
import { formatCount } from "@/components/ui/stat";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** The path that opens one supplier. The id lives in the address, so Back returns to the same list. */
export const supplierHref = (id: string) => `/master-data/suppliers?supplier=${encodeURIComponent(id)}`;

/**
 * Rental suppliers and what each can provide. Internal only: customers never see a supplier. With a `selectedId`
 * (from `?supplier=`) the page shows that supplier's workspace instead of the list.
 */
export function SuppliersPage({ selectedId }: { selectedId?: string }) {
  return selectedId ? <SupplierDetail supplierId={selectedId} /> : <SupplierList />;
}

type Status = "all" | "active" | "inactive";
type SortKey = "name" | "location" | "leadTime" | "products";
/** "products" is sorted by what is tagged, which the list row does not carry. */

const STATUSES: { id: Status; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "inactive", label: "Inactive" },
];

/** Name, contact, email, place and GSTIN match as typed; a phone matches on its digits, however it was spaced. */
function matches(supplier: SupplierView, term: string): boolean {
  const text = [
    supplier.name,
    supplier.contactPerson,
    supplier.email,
    supplier.city,
    supplier.state,
    supplier.gstin,
  ]
    .join(" ")
    .toLowerCase();
  if (text.includes(term)) return true;
  const digits = term.replace(/\D/g, "");
  return digits.length >= 3 && (supplier.phone ?? "").replace(/\D/g, "").includes(digits);
}

const COMPARE: Record<Exclude<SortKey, "products">, (a: SupplierView, b: SupplierView) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  location: (a, b) =>
    `${a.state ?? "~"} ${a.city ?? ""}`.localeCompare(`${b.state ?? "~"} ${b.city ?? ""}`),
  // A supplier with no lead time known sorts after the ones that have one.
  leadTime: (a, b) => (a.leadTimeDays ?? Infinity) - (b.leadTimeDays ?? Infinity),
};

const dash = <span className="text-muted-foreground">—</span>;

/** How many products a row shows before "+n more". */
const SHOWN = 2;

/** One tagged product of a supplier, its variants added up. */
interface Tagged {
  productId: string;
  /** The first tagged SKU, for the picture. */
  variantId: string | null;
  skus: number;
  quantity: number;
}

function SupplierList() {
  const canAdd = useCan("SUPPLIER_ADD");
  const canEdit = useCan("SUPPLIER_EDIT");
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<SupplierView | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({ key: "name", descending: false });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: masterDataKeys.suppliers,
    queryFn: ({ signal }) => listSuppliers(signal),
  });

  const links = useQuery({ queryKey: masterDataKeys.supplierLinks, queryFn: ({ signal }) => listSupplierLinks(signal) });
  const products = useQuery({ queryKey: masterDataKeys.products, queryFn: ({ signal }) => listProducts(signal) });
  const productById = useMemo(() => new Map((products.data ?? []).map((p) => [p.id, p])), [products.data]);
  const tagged = useMemo(() => {
    const bySupplier = new Map<string, Map<string, Tagged>>();
    for (const { supplierId, productId, variantId, quantity } of links.data ?? []) {
      const mine = bySupplier.get(supplierId) ?? new Map<string, Tagged>();
      const seen = mine.get(productId) ?? { productId, variantId, skus: 0, quantity: 0 };
      mine.set(productId, { ...seen, skus: seen.skus + 1, quantity: seen.quantity + quantity });
      bySupplier.set(supplierId, mine);
    }
    return bySupplier;
  }, [links.data]);

  const deferredSearch = useDeferredValue(search);
  const all = useMemo(() => data ?? [], [data]);

  const counts: Record<Status, number> = {
    all: all.length,
    active: all.filter((s) => s.active).length,
    inactive: all.filter((s) => !s.active).length,
  };

  const visible = useMemo(() => {
    const term = deferredSearch.trim().toLowerCase();
    const compare =
      sort.key === "products"
        ? (a: SupplierView, b: SupplierView) => (tagged.get(a.id)?.size ?? 0) - (tagged.get(b.id)?.size ?? 0)
        : COMPARE[sort.key];
    return all
      .filter((s) => (status === "all" || (status === "active") === s.active) && (!term || matches(s, term)))
      .sort((a, b) => (sort.descending ? -compare(a, b) : compare(a, b)) || a.name.localeCompare(b.name));
  }, [all, deferredSearch, status, sort, tagged]);

  const rows = paginate(visible, page, pageSize);
  const filtering = search.trim() !== "" || status !== "all";

  const onSort = (key: SortKey) => {
    setSort((current) => nextSort(current, key));
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Suppliers"
        description="Outside rental partners you can draw stock from when your own runs out."
        actions={
          canAdd ? (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              New supplier
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={status === s.id}
              onClick={() => {
                setStatus(s.id);
                setPage(1);
              }}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                status === s.id
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted",
              )}
            >
              {s.label}
              {data ? <span className="tabular ml-1.5 text-muted-foreground">{counts[s.id]}</span> : null}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search name, contact, phone, city or GSTIN"
            className="pl-8"
            aria-label="Search suppliers"
          />
        </div>
      </div>

      <Card>
        <TableWrapper>
          <Table>
            <THead>
              <tr>
                <SortHeader label="Supplier" column="name" sort={sort} onSort={onSort} />
                <TH>Contact</TH>
                <SortHeader label="Location" column="location" sort={sort} onSort={onSort} />
                <SortHeader label="Lead time" column="leadTime" sort={sort} onSort={onSort} />
                <SortHeader label="Products" column="products" sort={sort} onSort={onSort} />
                <TH className="text-right">
                  <span className="sr-only">Actions</span>
                </TH>
              </tr>
            </THead>
            <TBody>
              {isPending ? <TableSkeleton columns={6} /> : null}

              {!isPending
                ? rows.map((supplier) => {
                    const call = telUrl(supplier.phone);
                    const chat = whatsappUrl(supplier.phone);
                    const mine = [...(tagged.get(supplier.id)?.values() ?? [])];
                    return (
                      // The whole row opens the supplier; its links and buttons keep their own action, and the name link
                      // is the way in from the keyboard.
                      <TR
                        key={supplier.id}
                        className={cn("cursor-pointer", !supplier.active && "text-muted-foreground")}
                        onClick={(event) => {
                          if ((event.target as HTMLElement).closest("a, button") || window.getSelection()?.toString()) return;
                          router.push(supplierHref(supplier.id));
                        }}
                      >
                        <TD>
                          <Link
                            href={supplierHref(supplier.id)}
                            className="font-medium text-foreground underline-offset-4 hover:underline focus-visible:underline"
                          >
                            {supplier.name}
                          </Link>
                          {!supplier.active ? <Badge className="ml-2">Inactive</Badge> : null}
                          {supplier.contactPerson ? (
                            <span className="block text-xs text-muted-foreground">{supplier.contactPerson}</span>
                          ) : null}
                        </TD>
                        <TD className="text-xs">
                          {supplier.phone || supplier.email ? (
                            <div className="space-y-0.5">
                              {supplier.phone ? (
                                <div className="flex items-center gap-1.5">
                                  {call ? (
                                    <a
                                      href={call}
                                      className="tabular inline-flex items-center gap-1 hover:underline"
                                      title="Call"
                                    >
                                      <Phone className="size-3" aria-hidden="true" />
                                      {supplier.phone}
                                    </a>
                                  ) : (
                                    <span className="tabular">{supplier.phone}</span>
                                  )}
                                  {chat ? (
                                    <a
                                      href={chat}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={`WhatsApp ${supplier.name}`}
                                      title="Open WhatsApp"
                                      className="text-[var(--success)] hover:opacity-80"
                                    >
                                      <MessageCircle className="size-3.5" />
                                    </a>
                                  ) : null}
                                </div>
                              ) : null}
                              {supplier.email ? (
                                <a
                                  href={`mailto:${supplier.email}`}
                                  className="inline-flex items-center gap-1 hover:underline"
                                  title="Send an email"
                                >
                                  <Mail className="size-3" aria-hidden="true" />
                                  {supplier.email}
                                </a>
                              ) : null}
                            </div>
                          ) : (
                            dash
                          )}
                        </TD>
                        <TD className="text-xs">
                          {supplier.city || supplier.state
                            ? [supplier.city, supplier.state].filter(Boolean).join(", ")
                            : dash}
                        </TD>
                        <TD className="tabular whitespace-nowrap">
                          {supplier.leadTimeDays == null
                            ? dash
                            : supplier.leadTimeDays === 0
                              ? "Same day"
                              : `${supplier.leadTimeDays} ${supplier.leadTimeDays === 1 ? "day" : "days"}`}
                        </TD>
                        <TD>
                          <div className="flex items-center gap-2">
                            {mine.slice(0, SHOWN).map((entry) => {
                              const product = productById.get(entry.productId);
                              return (
                                <Link
                                  key={entry.productId}
                                  href={supplierHref(supplier.id)}
                                  title={product?.name}
                                  className="flex w-52 shrink-0 items-center gap-2 rounded-lg border border-border bg-background p-1.5 transition-colors hover:border-primary"
                                >
                                  <SkuThumb src={skuImage(product, entry.variantId)} className="size-11" />
                                  <span className="min-w-0">
                                    <span className="block truncate text-xs font-medium text-foreground">
                                      {product?.name ?? "Inactive product"}
                                    </span>
                                    <span className="block truncate font-mono text-[0.65rem] text-muted-foreground">
                                      {entry.skus > 1
                                        ? `${entry.skus} variants`
                                        : (product?.variants.find((v) => v.id === entry.variantId)?.sku ?? product?.sku)}
                                    </span>
                                    <span
                                      className={cn(
                                        "tabular block text-[0.7rem]",
                                        entry.quantity ? "text-[var(--success)]" : "text-muted-foreground",
                                      )}
                                    >
                                      {entry.quantity ? `${formatCount(entry.quantity)} available` : "Quantity not set"}
                                    </span>
                                  </span>
                                </Link>
                              );
                            })}
                            {mine.length > SHOWN ? (
                              <Link
                                href={supplierHref(supplier.id)}
                                className="text-xs font-medium whitespace-nowrap text-muted-foreground hover:text-foreground"
                              >
                                +{mine.length - SHOWN} more
                              </Link>
                            ) : null}
                            {mine.length ? null : dash}
                          </div>
                        </TD>
                        <TD>
                          <div className="flex justify-end gap-1">
                            {canEdit ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setEditing(supplier)}
                                aria-label={`Edit ${supplier.name}`}
                                title="Edit"
                              >
                                <Pencil />
                              </Button>
                            ) : null}
                          </div>
                        </TD>
                      </TR>
                    );
                  })
                : null}
            </TBody>
          </Table>
        </TableWrapper>

        {isError ? (
          <EmptyState
            title="Could not load suppliers"
            description={error instanceof Error ? error.message : undefined}
            action={
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            }
          />
        ) : null}

        {!isPending && !isError && !all.length ? (
          <EmptyState
            icon={<Building2 />}
            title="No suppliers yet"
            description="Add the outside partners you rent from, then record what each can provide."
            action={
              canAdd ? (
                <Button onClick={() => setCreating(true)}>
                  <Plus />
                  New supplier
                </Button>
              ) : null
            }
          />
        ) : null}

        {!isPending && !isError && all.length > 0 && visible.length === 0 ? (
          <EmptyState
            title="No supplier matches"
            description="Try another word, or clear the filters."
            action={
              filtering ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setStatus("all");
                    setPage(1);
                  }}
                >
                  Show all suppliers
                </Button>
              ) : undefined
            }
          />
        ) : null}

        {!isPending && !isError ? (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={visible.length}
            noun="suppliers"
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        ) : null}
      </Card>

      <p className="text-xs text-muted-foreground tabular" aria-live="polite">
        {isPending ? "Loading…" : `${visible.length} of ${all.length} suppliers`}
        {isFetching && !isPending ? " · refreshing" : ""}
      </p>

      {creating ? <SupplierDialog onClose={() => setCreating(false)} /> : null}
      {editing ? <SupplierDialog existing={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}
