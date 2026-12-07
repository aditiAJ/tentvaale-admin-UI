"use client";

import { useState } from "react";
import { FadeImg } from "@/components/ui/fade-img";
import { FALLBACK_IMAGE } from "@/features/master-data/types";
import { cn } from "@/lib/utils";

/** The small picture of one SKU. Sized by `className`; a missing or broken picture shows the placeholder. */
export function SkuThumb({ src, className }: { src: string | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span className={cn("relative block size-10 shrink-0 overflow-hidden rounded-md border border-border bg-muted", className)}>
      <FadeImg
        src={src && src !== failed ? src : FALLBACK_IMAGE}
        loading="lazy"
        className="size-full object-cover"
        onError={() => setFailed(src)}
      />
    </span>
  );
}
