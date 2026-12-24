"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Download, Loader2, Mail, Send, Trash2, Truck, X } from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/features/auth";
import { listSuppliers, masterDataKeys } from "@/features/master-data/api";
import { getCompany, settingsKeys } from "@/features/settings/api";
import {
  acceptOutsourcing,
  calculationKeys,
  cancelOutsourcing,
  deleteOutsourcing,
  getOutsourcing,
  listOutsourcing,
  outsourcingKeys,
  rejectOutsourcing,
  sendOutsourcing,
  updateOutsourcing,
} from "@/features/infra/api";
import { rangeLabel } from "@/features/infra/calcs";
import { OUTSOURCING_STATUS_LABELS, defaultAccept, supplierPdfData } from "@/features/infra/outsourcing";
import type { OutsourcingQuotation, OutsourcingStatus } from "@/features/infra/types";
import { formatDateTime } from "@/lib/format";
import { ApiError } from "@/services/api-client";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

const VARIANT: Record<OutsourcingStatus, "default" | "success" | "warning" | "destructive" | "outline"> = {
  DRAFT: "default",
  SENT: "outline",
  RESPONDED: "warning",
  ACCEPTED: "success",
  REJECTED: "destructive",
  CANCELLED: "outline",
};

function StatusBadge({ status }: { status: OutsourcingStatus }) {
  return <Badge variant={VARIANT[status]}>{OUTSOURCING_STATUS_LABELS[status] ?? status}</Badge>;
}

/** Outsourcing quotations to rental suppliers: the list, or one when the address carries `?id=`. */
export function OutsourcingPage({ quotationId }: { quotationId: number | null }) {
  return quotationId ? <OutsourcingDetail id={quotationId} /> : <OutsourcingList />;
}

function OutsourcingList() {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: outsourcingKeys.list,
    queryFn: ({ signal }) => listOutsourcing(undefined, signal),
  });
  const rows = data ?? [];
  return (
    <div className="space-y-4">
      <PageHeader
        title="Outsourcing quotations"
        description="Requests to rental suppliers for what infra calculations are short of. Made from a saved calculation; nothing is sent by itself."
      />
      <Card>
        <TableWrapper>
          <Table>
            <THead>
              <tr>
                <TH>Request</TH>
                <TH>Supplier</TH>
                <TH>Needed</TH>
                <TH className="text-right">Asked / accepted</TH>
                <TH>Status</TH>
              </tr>
            </THead>
            <TBody>
              {isPending ? <TableSkeleton columns={5} /> : null}
              {rows.map((q) => (
                <TR key={q.id}>
                  <TD className="whitespace-normal">
                    <Link href={`/infra/outsourcing?id=${q.id}`} className="font-medium text-primary hover:underline">
                      {q.docNumber}
                    </Link>
                    <div className="text-xs text-muted-foreground">{q.calculationTitle}</div>
                  </TD>
                  <TD>{q.supplierName ?? <span className="text-muted-foreground">Not chosen</span>}</TD>
                  <TD>{rangeLabel(q.neededFrom, q.neededTo)}</TD>
                  <TD className="text-right tabular-nums">
                    {q.requested} / {q.accepted}
                  </TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      <StatusBadge status={q.status} />
                      {q.requirementChanged ? <Badge variant="warning">Requirement changed</Badge> : null}
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrapper>
        {isError ? (
          <EmptyState
            title="Could not load the outsourcing quotations"
            description={error instanceof Error ? error.message : undefined}
            action={
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            }
          />
        ) : null}
        {!isPending && !isError && rows.length === 0 ? (
          <EmptyState
            icon={<Truck />}
            title="No outsourcing quotations yet"
            description="Open a saved infra calculation that is short of something and choose Create outsourcing quotation."
          />
        ) : null}
      </Card>
    </div>
  );
}

type Closing = { kind: "reject" | "cancel" | "delete" } | null;

function OutsourcingDetail({ id }: { id: number }) {
  const canManage = useCan("OUTSOURCING_MANAGE");
  const seesMoney = useCan("FINANCIALS_VIEW");
  const queryClient = useQueryClient();
  const { data: q, isPending, isError, error, refetch } = useQuery({
    queryKey: outsourcingKeys.byId(id),
    queryFn: ({ signal }) => getOutsourcing(id, signal),
  });

  const show = (next: OutsourcingQuotation) => {
    queryClient.setQueryData(outsourcingKeys.byId(id), next);
    queryClient.invalidateQueries({ queryKey: outsourcingKeys.list });
    queryClient.invalidateQueries({ queryKey: calculationKeys.byId(next.calculationId) });
  };

  if (isPending) {
    return (
      <Card>
        <TableWrapper>
          <Table>
            <TBody>
              <TableSkeleton columns={4} />
            </TBody>
          </Table>
        </TableWrapper>
      </Card>
    );
  }
  if (isError || !q) {
    return (
      <EmptyState
        title="Could not load this outsourcing quotation"
        description={error instanceof Error ? error.message : undefined}
        action={
          <Button variant="outline" onClick={() => refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  return <OutsourcingDetailBody key={`${q.id}-${q.status}-${q.requirementChanged}`} q={q} canManage={canManage} seesMoney={seesMoney} show={show} />;
}

function OutsourcingDetailBody({
  q,
  canManage,
  seesMoney,
  show,
}: {
  q: OutsourcingQuotation;
  canManage: boolean;
  seesMoney: boolean;
  show: (next: OutsourcingQuotation) => void;
}) {
  const draft = q.status === "DRAFT";
  const answering = q.status === "SENT" || q.status === "RESPONDED";
  const editable = canManage && (draft || answering);
  const router = useRouter();
  const queryClient = useQueryClient();

  const [supplierId, setSupplierId] = useState(q.supplierId ? String(q.supplierId) : "");
  const [neededFrom, setNeededFrom] = useState(q.neededFrom);
  const [neededTo, setNeededTo] = useState(q.neededTo);
  const [address, setAddress] = useState(q.deliveryAddress ?? "");
  const [notes, setNotes] = useState(q.notes ?? "");
  const [requested, setRequested] = useState<Record<number, string>>(() => Object.fromEntries(q.items.map((i) => [i.id, String(i.requestedQty)])));
  const [offered, setOffered] = useState<Record<number, string>>(() => Object.fromEntries(q.items.map((i) => [i.id, i.offeredQty == null ? "" : String(i.offeredQty)])));
  const [rates, setRates] = useState<Record<number, string>>(() => Object.fromEntries(q.items.map((i) => [i.id, i.supplierRate == null ? "" : String(i.supplierRate)])));
  const [accepting, setAccepting] = useState<Record<number, string> | null>(null);
  const [closing, setClosing] = useState<Closing>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const suppliers = useQuery({ queryKey: masterDataKeys.suppliers, queryFn: ({ signal }) => listSuppliers(signal), enabled: draft && canManage });
  const supplierOptions = useMemo<SearchSelectOption[]>(
    () =>
      (suppliers.data ?? [])
        .filter((s) => s.active || String(s.id) === supplierId)
        .map((s) => ({ value: String(s.id), label: s.name, hint: s.email ?? "no email", keywords: s.contactPerson ?? "" })),
    [suppliers.data, supplierId],
  );
  const company = useQuery({ queryKey: settingsKeys.company, queryFn: ({ signal }) => getCompany(signal), retry: false });

  const fail = (e: unknown, fallback: string) => setProblem(e instanceof ApiError ? e.message : fallback);
  const done = (message: string) => (next: OutsourcingQuotation) => {
    setProblem(null);
    show(next);
    toast.success(message);
  };

  const save = useMutation({
    mutationFn: () =>
      draft
        ? updateOutsourcing(q.id, {
            supplierId: supplierId ? Number(supplierId) : null,
            neededFrom,
            neededTo,
            deliveryAddress: address,
            notes,
            items: q.items.filter((i) => requested[i.id] !== "0").map((i) => ({ id: i.id, requestedQty: Number(requested[i.id]) })),
          })
        : updateOutsourcing(q.id, {
            notes,
            items: q.items.map((i) => ({
              id: i.id,
              offeredQty: offered[i.id] === "" ? null : Number(offered[i.id]),
              ...(seesMoney ? { supplierRate: rates[i.id] === "" ? null : Number(rates[i.id]) } : {}),
            })),
          }),
    onSuccess: done(draft ? "Draft saved" : "Supplier's answer saved"),
    onError: (e) => fail(e, "Could not save."),
  });
  const send = useMutation({
    mutationFn: (byEmail: boolean) => sendOutsourcing(q.id, byEmail),
    onSuccess: (next, byEmail) => done(byEmail ? `Emailed to ${next.supplierEmail}` : "Marked as sent")(next),
    onError: (e) => fail(e, "Could not send."),
  });
  const accept = useMutation({
    mutationFn: (items: { id: number; acceptedQty: number }[]) => acceptOutsourcing(q.id, items),
    onSuccess: (next) => {
      setAccepting(null);
      done("Accepted")(next);
    },
    onError: (e) => fail(e, "Could not accept."),
  });

  async function downloadPdf() {
    setPdfBusy(true);
    try {
      const [{ pdf }, { SupplierRequestDocument }] = await Promise.all([
        import("@react-pdf/renderer"),
        import("@/features/infra/components/SupplierRequestDocument"),
      ]);
      const blob = await pdf(<SupplierRequestDocument data={supplierPdfData(q, company.data ?? null)} />).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${q.docNumber}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The PDF could not be made.");
    } finally {
      setPdfBusy(false);
    }
  }

  const busy = save.isPending || send.isPending || accept.isPending;
  return (
    <div className="space-y-4">
      <Link href="/infra/outsourcing" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All outsourcing quotations
      </Link>
      <PageHeader
        title={`Outsourcing quotation ${q.docNumber}`}
        description={`For ${q.calculationTitle} · made ${formatDateTime(q.createdAt)}${q.createdBy ? ` by ${q.createdBy}` : ""}`}
        actions={
          <Button variant="outline" onClick={downloadPdf} disabled={pdfBusy}>
            {pdfBusy ? <Loader2 className="animate-spin" /> : <Download />}
            Download PDF
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={q.status} />
        <Link href={`/infra/calculations?id=${q.calculationId}`} className="text-sm text-primary hover:underline">
          Open the calculation
        </Link>
      </div>

      {q.requirementChanged ? (
        <Alert tone="warning" title="Requirement changed: the calculation's plan changed after this was made. Check the quantities with the calculation before going further." />
      ) : null}
      {problem ? <Alert tone="error" title={problem} /> : null}
      {q.sentAt ? (
        <Alert tone="info" title={`Sent ${formatDateTime(q.sentAt)}${q.sentByEmail ? ` by email to ${q.supplierEmail}` : " (marked as sent; the PDF went another way)"}`} />
      ) : null}
      {q.closedAt ? <Alert tone="info" title={`${OUTSOURCING_STATUS_LABELS[q.status]} ${formatDateTime(q.closedAt)}${q.closeReason ? `: ${q.closeReason}` : ""}`} /> : null}

      <Card className="grid gap-4 p-4 md:grid-cols-2">
        {draft && canManage ? (
          <>
            <Field label="Supplier" hint="From the Rental Supplier master. Needed before sending.">
              {(props) => (
                <SearchSelect
                  id={props.id}
                  value={supplierId}
                  onChange={setSupplierId}
                  options={supplierOptions}
                  placeholder={suppliers.isPending ? "Loading suppliers" : "Search suppliers"}
                />
              )}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Needed from">{(props) => <Input {...props} type="date" value={neededFrom} onChange={(e) => setNeededFrom(e.target.value)} />}</Field>
              <Field label="Needed until">{(props) => <Input {...props} type="date" value={neededTo} onChange={(e) => setNeededTo(e.target.value)} />}</Field>
            </div>
            <Field label="Deliver to" hint="Our warehouse unless you change it.">
              {(props) => <Input {...props} value={address} maxLength={500} onChange={(e) => setAddress(e.target.value)} />}
            </Field>
          </>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm md:col-span-2">
            <dt className="text-muted-foreground">Supplier</dt>
            <dd>
              {q.supplierName ?? "Not chosen"}
              {q.supplierEmail ? <span className="text-muted-foreground"> · {q.supplierEmail}</span> : null}
              {q.supplierPhone ? <span className="text-muted-foreground"> · {q.supplierPhone}</span> : null}
            </dd>
            <dt className="text-muted-foreground">Needed</dt>
            <dd>{rangeLabel(q.neededFrom, q.neededTo)}</dd>
            <dt className="text-muted-foreground">Deliver to</dt>
            <dd>{q.deliveryAddress ?? "To be agreed"}</dd>
          </dl>
        )}
        {editable ? (
          <Field label={draft ? "Notes for the supplier" : "Notes on the answer"} className="md:col-span-2">
            {(props) => <Textarea {...props} rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />}
          </Field>
        ) : q.notes ? (
          <p className="text-sm md:col-span-2">
            <span className="text-muted-foreground">Notes: </span>
            {q.notes}
          </p>
        ) : null}
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">Items</h2>
        <TableWrapper>
          <Table>
            <THead>
              <tr>
                <TH>Item</TH>
                <TH className="text-right">Short</TH>
                <TH className="text-right">Asked</TH>
                <TH className="text-right">Offered</TH>
                {seesMoney ? <TH className="text-right">Rate (₹ each)</TH> : null}
                <TH className="text-right">Accepted</TH>
              </tr>
            </THead>
            <TBody>
              {q.items.map((i) => (
                <TR key={i.id}>
                  <TD className="whitespace-normal">
                    <div className="font-medium">{i.sizeLabel}</div>
                    {i.structuralUse ? <div className="text-xs text-muted-foreground">{i.structuralUse}</div> : null}
                  </TD>
                  <TD className="text-right tabular-nums">{i.shortageQty}</TD>
                  <TD className="text-right tabular-nums">
                    {draft && canManage ? (
                      <Input
                        aria-label={`Ask for ${i.sizeLabel}`}
                        className="ml-auto w-20 text-right"
                        inputMode="numeric"
                        value={requested[i.id]}
                        onChange={(e) => setRequested((r) => ({ ...r, [i.id]: e.target.value }))}
                      />
                    ) : (
                      i.requestedQty
                    )}
                  </TD>
                  <TD className="text-right tabular-nums">
                    {answering && canManage ? (
                      <Input
                        aria-label={`Offered ${i.sizeLabel}`}
                        className="ml-auto w-20 text-right"
                        inputMode="numeric"
                        value={offered[i.id]}
                        onChange={(e) => setOffered((r) => ({ ...r, [i.id]: e.target.value }))}
                      />
                    ) : (
                      (i.offeredQty ?? "")
                    )}
                  </TD>
                  {seesMoney ? (
                    <TD className="text-right tabular-nums">
                      {answering && canManage ? (
                        <Input
                          aria-label={`Rate for ${i.sizeLabel}`}
                          className="ml-auto w-24 text-right"
                          inputMode="decimal"
                          value={rates[i.id]}
                          onChange={(e) => setRates((r) => ({ ...r, [i.id]: e.target.value }))}
                        />
                      ) : (
                        (i.supplierRate ?? "")
                      )}
                    </TD>
                  ) : null}
                  <TD className="text-right tabular-nums">
                    {accepting ? (
                      <Input
                        aria-label={`Accept ${i.sizeLabel}`}
                        className="ml-auto w-20 text-right"
                        inputMode="numeric"
                        value={accepting[i.id] ?? "0"}
                        onChange={(e) => setAccepting((a) => ({ ...(a ?? {}), [i.id]: e.target.value }))}
                      />
                    ) : (
                      i.acceptedQty
                    )}
                    {accepting ? <div className="text-xs text-muted-foreground">{i.openShortage} still open</div> : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrapper>
        {draft && canManage ? <p className="text-xs text-muted-foreground">Ask for 0 to leave an item out. At least one must stay.</p> : null}
        {!q.splitAllowed ? <p className="text-xs text-muted-foreground">Splitting a shortage across suppliers is switched off (D11).</p> : null}

        {canManage ? (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
            {accepting ? (
              <>
                <Button variant="outline" onClick={() => setAccepting(null)} disabled={busy}>
                  Back
                </Button>
                <Button
                  onClick={() => accept.mutate(q.items.map((i) => ({ id: i.id, acceptedQty: Number(accepting[i.id] || 0) })))}
                  disabled={busy}
                >
                  {accept.isPending ? <Loader2 className="animate-spin" /> : <Check />}
                  Confirm acceptance
                </Button>
              </>
            ) : (
              <>
                {draft ? (
                  <Button variant="outline" onClick={() => setClosing({ kind: "delete" })} disabled={busy}>
                    <Trash2 /> Delete draft
                  </Button>
                ) : null}
                {answering ? (
                  <Button variant="outline" onClick={() => setClosing({ kind: "cancel" })} disabled={busy}>
                    <X /> Cancel quotation
                  </Button>
                ) : null}
                {q.status === "ACCEPTED" ? (
                  <Button variant="outline" onClick={() => setClosing({ kind: "cancel" })} disabled={busy}>
                    <X /> Cancel acceptance
                  </Button>
                ) : null}
                {answering ? (
                  <Button variant="outline" onClick={() => setClosing({ kind: "reject" })} disabled={busy}>
                    Reject
                  </Button>
                ) : null}
                {draft || answering ? (
                  <Button variant="outline" onClick={() => save.mutate()} disabled={busy}>
                    {save.isPending ? <Loader2 className="animate-spin" /> : null}
                    {draft ? "Save draft" : "Save supplier's answer"}
                  </Button>
                ) : null}
                {draft ? (
                  <Button variant="outline" onClick={() => send.mutate(false)} disabled={busy} title="After sending the PDF another way">
                    <Send /> Mark as sent
                  </Button>
                ) : null}
                {draft || q.status === "SENT" ? (
                  <Button onClick={() => send.mutate(true)} disabled={busy}>
                    {send.isPending ? <Loader2 className="animate-spin" /> : <Mail />}
                    {q.status === "SENT" ? "Email again" : "Send by email"}
                  </Button>
                ) : null}
                {q.status === "RESPONDED" ? (
                  <Button onClick={() => setAccepting(Object.fromEntries(q.items.map((i) => [i.id, String(defaultAccept(i))])))} disabled={busy}>
                    <Check /> Accept
                  </Button>
                ) : null}
              </>
            )}
          </div>
        ) : null}
        {draft && canManage ? <p className="text-right text-xs text-muted-foreground">Save the draft before sending: sending uses what is saved.</p> : null}
      </Card>

      {q.others.length ? (
        <Card className="space-y-2 p-4">
          <h2 className="text-sm font-semibold">Other suppliers asked for this calculation</h2>
          <TableWrapper>
            <Table>
              <THead>
                <tr>
                  <TH>Request</TH>
                  <TH>Supplier</TH>
                  <TH>Item</TH>
                  <TH className="text-right">Offered</TH>
                  {seesMoney ? <TH className="text-right">Rate (₹ each)</TH> : null}
                  <TH className="text-right">Accepted</TH>
                  <TH>Status</TH>
                </tr>
              </THead>
              <TBody>
                {q.others.flatMap((o) =>
                  o.items.map((i, n) => (
                    <TR key={`${o.id}-${i.id}`}>
                      <TD>{n === 0 ? <Link href={`/infra/outsourcing?id=${o.id}`} className="text-primary hover:underline">{o.docNumber}</Link> : null}</TD>
                      <TD>{n === 0 ? (o.supplierName ?? "Not chosen") : null}</TD>
                      <TD>{i.sizeLabel}</TD>
                      <TD className="text-right tabular-nums">{i.offeredQty ?? ""}</TD>
                      {seesMoney ? <TD className="text-right tabular-nums">{i.supplierRate ?? ""}</TD> : null}
                      <TD className="text-right tabular-nums">{i.acceptedQty}</TD>
                      <TD>{n === 0 ? <StatusBadge status={o.status} /> : null}</TD>
                    </TR>
                  )),
                )}
              </TBody>
            </Table>
          </TableWrapper>
        </Card>
      ) : null}

      {closing?.kind === "delete" ? (
        <ConfirmDialog
          title="Delete this draft?"
          description="It never reached a supplier, so it is removed for good. Its number is not used again."
          confirmLabel="Delete draft"
          destructive
          fallbackError="Could not delete the draft."
          action={() => deleteOutsourcing(q.id)}
          onDone={() => {
            setClosing(null);
            queryClient.removeQueries({ queryKey: outsourcingKeys.byId(q.id) });
            queryClient.invalidateQueries({ queryKey: outsourcingKeys.list });
            queryClient.invalidateQueries({ queryKey: calculationKeys.byId(q.calculationId) });
            toast.success("Draft deleted");
            router.push(`/infra/calculations?id=${q.calculationId}`);
          }}
          onClose={() => setClosing(null)}
        />
      ) : closing ? (
        <ConfirmDialog
          title={closing.kind === "reject" ? "Reject this quotation?" : "Cancel this quotation?"}
          description={
            closing.kind === "reject"
              ? "The supplier's answer is kept on record; nothing is accepted from it."
              : q.status === "ACCEPTED"
                ? "What was accepted from this supplier goes back to the calculation's open shortage."
                : "It stays on record as cancelled and cannot be sent or accepted."
          }
          confirmLabel={closing.kind === "reject" ? "Reject" : "Cancel quotation"}
          destructive
          fallbackError="Could not change the quotation."
          action={() => (closing.kind === "reject" ? rejectOutsourcing(q.id) : cancelOutsourcing(q.id))}
          onDone={() => {
            setClosing(null);
            void getOutsourcing(q.id).then(show);
            toast.success(closing.kind === "reject" ? "Rejected" : "Cancelled");
          }}
          onClose={() => setClosing(null)}
        />
      ) : null}
    </div>
  );
}
