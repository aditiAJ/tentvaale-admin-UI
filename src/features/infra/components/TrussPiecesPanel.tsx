import { PIECE_SOURCE_LABELS } from "@/features/infra/calcs";
import type { PieceSource, TrussPieces } from "@/features/infra/types";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";

// Own stock is filled, outside is only outlined: the theme's primary and warning colours are too close to tell apart.
const CHIP: Record<PieceSource, string> = {
  SELECTED: "border-primary bg-primary text-primary-foreground",
  OTHER: "border-border bg-muted text-foreground",
  OUTSIDE: "border-foreground/50 bg-transparent text-foreground",
  CUSTOM: "border-dashed border-foreground/50 bg-transparent text-foreground",
};

/**
 * How each pillar and run is built to its exact length: from the selected warehouse first, then the others, then
 * outside, with as few joints as that allows. Builds alike are listed once.
 */
export function TrussPiecesPanel({ pieces, caption }: { pieces: TrussPieces; caption?: string }) {
  return (
    <section className="space-y-2" aria-label="How each pillar and run is built">
      <div>
        <h3 className="text-sm font-semibold">How each pillar and run is built</h3>
        <p className="text-xs text-muted-foreground">
          {caption ? `${caption} ` : ""}
          {Number(pieces.outsideFt)} ft from outside · {Number(pieces.otherWarehousesFt)} ft from other warehouses · {pieces.pieces} pieces,{" "}
          {pieces.joints} joints
        </p>
      </div>
      <TableWrapper>
        <Table>
          <THead>
            <tr>
              <TH>Component</TH>
              <TH className="text-right">Length</TH>
              <TH className="text-right">How many</TH>
              <TH>Pieces</TH>
            </tr>
          </THead>
          <TBody>
            {pieces.builds.map((b, i) => (
              <TR key={`${b.use}-${i}`}>
                <TD className="whitespace-normal">{b.use}</TD>
                <TD className="text-right tabular-nums">{Number(b.lengthFt)} ft</TD>
                <TD className="text-right tabular-nums">{b.count}</TD>
                <TD className="whitespace-normal">
                  <span className="flex flex-wrap gap-1">
                    {b.pieces.map((p, j) => (
                      <span
                        key={j}
                        title={PIECE_SOURCE_LABELS[p.source]}
                        className={cn("rounded border px-1.5 py-0.5 text-xs tabular-nums", CHIP[p.source])}
                      >
                        {Number(p.lengthFt)} ft
                      </span>
                    ))}
                  </span>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </TableWrapper>
      <p className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        {(Object.keys(CHIP) as PieceSource[]).map((s) => (
          <span key={s} className="inline-flex items-center gap-1">
            <span className={cn("inline-block size-3 rounded border", CHIP[s])} /> {PIECE_SOURCE_LABELS[s]}
          </span>
        ))}
      </p>
    </section>
  );
}
