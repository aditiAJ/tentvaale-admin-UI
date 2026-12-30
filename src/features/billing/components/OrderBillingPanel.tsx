"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/features/auth";
import { uploadMedia } from "@/features/master-data/api/backend";
import {
  DOCUMENT_LABEL,
  MODE_LABEL,
  PAYMENT_MODES,
  billingKeys,
  getOrderBalance,
  getOrderPaymentHistory,
  getQuotationBalance,
  getQuotationPaymentHistory,
  issueTaxInvoice,
  listDocuments,
  listQuotationDocuments,
  recordPayment,
  recordQuotationPayment,
  saveSchedule,
  type BillingDocument,
  type OrderBalance,
  type Payment,
  type PaymentMode,
  type PaymentPurpose,
} from "@/features/billing/api";
import { EventList, PaymentRowActions, PaymentStatusCell, apiMessage as message } from "@/features/billing/components/PaymentParts";
import { canMakeInvoicePdf, type InvoiceBody } from "@/features/billing/invoice/buildInvoiceDoc";
import { downloadInvoicePdf } from "@/features/billing/invoice/downloadInvoicePdf";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

/** Money received against one order, the balance, the instalments and the documents. */
export function OrderBillingPanel({
  orderId,
  quotationId,
  dispatched = false,
  acceptsOnPayment = false,
}: {
  /** An order... */
  orderId?: string;
  /** ...or a quotation that is not an order yet. */
  quotationId?: string;
  /** Goods have gone out: a payment on the order can no longer be voided. */
  dispatched?: boolean;
  /** A sent quotation: a verified payment accepts it. */
  acceptsOnPayment?: boolean;
}) {
  const forQuotation = !orderId;
  const targetId = (orderId ?? quotationId) as string;
  const canAdd = useCan("PAYMENT_ADD");
  const canEdit = useCan("PAYMENT_EDIT");
  const canSchedule = useCan("PAYMENT_SCHEDULE");
  const canVerify = useCan("PAYMENT_VERIFY");
  const canVoid = useCan("PAYMENT_VOID");
  const canReadInvoices = useCan("INVOICE_VIEW");
  const canWriteInvoices = useCan("INVOICE_ISSUE");
  const queryClient = useQueryClient();
  const balance = useQuery({
    queryKey: forQuotation ? billingKeys.quotation(targetId) : billingKeys.order(targetId),
    queryFn: ({ signal }) => (forQuotation ? getQuotationBalance(targetId, signal) : getOrderBalance(targetId, signal)),
  });
  const documents = useQuery({
    queryKey: forQuotation ? billingKeys.quotationDocuments(targetId) : billingKeys.documents(targetId),
    queryFn: ({ signal }) => (forQuotation ? listQuotationDocuments(targetId, signal) : listDocuments(targetId, signal)),
    enabled: canReadInvoices,
  });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["billing"] });
    queryClient.invalidateQueries({ queryKey: ["quotations"] });
  };

  const invoice = useMutation({
    mutationFn: () => issueTaxInvoice(targetId),
    onSuccess: (d) => {
      refresh();
      toast.success(`${DOCUMENT_LABEL[d.kind]} ${d.number} issued`);
    },
    onError: (e) => toast.error(message(e, "Could not issue the invoice.")),
  });

  if (balance.isPending) return <Skeleton className="h-40" />;
  if (balance.isError) return <Alert tone="error" title="The payments could not be loaded." />;
  const b = balance.data;
  // The order has one tax invoice, written by the system once it is paid in full (GST on the whole order, never on a part payment).
  const invoices = documents.data?.filter((d) => d.kind === "TAX_INVOICE") ?? [];
  const receipts = documents.data?.filter((d) => d.kind !== "TAX_INVOICE") ?? [];

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>Payments</CardTitle>
        {canWriteInvoices && !forQuotation && b.invoicePending ? (
          <Button size="sm" variant="outline" onClick={() => invoice.mutate()} disabled={invoice.isPending}>
            Issue invoice now
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-5">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
          <Figure label="Order total" value={formatMoney(b.total)} />
          <Figure label="Credit applied" value={formatMoney(b.creditApplied)} />
          <Figure label="Received (verified)" value={formatMoney(b.verifiedPaid)} />
          <Figure label="Waiting to be verified" value={formatMoney(b.pendingVerification)} />
          <Figure label="Balance" value={formatMoney(b.balance)} strong />
        </dl>
        {!forQuotation && Number(b.movedToCredit?.amount ?? 0) > 0 ? (
          <p className="text-sm text-muted-foreground">
            {formatMoney(b.movedToCredit!)} of the money received went onto a credit note for the customer when the order was
            changed to less. It no longer counts as paid on this order.
          </p>
        ) : null}
        {!forQuotation && b.paymentStage === "AWAITED" ? (
          <Alert tone="warning" title="Payment awaited">
            This order cannot be dispatched until a payment is recorded against it. The customer sees &quot;Payment awaited&quot;.
          </Alert>
        ) : null}
        {!forQuotation && b.paymentStage === "CONFIRMED" ? (
          <p className="text-sm text-muted-foreground">Payment confirmed: the order can be dispatched.</p>
        ) : null}
        {forQuotation && acceptsOnPayment ? (
          <p className="text-sm text-muted-foreground">
            Once Accounts verify a payment recorded here, this quotation is accepted. The payment then moves onto the order when it is created.
          </p>
        ) : null}
        {Number(b.depositRequired.amount) > 0 ? (
          <p className="text-sm text-muted-foreground">
            Security deposit {formatMoney(b.depositRequired)}; received {formatMoney(b.depositReceived)}; still to receive{" "}
            {formatMoney({ ...b.depositRequired, amount: remainingFor(b, "DEPOSIT") })}.
          </p>
        ) : null}

        {b.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payment has been recorded yet.</p>
        ) : (
          <TableWrapper className="max-sm:-mx-4 max-sm:w-auto max-sm:border-y max-sm:border-border">
            <Table className="stacked">
              <THead>
                <TR>
                  <TH>Date</TH>
                  <TH>For</TH>
                  <TH>Mode</TH>
                  <TH>Reference</TH>
                  <TH className="text-right">Amount</TH>
                  <TH>Status</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {b.payments.map((p) => (
                  <PaymentRow
                    key={p.id}
                    payment={p}
                    canEdit={canEdit}
                    canVerify={canVerify}
                    canVoid={canVoid}
                    voidBlockedReason={
                      invoices.length > 0
                        ? "An invoice has been issued for this order; a payment on it can no longer be voided."
                        : dispatched
                          ? "The order has been dispatched; a payment on it can no longer be voided."
                          : undefined
                    }
                    onChanged={refresh}
                  />
                ))}
              </TBody>
            </Table>
          </TableWrapper>
        )}
        {b.payments.length > 0 ? <PaymentTimeline targetId={targetId} forQuotation={forQuotation} payments={b.payments} /> : null}

        {!forQuotation && b.schedule.length > 0 ? (
          <div>
            <h3 className="mb-2 text-sm font-medium">Agreed instalments</h3>
            <ul className="space-y-1 text-sm">
              {b.schedule.map((line) => (
                <li key={line.id} className="flex items-center justify-between gap-3">
                  <span>
                    {line.label} <span className="whitespace-nowrap text-muted-foreground">due {formatDate(line.dueOn)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="tabular">{formatMoney(line.amount)}</span>
                    <Badge variant={line.paid ? "success" : "default"}>{line.paid ? "Paid" : "Open"}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {canAdd ? (
          <RecordPaymentForm targetId={targetId} forQuotation={forQuotation} balance={b} canVerify={canVerify} onDone={refresh} />
        ) : null}
        {canSchedule && !forQuotation ? <ScheduleForm orderId={targetId} onDone={refresh} /> : null}

        {canReadInvoices && !forQuotation && documents.data ? (
          <div className="space-y-2">
            <h3 className="text-sm font-medium">Tax invoice</h3>
            {invoices.map((d) => (
              <InvoiceRow key={d.id} invoice={d} />
            ))}
            {b.invoicePending ? (
              <p className="text-sm text-muted-foreground">An invoice is due and has not been written yet. Use &quot;Issue invoice now&quot;.</p>
            ) : invoices.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                The tax invoice is issued automatically once the rental and the deposit are both paid and verified. A part payment
                gets a receipt only.
              </p>
            ) : null}
          </div>
        ) : null}

        {canReadInvoices && receipts.length > 0 ? (
          <div>
            <h3 className="mb-2 text-sm font-medium">Documents</h3>
            <ul className="space-y-1 text-sm">
              {receipts.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <FileText className="size-4 text-muted-foreground" />
                    {DOCUMENT_LABEL[d.kind]} <span className={d.cancelled ? "tabular line-through" : "tabular"}>{d.number}</span>
                    <span className="text-muted-foreground">{formatDate(d.issuedOn)}</span>
                    {d.cancelled ? <Badge variant="destructive">Cancelled</Badge> : null}
                  </span>
                  <Link href={`/billing/document?id=${d.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    Open / print
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** One tax invoice: its number, date and amount, with the PDF. */
function InvoiceRow({ invoice }: { invoice: BillingDocument }) {
  const [making, setMaking] = useState(false);
  const body = invoice.body as unknown as InvoiceBody;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/30 p-3 text-sm">
      <div className="space-y-0.5">
        <p className="font-medium">
          <span className={invoice.cancelled ? "tabular line-through" : "tabular"}>{invoice.number}</span>{" "}
          {invoice.cancelled ? <Badge variant="destructive">Cancelled</Badge> : null}
        </p>
        <p className="text-muted-foreground">
          Issued {formatDate(invoice.issuedOn)} · {formatMoney(invoice.total)}
          {body.summary && Number(body.summary.securityDeposit) > 0 ? " (includes the refundable deposit)" : ""}
        </p>
      </div>
      <div className="flex gap-2">
        <Link href={`/billing/document?id=${invoice.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
          Open
        </Link>
        {canMakeInvoicePdf({ body }) ? (
          <Button
            size="sm"
            disabled={making}
            onClick={async () => {
              setMaking(true);
              try {
                await downloadInvoicePdf({
                  number: invoice.number,
                  issuedOn: invoice.issuedOn,
                  orderNumber: invoice.orderNumber ?? "",
                  body,
                  cancelled: invoice.cancelled,
                });
              } catch {
                toast.error("The invoice PDF could not be made. Please try again.");
              } finally {
                setMaking(false);
              }
            }}
          >
            {making ? <Loader2 className="animate-spin" /> : <Download />} Download PDF
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function Figure({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? "col-span-2 sm:col-span-1" : undefined}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={strong ? "tabular mt-0.5 text-lg font-semibold" : "tabular mt-0.5 font-semibold"}>{value}</dd>
    </div>
  );
}

function PaymentRow({
  payment,
  canEdit,
  canVerify,
  canVoid,
  voidBlockedReason,
  onChanged,
}: {
  payment: Payment;
  canEdit: boolean;
  canVerify: boolean;
  canVoid: boolean;
  voidBlockedReason?: string;
  onChanged: () => void;
}) {
  return (
    <TR>
      <TD data-label="Date" className="whitespace-nowrap">{formatDate(payment.paidOn)}</TD>
      <TD data-label="For">{payment.purpose === "DEPOSIT" ? "Deposit" : "Rental"}</TD>
      <TD data-label="Mode">{MODE_LABEL[payment.mode]}</TD>
      <TD data-label="Reference">
        {payment.reference ?? "—"}
        {payment.proofUrl ? (
          <a href={payment.proofUrl} target="_blank" rel="noreferrer" className="ml-2 text-xs underline">
            proof
          </a>
        ) : null}
      </TD>
      <TD data-label="Amount" className="tabular text-right">{formatMoney(payment.amount)}</TD>
      <TD data-label="Status">
        <PaymentStatusCell payment={payment} />
      </TD>
      <TD data-wide>
        <PaymentRowActions
          payment={payment}
          canEdit={canEdit}
          canVerify={canVerify}
          canVoid={canVoid}
          voidBlockedReason={voidBlockedReason}
          onChanged={onChanged}
        />
      </TD>
    </TR>
  );
}

/** Everything that happened to the order's payments, oldest first. Loaded only when opened. */
function PaymentTimeline({ targetId, forQuotation, payments }: { targetId: string; forQuotation: boolean; payments: Payment[] }) {
  const [open, setOpen] = useState(false);
  const history = useQuery({
    queryKey: billingKeys.orderHistory(targetId),
    queryFn: ({ signal }) => (forQuotation ? getQuotationPaymentHistory(targetId, signal) : getOrderPaymentHistory(targetId, signal)),
    enabled: open,
  });
  const describe = (paymentId: string) => {
    const p = payments.find((x) => x.id === paymentId);
    return p ? `${formatMoney(p.amount)} · ${MODE_LABEL[p.mode]}${p.purpose === "DEPOSIT" ? " · deposit" : ""}` : "";
  };
  return (
    <div>
      <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {open ? "Hide payment history" : "Show payment history"}
      </Button>
      {open ? (
        <div className="mt-2">
          {history.isPending ? <Skeleton className="h-20" /> : null}
          {history.isError ? <Alert tone="error" title="The history could not be loaded." /> : null}
          {history.data ? <EventList events={history.data} describe={describe} /> : null}
        </div>
      ) : null}
    </div>
  );
}

/** What can still be recorded for one purpose: what is due less what is already verified or waiting to be (rejected and voided money frees the room). */
function remainingFor(b: OrderBalance, purpose: PaymentPurpose): number {
  const counted = (p: Payment) => p.purpose === purpose && p.status !== "REJECTED" && p.status !== "VOIDED";
  // Money moved onto a credit note when the order was changed no longer takes room (ADR-022).
  const committed =
    b.payments.filter(counted).reduce((sum, p) => sum + Number(p.amount.amount), 0) -
    (purpose === "RENTAL" ? Number(b.movedToCredit?.amount ?? 0) : 0);
  const due =
    purpose === "DEPOSIT"
      ? Number(b.depositRequired.amount)
      : Number(b.total.amount) - Number(b.creditApplied.amount);
  return Math.max(0, Math.round((due - committed) * 100) / 100);
}

function RecordPaymentForm({
  targetId,
  forQuotation,
  balance,
  canVerify,
  onDone,
}: {
  targetId: string;
  forQuotation: boolean;
  balance: OrderBalance;
  canVerify: boolean;
  onDone: () => void;
}) {
  const [purpose, setPurpose] = useState<PaymentPurpose>("RENTAL");
  const [mode, setMode] = useState<PaymentMode>("UPI");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  /** Someone who may verify can confirm in the same step (the usual case at the counter) or leave it to be checked later, which keeps it editable. */
  const [confirmNow, setConfirmNow] = useState(true);
  const verifyNow = canVerify && confirmNow;
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      let proofUrl: string | undefined;
      if (proof) {
        const [result] = await uploadMedia([proof]);
        if (!result?.ok || !result.url) throw new Error(result?.error ?? "The proof could not be uploaded.");
        proofUrl = result.url;
      }
      return (forQuotation ? recordQuotationPayment : recordPayment)(targetId, {
        purpose,
        mode,
        amount: Number(amount),
        reference: reference.trim() || undefined,
        paidOn: paidOn || undefined,
        proofUrl,
        verifyNow: verifyNow || undefined,
      });
    },
    onSuccess: () => {
      setError(null);
      setAmount("");
      setReference("");
      setProof(null);
      onDone();
      toast.success(verifyNow ? "Payment recorded and confirmed. The receipt is issued." : "Payment recorded. It counts once it is verified.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not record the payment."),
  });

  const amountNumber = Number(amount);
  const remaining = remainingFor(balance, purpose);
  const tooMuch = amountNumber > remaining;
  const invalid = !(amountNumber > 0) || tooMuch;

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <h3 className="text-sm font-medium">Record a payment received</h3>
      {error ? <Alert tone="error" title={error} /> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="For">
          {(props) => (
            <Select {...props} value={purpose} onChange={(e) => setPurpose(e.target.value as PaymentPurpose)}>
              <option value="RENTAL">Rental</option>
              <option value="DEPOSIT">Security deposit</option>
            </Select>
          )}
        </Field>
        <Field label="Mode">
          {(props) => (
            <Select {...props} value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)}>
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_LABEL[m]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Amount (₹)" required>
          {(props) => <Input {...props} value={amount} inputMode="decimal" onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field
          label="Still to receive (₹)"
          error={tooMuch ? `At most ${remaining} can be recorded for ${purpose === "DEPOSIT" ? "the deposit" : "the rental"}` : undefined}
        >
          {(props) => <Input {...props} value={String(remaining)} readOnly />}
        </Field>
        <Field label="Reference (UTR, cheque no.)">
          {(props) => <Input {...props} value={reference} onChange={(e) => setReference(e.target.value)} />}
        </Field>
        <Field label="Paid on" hint="Today when left empty">
          {(props) => <Input {...props} type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />}
        </Field>
        <Field label="Proof (screenshot or photo)">
          {(props) => (
            <Input {...props} type="file" accept="image/*" onChange={(e) => setProof(e.target.files?.[0] ?? null)} />
          )}
        </Field>
      </div>
      {canVerify ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={confirmNow} onChange={(e) => setConfirmNow(e.target.checked)} />
          Confirm now and issue the receipt
          <span className="text-xs text-muted-foreground">(untick to leave it waiting to be verified; it can be edited until then)</span>
        </label>
      ) : null}
      <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending || invalid}>
        {save.isPending ? <Loader2 className="animate-spin" /> : null}
        Record payment
      </Button>
    </div>
  );
}

interface DraftLine {
  label: string;
  dueOn: string;
  amount: string;
}

function ScheduleForm({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([{ label: "Advance", dueOn: "", amount: "" }]);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () =>
      saveSchedule(
        orderId,
        lines.map((l) => ({ label: l.label.trim(), dueOn: l.dueOn, amount: Number(l.amount) })),
      ),
    onSuccess: () => {
      setError(null);
      setOpen(false);
      onDone();
      toast.success("Instalments saved");
    },
    onError: (e) => setError(message(e, "Could not save the instalments.")),
  });
  const update = (index: number, patch: Partial<DraftLine>) =>
    setLines((all) => all.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  const invalid = lines.some((l) => !l.label.trim() || !l.dueOn || !(Number(l.amount) > 0));

  if (!open) {
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Set instalments
      </Button>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <h3 className="text-sm font-medium">Agreed instalments (replaces the current ones)</h3>
      {error ? <Alert tone="error" title={error} /> : null}
      {lines.map((line, i) => (
        <div key={i} className="grid gap-3 sm:grid-cols-4">
          <Field label="Name">
            {(props) => <Input {...props} value={line.label} onChange={(e) => update(i, { label: e.target.value })} />}
          </Field>
          <Field label="Due on">
            {(props) => <Input {...props} type="date" value={line.dueOn} onChange={(e) => update(i, { dueOn: e.target.value })} />}
          </Field>
          <Field label="Amount (₹)">
            {(props) => <Input {...props} inputMode="decimal" value={line.amount} onChange={(e) => update(i, { amount: e.target.value })} />}
          </Field>
          <div className="flex items-end">
            <Button size="sm" variant="outline" onClick={() => setLines((all) => all.filter((_, j) => j !== i))} disabled={lines.length === 1}>
              Remove
            </Button>
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => setLines((all) => [...all, { label: "", dueOn: "", amount: "" }])}>
          Add instalment
        </Button>
        <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending || invalid}>
          Save
        </Button>
        <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
