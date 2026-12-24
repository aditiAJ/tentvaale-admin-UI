import { trussGeometry } from "@/features/infra/calcs";
import type { TrussLayout } from "@/features/infra/types";

/** A truss mandap from above, to scale: its pillars, runs, and centre pole or box. */
export function TrussDrawing({
  layout,
  boxLengthFt,
  boxWidthFt,
}: {
  layout: TrussLayout;
  boxLengthFt?: number | null;
  boxWidthFt?: number | null;
}) {
  const box = { width: 360, height: 240, pad: 18 };
  const alongL = layout.supportsAlongLength.map(Number);
  const alongW = layout.supportsAlongWidth.map(Number);
  const g = trussGeometry(alongL, alongW, layout.style === "LEHARIYA", { kind: layout.centre, lengthFt: boxLengthFt, widthFt: boxWidthFt }, box);
  const L = alongL[alongL.length - 1];
  const W = alongW[alongW.length - 1];
  return (
    <figure className="rounded-md border border-border bg-muted/30 p-2">
      <svg
        viewBox={`0 0 ${box.width} ${box.height}`}
        className="mx-auto h-auto w-full max-w-xl"
        role="img"
        aria-label={`Plan: ${L} × ${W} ft, ${layout.pillars} pillars${layout.centre === "NONE" ? "" : layout.centre === "POLE" ? ", centre pole" : ", centre box"}`}
      >
        {g.runs.map((r, i) => (
          <line key={`r${i}`} x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} stroke="var(--primary)" strokeOpacity={0.55} strokeWidth={3} />
        ))}
        {g.centreBox ? (
          <rect
            x={g.centreBox.x}
            y={g.centreBox.y}
            width={g.centreBox.width}
            height={g.centreBox.height}
            fill="color-mix(in srgb, var(--primary) 15%, transparent)"
            stroke="var(--primary)"
            strokeWidth={2}
          />
        ) : null}
        {g.pillars.map((p, i) => (
          <rect key={`p${i}`} x={p.x - 4} y={p.y - 4} width={8} height={8} fill="var(--foreground)" fillOpacity={0.75} />
        ))}
        {g.pole ? <circle cx={g.pole.x} cy={g.pole.y} r={5} fill="var(--primary)" /> : null}
        <text x={g.frame.x + g.frame.width / 2} y={box.height - 3} textAnchor="middle" className="fill-muted-foreground text-[11px]">
          {L} ft
        </text>
        <text
          x={8}
          y={g.frame.y + g.frame.height / 2}
          textAnchor="middle"
          transform={`rotate(-90 8 ${g.frame.y + g.frame.height / 2})`}
          className="fill-muted-foreground text-[11px]"
        >
          {W} ft
        </text>
      </svg>
      <figcaption className="mt-1 text-center text-xs text-muted-foreground">
        Squares are pillars, lines are truss runs{layout.style === "LEHARIYA" ? ", round the edge only" : ""}.
      </figcaption>
    </figure>
  );
}
