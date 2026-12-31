import { rangeLabel, stockTotals } from "@/features/infra/calcs";
import type { StockResult } from "@/features/infra/types";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/**
 * A requirement against stock: for each line, how many are needed, how many the selected warehouse gives, how many the
 * other warehouses give (or could, when they are not being used), and how many must come from outside.
 */
export function StockTable({ stock, caption }: { stock: StockResult; caption?: string }) {
  const totals = stockTotals(stock.lines);
  const withFabric = stock.lines.some((line) => line.itemType === "FABRIC");
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {caption ? `${caption} ` : ""}Stock held from {rangeLabel(stock.windowStart, stock.windowEnd)} ({stock.daysBefore} day
        {stock.daysBefore === 1 ? "" : "s"} before, {stock.daysAfter} after the event) · {stock.warehouseName}
        {stock.useOtherWarehouses ? " first, then other warehouses" : " only"}
      </p>
      <TableWrapper>
        <Table>
          <THead>
            <tr>
              <TH>Item</TH>
              <TH className="text-right">Required</TH>
              <TH className="text-right">{stock.warehouseName}</TH>
              <TH className="text-right">Other warehouses</TH>
              <TH className="text-right">To outsource</TH>
            </tr>
          </THead>
          <TBody>
            {stock.lines.map((line) => {
              // A ceiling is only a count: what is checked is its fabric, on a line of its own.
              const counted = line.itemType === "CEILING";
              const none = <span className="font-normal text-muted-foreground">—</span>;
              return (
              <TR key={line.key}>
                <TD className="whitespace-normal">
                  <div className="font-medium">{line.sizeLabel ?? line.key}</div>
                  {line.structuralUse ? <div className="text-xs text-muted-foreground">{line.structuralUse}</div> : null}
                  {line.note ? <div className={cn("text-xs", counted ? "text-muted-foreground" : "text-[var(--warning)]")}>{line.note}</div> : null}
                </TD>
                <TD className="text-right tabular-nums">{line.required}</TD>
                <TD className="text-right tabular-nums">{counted ? none : line.fromSelectedWarehouse}</TD>
                <TD className="text-right tabular-nums">
                  {counted ? (
                    none
                  ) : stock.useOtherWarehouses ? (
                    line.fromOtherWarehouses
                  ) : line.availableToTransfer > 0 ? (
                    <span className="text-xs text-muted-foreground">{line.availableToTransfer} available to transfer</span>
                  ) : (
                    0
                  )}
                </TD>
                <TD className={cn("text-right font-medium tabular-nums", line.toOutsource > 0 && "text-[var(--warning)]")}>
                  {counted ? none : line.toOutsource}
                </TD>
              </TR>
              );
            })}
            <TR>
              <TD className="font-medium">{withFabric ? "Total pieces" : "Total"}</TD>
              <TD className="text-right font-medium tabular-nums">{totals.required}</TD>
              <TD className="text-right font-medium tabular-nums">{totals.selected}</TD>
              <TD className="text-right font-medium tabular-nums">{totals.others}</TD>
              <TD className={cn("text-right font-semibold tabular-nums", totals.outside > 0 && "text-[var(--warning)]")}>{totals.outside}</TD>
            </TR>
          </TBody>
        </Table>
      </TableWrapper>
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        {stock.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </div>
  );
}
