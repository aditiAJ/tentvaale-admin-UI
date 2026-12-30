"use client";

import { useQuery } from "@tanstack/react-query";
import { setsLabel } from "@/features/quotations/setRows";
import { Printer } from "lucide-react";
import { DOCUMENT_LABEL, billingKeys, getDocument, type DocumentBody } from "@/features/billing/api";
import { canMakeInvoicePdf, type InvoiceBody } from "@/features/billing/invoice/buildInvoiceDoc";
import { InvoicePdfView } from "@/features/billing/invoice/InvoicePdfView";
import { formatDate, statusLabel } from "@/lib/format";
import { BackButton } from "@/components/back-button";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const inr = (value: number | undefined | null) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(value);

/** An issued invoice or receipt as it prints. Nothing here can be edited: it is the stored snapshot. */
export function DocumentPage({ documentId }: { documentId: string }) {
  const doc = useQuery({
    queryKey: billingKeys.document(documentId),
    queryFn: ({ signal }) => getDocument(documentId, signal),
    enabled: documentId !== "",
  });
  // A bad or missing id still leaves a way out. Documents are opened from an order, and there is no list of them.
  const failure = (title: string) => (
    <div className="mx-auto max-w-3xl space-y-4">
      <BackButton fallback="/orders" />
      <Alert tone="error" title={title} />
    </div>
  );
  if (documentId === "") return failure("No document was chosen.");
  if (doc.isPending) return <Skeleton className="h-96" />;
  if (doc.isError) return failure("The document could not be loaded.");
  const d = doc.data;
  const b: DocumentBody = d.body;
  const s = b.seller ?? {};
  // A new invoice is shown as the PDF itself, the same file Download saves, so Print gives exactly that.
  if (d.kind === "TAX_INVOICE" && canMakeInvoicePdf({ body: b as unknown as InvoiceBody })) {
    return (
      <div className="mx-auto max-w-4xl space-y-3">
        <BackButton fallback={d.orderId ? `/orders?id=${d.orderId}` : "/quotations"} />
        {d.cancelled ? (
          <Alert tone="error" title="This invoice is cancelled. Its payment was voided; the number stays on record." />
        ) : null}
        <InvoicePdfView
          source={{ number: d.number, issuedOn: d.issuedOn, orderNumber: d.orderNumber ?? "", body: b as unknown as InvoiceBody, cancelled: d.cancelled }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <BackButton fallback={d.orderId ? `/orders?id=${d.orderId}` : "/quotations"} />
        <Button size="sm" onClick={() => window.print()}>
          <Printer /> Print
        </Button>
      </div>

      <article className="relative space-y-6 overflow-hidden rounded-lg border border-border bg-card p-8 text-sm text-card-foreground print:border-0 print:p-0">
        {d.cancelled ? (
          <>
            {/* Printed too: a cancelled document must never pass for a valid one. */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center text-7xl font-bold uppercase tracking-widest text-destructive/15 -rotate-12 select-none"
            >
              Cancelled
            </div>
            <div role="alert" className="rounded-md border border-destructive px-3 py-2 font-medium text-destructive">
              This {DOCUMENT_LABEL[d.kind].toLowerCase()} is cancelled. The payment behind it was voided and no longer counts. The number stays
              on record.
            </div>
          </>
        ) : null}
        <header className="flex items-start justify-between gap-4">
          <div>
            {s.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={s.logoUrl} alt={s.name ?? "Logo"} className="mb-2 h-14 w-auto" />
            ) : null}
            <h1 className="text-lg font-semibold">{s.name}</h1>
            <p className="text-muted-foreground">
              {[s.address, s.city, s.state, s.postalCode].filter(Boolean).join(", ")}
            </p>
            <p className="text-muted-foreground">
              {s.gstin ? `GSTIN ${s.gstin}` : ""} {s.pan ? ` · PAN ${s.pan}` : ""}
            </p>
            <p className="text-muted-foreground">{[s.phone, s.email].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="text-right">
            <h2 className="text-xl font-semibold uppercase">
              {DOCUMENT_LABEL[d.kind]}
              {d.cancelled ? " (cancelled)" : ""}
            </h2>
            <p className={d.cancelled ? "tabular line-through" : "tabular"}>{d.number}</p>
            <p className="text-muted-foreground">Dated {formatDate(d.issuedOn)}</p>
            <p className="text-muted-foreground">
              {d.orderNumber ? `Order ${d.orderNumber}` : b.quotationNumber ? `Quotation ${b.quotationNumber}` : ""}
            </p>
          </div>
        </header>

        <section>
          <h3 className="text-xs font-medium uppercase text-muted-foreground">Billed to</h3>
          <p className="font-medium">{b.buyer?.name}</p>
          <p className="text-muted-foreground">
            {[b.buyer?.email, b.buyer?.phone, b.buyer?.state].filter(Boolean).join(" · ")}
            {b.buyer?.gstin ? ` · GSTIN ${b.buyer.gstin}` : ""}
          </p>
          {b.eventDate ? <p className="text-muted-foreground">Event date {formatDate(b.eventDate)}</p> : null}
        </section>

        {b.lines ? (
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                <th className="py-2">Item</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Days</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {b.lines.map((l, i) => (
                <tr key={i} className="border-b border-border">
                  <td className="py-2">
                    {l.description}
                    {l.contents ? <span className="block text-xs text-muted-foreground">Includes {l.contents}</span> : null}
                    {l.remark ? <span className="block text-xs italic text-muted-foreground">{l.remark}</span> : null}
                  </td>
                  <td className="tabular py-2 text-right">{l.unit === "Set" ? setsLabel(l.quantity) : l.quantity}</td>
                  <td className="tabular py-2 text-right">{l.days}</td>
                  <td className="tabular py-2 text-right">{inr(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}

        {b.payment ? (
          <section className="space-y-1">
            <p>
              Received with thanks {inr(b.payment.amount)} on {formatDate(b.payment.paidOn)} by {b.payment.mode.replace("_", " ").toLowerCase()}
              {b.payment.reference ? `, reference ${b.payment.reference}` : ""}
              {b.payment.purpose === "DEPOSIT" ? " (security deposit)" : ""}.
            </p>
            <p className="text-muted-foreground">
              Order total {inr(b.orderTotal)} · received to date {inr(b.receivedToDate)} · balance {inr(b.balanceAfter)}
            </p>
          </section>
        ) : null}

        {b.tax || b.total != null ? (
          <dl className="ml-auto w-72 space-y-1">
            <Row label="Items" value={inr(b.itemsTotal)} show={b.itemsTotal != null} />
            <Row label="Discounts" value={`− ${inr(b.discounts)}`} show={!!b.discounts} />
            {b.tax?.chargesTaxed ? (
              <>
                <Row label="Repaint charges" value={inr(b.repaintCharges)} show={!!b.repaintCharges} />
                <Row label="Delivery, transportation & installation" value={inr(b.delivery)} show={!!b.delivery} />
              </>
            ) : null}
            <Row label="Taxable amount" value={inr((b.tax?.taxableAmount ?? 0) + (b.tax?.taxableCharges ?? 0))} show={!!b.tax} />
            <Row label={`CGST (${b.tax ? b.tax.rate / 2 : 0}%)`} value={inr(b.tax?.cgst)} show={!!b.tax && b.tax.intraState} />
            <Row label={`SGST (${b.tax ? b.tax.rate / 2 : 0}%)`} value={inr(b.tax?.sgst)} show={!!b.tax && b.tax.intraState} />
            <Row label={`IGST (${b.tax?.rate ?? 0}%)`} value={inr(b.tax?.igst)} show={!!b.tax && !b.tax.intraState} />
            {b.tax?.chargesTaxed ? null : (
              <>
                <Row label="Repaint charges (no GST)" value={inr(b.repaintCharges)} show={!!b.repaintCharges} />
                <Row label="Delivery" value={inr(b.delivery)} show={!!b.delivery} />
              </>
            )}
            <Row label="Total" value={inr(b.total)} strong show />
            <Row label="Credit notes applied" value={`− ${inr(b.creditNotesApplied)}`} show={!!b.creditNotesApplied} />
            <Row label="Received" value={`− ${inr(b.rentalReceived)}`} show={b.rentalReceived != null} />
            <Row label="Balance due" value={inr(b.balanceDue)} strong show={b.balanceDue != null} />
            <Row label="Refundable security deposit (not taxed)" value={inr(b.securityDeposit)} show={!!b.securityDeposit} />
          </dl>
        ) : null}

        {b.paymentsReceived && b.paymentsReceived.length > 0 ? (
          <section>
            <h3 className="mb-1 text-xs font-medium uppercase text-muted-foreground">Payments received</h3>
            <ul className="space-y-0.5">
              {b.paymentsReceived.map((p, i) => (
                <li key={i} className="flex justify-between">
                  <span>
                    {formatDate(p.paidOn)} · {p.mode.replace("_", " ").toLowerCase()} {p.receiptNumber ? `· ${p.receiptNumber}` : ""}
                  </span>
                  <span className="tabular">{inr(p.amount)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {b.deposit ? (
          <p className="text-muted-foreground">
            Security deposit: held {inr(b.deposit.held)}, refunded {inr(b.deposit.refunded)}, kept {inr(b.deposit.forfeited)} ({statusLabel(b.deposit.status).toLowerCase()}).
          </p>
        ) : null}

        <footer className="flex items-end justify-between gap-4 border-t border-border pt-4">
          <div className="text-muted-foreground">
            {s.bankName ? (
              <>
                <p className="font-medium text-foreground">Pay by bank transfer</p>
                <p>
                  {s.bankName} · A/c {s.bankAccount} · IFSC {s.bankIfsc}
                </p>
              </>
            ) : null}
            {s.upiId ? <p>UPI {s.upiId}</p> : null}
          </div>
          <div className="text-right">
            {s.signatureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={s.signatureUrl} alt="Signature" className="ml-auto mb-1 h-12 w-auto" />
            ) : null}
            <p className="text-muted-foreground">Authorised signatory</p>
          </div>
        </footer>
      </article>
    </div>
  );
}

function Row({ label, value, strong, show }: { label: string; value: string; strong?: boolean; show: boolean }) {
  if (!show) return null;
  return (
    <div className={strong ? "flex justify-between border-t border-border pt-1 font-semibold" : "flex justify-between"}>
      <dt>{label}</dt>
      <dd className="tabular">{value}</dd>
    </div>
  );
}
