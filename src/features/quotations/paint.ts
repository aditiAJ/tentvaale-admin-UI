import { formatMoney } from "@/lib/money";

/** A paintable line's colour and repaint charge as it was priced (ADR-019): amount is rate × quantity, not per day. */
export interface LinePaint {
  colourId: number;
  colour: string;
  hex?: string | null;
  rate: number;
  amount: number;
}

export const paintMoney = (amount: number) => formatMoney({ amount, currency: "INR" });

/** The words a customer is told wherever a repaint charge appears; the same sentence as the storefront's. */
export function repaintMessage(rate: number): string {
  return `Repaint charge ${paintMoney(rate).replace(/\.00$/, "")} per unit. Waived if it is already in your chosen colour on the event day.`;
}

/** The repaint charges of these lines together. */
export const repaintOf = (lines: { paint?: LinePaint | null }[]) => lines.reduce((sum, line) => sum + Number(line.paint?.amount ?? 0), 0);
