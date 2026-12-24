import { sizeText, stageGeometry } from "@/features/infra/calcs";
import type { StageLayout } from "@/features/infra/types";

const FILL: Record<string, string> = {
  "4x8": "color-mix(in srgb, var(--primary) 28%, transparent)",
  "4x4": "color-mix(in srgb, var(--primary) 12%, transparent)",
  "3x6": "color-mix(in srgb, var(--primary) 20%, transparent)",
};

/** A simple top view of a stage, to scale: each platform outlined, and the shared supports as dots. */
export function StageDrawing({ layout, lengthFt, widthFt }: { layout: StageLayout; lengthFt: number; widthFt: number }) {
  const box = { width: 340, height: 230, pad: 30 };
  const g = stageGeometry(layout.tiles, lengthFt, widthFt, { alongLength: layout.legStepAlongLength, alongWidth: layout.legStepAlongWidth }, box);
  const sizes = Object.keys(layout.platformCounts);
  return (
    <figure className="rounded-md border border-border bg-muted/30 p-2">
      <svg
        viewBox={`0 0 ${box.width} ${box.height}`}
        className="mx-auto h-auto w-full max-w-xl"
        role="img"
        aria-label={`Top view: ${lengthFt} by ${widthFt} ft stage, ${layout.platforms} platforms`}
      >
        {g.rects.map((r, i) => (
          <rect key={i} x={r.x} y={r.y} width={r.width} height={r.height} fill={FILL[r.size] ?? "transparent"} stroke="var(--primary)" strokeWidth={1} />
        ))}
        {g.supports.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={2.5} fill="var(--foreground)" />
        ))}
        <text x={g.frame.x + g.frame.width / 2} y={g.frame.y - 10} textAnchor="middle" className="fill-muted-foreground text-[11px]">
          {lengthFt} ft
        </text>
        <text
          x={g.frame.x - 10}
          y={g.frame.y + g.frame.height / 2}
          textAnchor="middle"
          transform={`rotate(-90 ${g.frame.x - 10} ${g.frame.y + g.frame.height / 2})`}
          className="fill-muted-foreground text-[11px]"
        >
          {widthFt} ft
        </text>
      </svg>
      <figcaption className="mt-1 text-center text-xs text-muted-foreground">
        {sizes.map(sizeText).join(" and ")} platforms
        {g.supports.length ? "; dots are the shared supports" : "; each platform stands on its own supports"}.
      </figcaption>
    </figure>
  );
}
