"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { deleteCustomer, listCustomers, masterDataKeys } from "@/features/master-data/api";
import type { CustomerView } from "@/features/master-data/types";
import { CustomerDialog } from "@/features/master-data/components/CustomerDialog";
import { CustomerTypeBadge, PricingLabel } from "@/features/master-data/components/PricingLabel";
import { PlannerApplicationsPanel } from "@/features/master-data/components/PlannerApplicationsPanel";
import { useCan } from "@/features/auth";
import { safeInternalPath } from "@/lib/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PAGE_SIZES, Pagination, paginate } from "@/components/ui/pagination";
import { Skeleton, TableSkeleton } from "@/components/ui/skeleton";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

/**
 * Name, business, email and id match as typed, ignoring case. Phone numbers are compared
 * on their digits alone, so "98200 11223" finds "+91 98200 11223" however it
 * was spaced when it was saved.
 */
function matches(customer: CustomerView, term: string): boolean {
  const text = [customer.fullName, customer.companyName, customer.email, customer.id].join(" ").toLowerCase();
  if (text.includes(term)) return true;
  const digits = term.replace(/\D/g, "");
  return digits.length >= 3 && (customer.phone ?? "").replace(/\D/g, "").includes(digits);
}

type TypeFilter = "" | CustomerView["accountType"];

const TYPES: { value: TypeFilter; label: string }[] = [
  { value: "", label: "All" },
  { value: "CUSTOMER", label: "Customers" },
  { value: "EVENT_PLANNER", label: "Event planners" },
];

const customerHref = (id: string) => `/master-data/customers?customer=${encodeURIComponent(id)}`;

export function CustomersPage() {
  const canAdd = useCan("CUSTOMER_ADD");
  const canEdit = useCan("CUSTOMER_EDIT");
  const canDelete = useCan("CUSTOMER_DELETE");
  const canApprovePlanners = useCan("CUSTOMER_APPROVE_PLANNER");
  const hasRowActions = canEdit || canDelete;
  const router = useRouter();
  // Opened from a quotation's customer dropdown ("Add customer"): the form is already open, and saving or cancelling returns
  // to where it came from.
  // Read from the router, not from window.location: on a client-side navigation the page renders before the address bar changes.
  const params = useSearchParams();
  const from =
    params.get("new") === "1"
      ? { returnTo: safeInternalPath(params.get("returnTo")), name: params.get("name") ?? "" }
      : null;
  // The search, type and page are kept in the address, so coming back from a customer finds the list as it was left.
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [type, setType] = useState<TypeFilter>(TYPES.find((option) => option.value === params.get("type"))?.value ?? "");
  const [page, setPage] = useState(Math.max(1, Math.floor(Number(params.get("page"))) || 1));
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES.find((size) => size === Number(params.get("size"))) ?? PAGE_SIZES[1]);
  useEffect(() => {
    // After a pause, not on every letter: browsers limit how often the address may change.
    const timer = setTimeout(() => {
      const next = new URLSearchParams(window.location.search);
      const put = (key: string, value: string) => (value ? next.set(key, value) : next.delete(key));
      put("q", search.trim());
      put("type", type);
      put("page", page > 1 ? String(page) : "");
      put("size", pageSize === PAGE_SIZES[1] ? "" : String(pageSize));
      const query = next.toString();
      const target = window.location.pathname + (query ? `?${query}` : "");
      if (target !== window.location.pathname + window.location.search) window.history.replaceState(null, "", target);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, type, page, pageSize]);
  // The "?new=1" link opens the form only for someone who may add a customer.
  const [creating, setCreating] = useState(from !== null && canAdd);
  /** Back to the page the dialog was opened from (it may already carry a query, like `?id=`), with what it needs to carry on. */
  const goBack = (returnTo: string, extra: Record<string, string>) => {
    const url = new URL(returnTo, "http://same-origin.invalid");
    Object.entries(extra).forEach(([key, value]) => url.searchParams.set(key, value));
    router.push(url.pathname + url.search);
  };
  const [editing, setEditing] = useState<CustomerView | null>(null);
  const [removing, setRemoving] = useState<CustomerView | null>(null);
  const queryClient = useQueryClient();

  // Filtered in the browser over the full list, like products; deferring the
  // term keeps typing responsive on a long one.
  const deferredSearch = useDeferredValue(search);

  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: masterDataKeys.customers,
    queryFn: ({ signal }) => listCustomers(signal),
  });

  const visible = useMemo(() => {
    const term = deferredSearch.trim().toLowerCase();
    return (data ?? []).filter(
      (customer) => (!type || customer.accountType === type) && (!term || matches(customer, term)),
    );
  }, [data, deferredSearch, type]);
  const rows = paginate(visible, page, pageSize);

  const columns = hasRowActions ? 7 : 6;

  // Delete is offered, but the backend refuses a customer that a quotation, order or credit note was raised against (they
  // store only a copied name, with no foreign key to notice), and says so.
  const rowActions = (customer: CustomerView) => (
    <>
      {canEdit ? (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setEditing(customer)}
          aria-label={`Edit ${customer.fullName}`}
          title="Edit"
        >
          <Pencil />
        </Button>
      ) : null}
      {canDelete ? (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setRemoving(customer)}
          aria-label={`Delete ${customer.fullName}`}
          title="Delete"
        >
          <Trash2 />
        </Button>
      ) : null}
    </>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Customers"
        actions={
          canAdd ? (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              New customer
            </Button>
          ) : null
        }
      />

      <PlannerApplicationsPanel canWrite={canApprovePlanners} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search name, email, phone or ID"
            className="pl-8"
            aria-label="Search customers"
          />
        </div>
        <div role="group" aria-label="Customer type" className="-mx-1 flex w-[calc(100%+0.5rem)] gap-2 overflow-x-auto p-1 sm:mx-0 sm:w-auto">
          {TYPES.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant={type === option.value ? "default" : "outline"}
              aria-pressed={type === option.value}
              onClick={() => {
                setType(option.value);
                setPage(1);
              }}
            >
              {option.label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground tabular" aria-live="polite">
          {isPending ? "Loading…" : `${visible.length} of ${data?.length ?? 0} customers`}
          {isFetching && !isPending ? " · refreshing" : ""}
        </p>
      </div>

      <Card>
        {/* Phones and tablets get a list of cards: seven columns need a wide screen, or the actions fall off its edge. */}
        <ul className="divide-y divide-border xl:hidden">
          {isPending ? (
            <li className="space-y-2 px-4 py-3.5" aria-label="Loading">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-32" />
            </li>
          ) : null}
          {rows.map((customer) => (
            <li key={customer.id} className="flex items-start gap-1 py-1 pr-2">
              <Link
                href={customerHref(customer.id)}
                className="min-w-0 flex-1 space-y-1.5 rounded-md px-4 py-2 outline-none focus-visible:bg-muted/60"
              >
                <span className="block text-sm font-medium wrap-break-word">{customer.fullName}</span>
                {customer.companyName ? (
                  <span className="block text-xs text-muted-foreground">{customer.companyName}</span>
                ) : null}
                <span className="tabular block text-xs text-muted-foreground">
                  {[customer.phone, customer.state].filter(Boolean).join(" · ")}
                </span>
                {customer.email ? <span className="block truncate text-xs text-muted-foreground">{customer.email}</span> : null}
                <span className="flex flex-wrap items-center gap-2 text-xs">
                  <CustomerTypeBadge customer={customer} />
                  <PricingLabel customer={customer} />
                </span>
              </Link>
              {hasRowActions ? <div className="flex shrink-0">{rowActions(customer)}</div> : null}
            </li>
          ))}
        </ul>

        <TableWrapper className="hidden xl:block">
          <Table>
            <THead>
              <tr>
                <TH>Name</TH>
                <TH>Email</TH>
                <TH>Phone</TH>
                <TH>Type</TH>
                <TH>Pricing</TH>
                <TH>State</TH>
                {hasRowActions ? <TH className="text-right">Actions</TH> : null}
              </tr>
            </THead>
            <TBody>
              {isPending ? <TableSkeleton columns={columns} /> : null}

              {!isPending
                ? rows.map((customer) => (
                    <TR key={customer.id}>
                      <TD className="font-medium">
                        <Link
                          href={customerHref(customer.id)}
                          className="rounded-sm outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
                        >
                          {customer.fullName}
                        </Link>
                        {customer.companyName ? (
                          <span className="block text-xs font-normal text-muted-foreground">{customer.companyName}</span>
                        ) : null}
                      </TD>
                      <TD className="text-xs">{customer.email ?? "—"}</TD>
                      <TD className="tabular text-xs whitespace-nowrap">
                        {customer.phone ?? (
                          <span className="text-muted-foreground">Not given</span>
                        )}
                      </TD>
                      <TD>
                        <CustomerTypeBadge customer={customer} />
                      </TD>
                      <TD>
                        <PricingLabel customer={customer} />
                      </TD>
                      <TD className="text-xs whitespace-nowrap">
                        {customer.state ?? <span className="text-muted-foreground">Not given</span>}
                      </TD>
                      {hasRowActions ? (
                        <TD>
                          <div className="flex justify-end">{rowActions(customer)}</div>
                        </TD>
                      ) : null}
                    </TR>
                  ))
                : null}
            </TBody>
          </Table>
        </TableWrapper>

        {isError ? (
          <EmptyState
            title="Could not load customers"
            description={error instanceof Error ? error.message : undefined}
            action={
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            }
          />
        ) : null}

        {!isPending && !isError && visible.length === 0 ? (
          <EmptyState
            icon={<Users />}
            title={data?.length ? "No customers match" : "No customers yet"}
            action={
              !data?.length && canAdd ? (
                <Button onClick={() => setCreating(true)}>
                  <Plus />
                  New customer
                </Button>
              ) : null
            }
          />
        ) : null}

        <Pagination
          page={page}
          pageSize={pageSize}
          total={visible.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          noun="customers"
        />
      </Card>

      {creating ? (
        <CustomerDialog
          initialName={from?.name}
          onClose={() => {
            setCreating(false);
            if (from?.returnTo) goBack(from.returnTo, { restore: "1" });
          }}
          onCreated={from?.returnTo ? (customer) => goBack(from.returnTo as string, { restore: "1", customerId: customer.id }) : undefined}
        />
      ) : null}
      {editing ? <CustomerDialog existing={editing} onClose={() => setEditing(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          title={`Delete ${removing.fullName}?`}
          description="Removes the customer, with their planner application. It is refused if they have quotations, orders or credit notes. Their storefront login is not touched."
          confirmLabel="Delete customer"
          fallbackError="Could not delete the customer."
          action={() => deleteCustomer(removing.id)}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: masterDataKeys.customers });
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}
