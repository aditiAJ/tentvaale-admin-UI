"use client";

import Link from "next/link";
import { useQueries } from "@tanstack/react-query";
import { PaintBucket } from "lucide-react";
import { finishKey, getProductFinish } from "@/features/master-data/api/finish";
import type { QuotationView } from "@/features/quotations/types";
import { useCan } from "@/features/auth";
import { IS_MOCK } from "@/services/data-source";
import { buttonVariants } from "@/components/ui/button";
import { formatCount } from "@/components/ui/stat";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/**
 * Says which colours of this quotation are short of stock, with a button to that product's repaint window. Worked out
 * from the stock as it is now, so it goes away once the colour counts are updated.
 */
export function RepaintNotice({ quotation: q }: { quotation: QuotationView }) {
  const canOpen = useCan("PRODUCT_VIEW");
  const over = q.status === "REJECTED" || q.status === "EXPIRED" || Boolean(q.eventDate && q.eventDate < today());

  // Lines of one product and colour share its units; lines of different functions on different days reuse them.
  const asked = new Map<string, { productId: string; name: string; colourId: number; colour: string; byDay: Map<string, number> }>();
  for (const line of over ? [] : q.lines) {
    if (!line.paint || !line.productId) continue;
    const key = `${line.productId}:${line.paint.colourId}`;
    const entry = asked.get(key) ?? { productId: line.productId, name: line.productName, colourId: line.paint.colourId, colour: line.paint.colour, byDay: new Map<string, number>() };
    const day = line.functionDate ?? q.eventDate ?? "";
    entry.byDay.set(day, (entry.byDay.get(day) ?? 0) + line.quantity);
    asked.set(key, entry);
  }

  const productIds = [...new Set([...asked.values()].map((a) => a.productId))];
  const finishes = useQueries({
    queries: productIds.map((productId) => ({
      queryKey: finishKey(productId),
      queryFn: ({ signal }: { signal: AbortSignal }) => getProductFinish(productId, signal),
      enabled: !IS_MOCK,
      staleTime: 0,
    })),
  });

  // ponytail: counts every unit of the colour the warehouses own, as the shop's charge does; units other orders hold on
  // the dates are not taken off (the colour plan on the quotation form shows those).
  const short = [...asked.values()].flatMap((a) => {
    const finish = finishes[productIds.indexOf(a.productId)]?.data;
    if (!finish || finish.finishMode !== "PAINTABLE") return [];
    const have = finish.warehouses
      .filter((w) => w.active)
      .reduce((sum, w) => sum + (w.colours.find((c) => c.colourId === a.colourId)?.quantity ?? 0), 0);
    const quantity = Math.max(...a.byDay.values());
    return quantity > have ? [{ ...a, quantity, have }] : [];
  });
  if (short.length === 0) return null;

  return (
    <section
      aria-label="Repaint needed"
      className="space-y-3 rounded-lg border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] p-4"
    >
      <div className="flex items-center gap-2">
        <PaintBucket className="size-4 text-[var(--warning)]" />
        <h3 className="text-sm font-semibold">Repaint needed. Update the stock once painted.</h3>
      </div>
      <ul className="space-y-2">
        {short.map((s) => (
          <li key={`${s.productId}:${s.colourId}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm">
            <span>
              <strong>{s.name}</strong> · {formatCount(s.quantity)} {s.colour} asked, {formatCount(s.have)} in stock.{" "}
              <strong className="text-[var(--warning)]">Repaint {formatCount(s.quantity - s.have)}.</strong>
            </span>
            {canOpen ? (
              <Link
                href={`/master-data/products?repaint=${encodeURIComponent(s.productId)}&colour=${s.colourId}&need=${s.quantity}`}
                className={buttonVariants({ size: "sm" })}
              >
                <PaintBucket />
                Update stock
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
