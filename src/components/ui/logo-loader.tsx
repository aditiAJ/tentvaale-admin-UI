import { LOGO_DATA_URI } from "@/lib/logo-data";
import { cn } from "@/lib/utils";

/** The page-level loading state: the Tentvaale mark, still, over a thin moving bar (`.logo-loader-bar` in globals.css). */
export function LogoLoader({ label = "Loading", className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cn("flex min-h-dvh flex-col items-center justify-center gap-5", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the mark, inlined so it is whole from the first paint */}
      <img src={LOGO_DATA_URI} alt="" className="size-24 object-contain" />
      <span aria-hidden="true" className="logo-loader-bar" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
