import { panellingGeometry } from "@/features/infra/calcs";
import type { PanellingLayout } from "@/features/infra/types";

/** A panelling run from the side, to scale: one row of beams with its overlapping joints, and the pillars. */
export function PanellingDrawing({ layout }: { layout: PanellingLayout }) {
  const box = { width: 360, height: 120, pad: 16 };
  const beams = [...Array(layout.beams20PerRow).fill(20), ...Array(layout.beams15PerRow).fill(15)] as number[];
  const g = panellingGeometry(Number(layout.runFt), beams, Number(layout.overlapFt), layout.pillars, box);
  return (
    <figure className="rounded-md border border-border bg-muted/30 p-2">
      <svg
        viewBox={`0 0 ${box.width} ${box.height}`}
        className="mx-auto h-auto w-full max-w-3xl"
        role="img"
        aria-label={`Side view: ${Number(layout.runFt)} ft run, ${layout.beamsPerRow} beams a row, ${layout.pillars} pillars`}
      >
        {g.posts.map((p, i) => (
          <line key={`p${i}`} x1={p.x} y1={p.top} x2={p.x} y2={p.bottom} stroke="var(--foreground)" strokeOpacity={0.6} strokeWidth={2} />
        ))}
        {g.bars.map((b, i) => (
          <rect
            key={`b${i}`}
            x={b.x}
            y={b.y}
            width={b.width}
            height={b.height}
            fill={b.length === 20 ? "color-mix(in srgb, var(--primary) 45%, transparent)" : "color-mix(in srgb, var(--primary) 22%, transparent)"}
            stroke="var(--primary)"
            strokeWidth={1}
          />
        ))}
        <line x1={g.run.x} y1={g.run.y} x2={g.run.x + g.run.width} y2={g.run.y} stroke="currentColor" strokeOpacity={0.35} />
        <text x={g.run.x + g.run.width / 2} y={box.height - 6} textAnchor="middle" className="fill-muted-foreground text-[11px]">
          {Number(layout.runFt)} ft run
        </text>
      </svg>
      <figcaption className="mt-1 text-center text-xs text-muted-foreground">
        One row of beams, darker for 20 ft; every other beam drawn lower so the joints show.
      </figcaption>
    </figure>
  );
}
