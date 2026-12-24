import { mandapGeometry } from "@/features/infra/calcs";
import type { MandapLayout } from "@/features/infra/types";

/**
 * A simple top view of a plain mandap: the beams as lines, the pillars as dots (edge pillars, which carry the
 * cross-supports, filled), with the length across and the width down.
 */
export function MandapDrawing({ layout, lengthFt, widthFt }: { layout: MandapLayout; lengthFt: number; widthFt: number }) {
  const box = { width: 340, height: 230, pad: 34 };
  const g = mandapGeometry(layout.baysAlongLength, layout.baysAlongWidth, layout.spanAlongLength, layout.spanAlongWidth, box);
  const bay = Math.min(g.frame.width / Math.max(layout.baysAlongLength, 1), g.frame.height / Math.max(layout.baysAlongWidth, 1));
  const r = Math.max(2.5, Math.min(5, bay / 6));
  return (
    <figure className="rounded-md border border-border bg-muted/30 p-2">
      <svg
        viewBox={`0 0 ${box.width} ${box.height}`}
        className="mx-auto h-auto w-full max-w-xl"
        role="img"
        aria-label={`Top view: ${lengthFt} by ${widthFt} ft, ${layout.baysAlongLength} by ${layout.baysAlongWidth} bays, ${layout.pillars} pillars`}
      >
        {g.beams.map((b, i) => (
          <line key={i} x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="currentColor" strokeOpacity={0.45} strokeWidth={1.5} />
        ))}
        {g.pillars.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={r}
            fill={p.edge ? "var(--primary)" : "var(--background)"}
            stroke="var(--primary)"
            strokeWidth={1.5}
          />
        ))}
        <text x={g.frame.x + g.frame.width / 2} y={g.frame.y - 12} textAnchor="middle" className="fill-muted-foreground text-[11px]">
          {lengthFt} ft · {layout.spanAlongLength} ft spans
        </text>
        <text
          x={g.frame.x - 12}
          y={g.frame.y + g.frame.height / 2}
          textAnchor="middle"
          transform={`rotate(-90 ${g.frame.x - 12} ${g.frame.y + g.frame.height / 2})`}
          className="fill-muted-foreground text-[11px]"
        >
          {widthFt} ft · {layout.spanAlongWidth} ft spans
        </text>
      </svg>
      <figcaption className="mt-1 text-center text-xs text-muted-foreground">
        Filled dots are edge pillars; each edge pillar takes cross-supports.
      </figcaption>
    </figure>
  );
}
