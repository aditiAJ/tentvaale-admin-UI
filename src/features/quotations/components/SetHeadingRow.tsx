import { useCan } from "@/features/auth";
import { formatMoney } from "@/lib/money";
import { setFigures, setsLabel } from "@/features/quotations/setRows";
import { CustomerNote } from "@/features/quotations/components/MiniBundleSetRows";
import { TD, TR } from "@/components/ui/table";

/**
 * The heading over the items of a Mini Bundle's sets on a staff screen: what the customer sees as one line, with the
 * items, which staff may see priced, listed under it.
 */
export function SetHeadingRow({
  name,
  sets,
  days,
  discountPercent,
  lineTotals,
  before,
  between,
  after = 0,
  stock,
  note,
}: {
  /** What the customer asked about the set. */
  note?: string | null;
  name: string;
  sets: number;
  days: number;
  discountPercent?: number | null;
  /** The totals of the group's lines, before the set's discount. */
  lineTotals: number[];
  /** Empty columns to the left of the text. */
  before: number;
  /** Columns the text spans, up to the amount. */
  between: number;
  /** Empty columns to the right of the amount. */
  after?: number;
  /** The set's stock status, put in the column after the amount. */
  stock?: React.ReactNode;
}) {
  const seesMoney = useCan("FINANCIALS_VIEW");
  const { total, ratePerSetDay } = setFigures(lineTotals, sets, days);
  const money = (amount: number) => formatMoney({ amount, currency: "INR" });
  return (
    <TR className="bg-muted/40">
      {before ? <TD colSpan={before} /> : null}
      <TD colSpan={between}>
        <span className="font-medium">Mini Bundle: {name}</span>
        <span className="block text-xs text-muted-foreground">
          {setsLabel(sets)} · {days} {days === 1 ? "day" : "days"}
          {seesMoney ? ` · ${money(ratePerSetDay)} per set per day` : ""}
          {seesMoney && discountPercent ? ` · ${Number(discountPercent)}% off the set` : ""}
        </span>
        {note ? <CustomerNote note={note} /> : null}
      </TD>
      <TD className="tabular text-right">
        {seesMoney ? (
          <>
            <span className="font-medium">{money(total)}</span>
            <span className="block text-xs text-muted-foreground">set total</span>
          </>
        ) : null}
      </TD>
      {after ? <TD colSpan={after}>{stock}</TD> : null}
    </TR>
  );
}
