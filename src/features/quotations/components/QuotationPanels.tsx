"use client";

import { useQuery } from "@tanstack/react-query";
import { Fragment } from "react";
import { setsLabel } from "@/features/quotations/setRows";
import { listQuotationVersions, quotationKeys } from "@/features/quotations/api";
import { discountSuffix } from "@/features/quotations/discount";
import { paintMoney, repaintOf } from "@/features/quotations/paint";
import { IS_MOCK } from "@/services/data-source";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Every version, newest first: each one sent to the customer, and each revision made when its order was changed (ADR-022),
 * with who changed it and why. Real backend only: demo data keeps none.
 */
export function QuotationVersions({ quotationId }: { quotationId: string }) {
  const { data } = useQuery({
    queryKey: [...quotationKeys.byId(quotationId), "versions"],
    queryFn: ({ signal }) => listQuotationVersions(quotationId, signal),
    enabled: !IS_MOCK,
    retry: false,
  });
  if (!data || data.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Version history</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {[...data].reverse().map((version) => (
          <details key={version.versionNo} className="rounded-lg border border-border px-4 py-2.5 text-sm">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
              <span className="font-medium">
                Version {version.versionNo}
                {version.kind === "ORDER_REVISION" ? (
                  <span className="ml-2 font-normal text-muted-foreground">
                    order changed {formatDateTime(version.sentAt)}
                    {version.revisedBy ? ` by ${version.revisedBy}` : ""}
                    {version.orderStage ? ` (order ${version.orderStage.toLowerCase()})` : ""}
                  </span>
                ) : (
                  <span className="ml-2 font-normal text-muted-foreground">sent {formatDateTime(version.sentAt)}</span>
                )}
              </span>
              <span className="tabular font-medium">{formatMoney(version.totalAmount)}</span>
            </summary>
            <div className="mt-3 space-y-1 text-xs text-muted-foreground">
              {version.kind === "ORDER_REVISION" && version.reason ? (
                <p className="pb-1 text-foreground">Why: {version.reason}</p>
              ) : null}
              {version.lines.map((line, index) => (
                <Fragment key={index}>
                {line.miniBundle && version.lines[index - 1]?.bundleGroupId !== line.bundleGroupId ? (
                  <p className="pt-1 font-medium text-foreground">
                    Mini Bundle: {line.bundleName} · {setsLabel(line.miniBundle.sets)}
                  </p>
                ) : null}
                <p className={line.miniBundle ? "flex justify-between gap-3 pl-3" : "flex justify-between gap-3"}>
                  <span>
                    {line.productName} × {line.quantity}
                    {line.rateType === "RFT" ? " running ft" : line.rateType === "SQFT" ? " sq ft" : ""} for {line.rentalDays} day
                    {line.rentalDays === 1 ? "" : "s"}
                    {line.paint ? ` · ${line.paint.colour}, + ${paintMoney(line.paint.amount)} repaint` : ""}
                  </span>
                  <span className="tabular">{formatMoney(line.lineTotal)}</span>
                </p>
                </Fragment>
              ))}
              <p className="pt-1">
                {repaintOf(version.lines) > 0 ? `Repaint ${paintMoney(repaintOf(version.lines))} · ` : ""}
                Delivery {formatMoney(version.deliveryCharge)} · Transportation {formatMoney(version.transportationCharge)} ·
                Installation {formatMoney(version.installationCharge)} · Discount {formatMoney(version.discountAmount)}
                {discountSuffix(version.discountType, version.discountPercent)} ·
                Deposit {formatMoney(version.securityDeposit)}
              </p>
            </div>
          </details>
        ))}
      </CardContent>
    </Card>
  );
}
