"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, ImageOff } from "lucide-react";
import type { MiniBundleImage } from "@/features/master-data/api/miniBundles";
import { FadeImg } from "@/components/ui/fade-img";
import { cn } from "@/lib/utils";

/**
 * The picture frame of a Mini Bundle card. Every frame has the same shape whatever the picture's own: the picture is
 * laid inside it, never sizing it, and is shown whole, neither stretched nor cut. What it does not cover is filled by a
 * blurred copy of itself. With more than one picture, arrows page through them.
 */
export function MiniBundleCover({
  images,
  alt,
  dimmed = false,
  className,
}: {
  images: MiniBundleImage[];
  alt: string;
  dimmed?: boolean;
  className?: string;
}) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const many = images.length > 1;
  const current = images.length ? index % images.length : 0;
  const image = images[current];
  const broken = Boolean(image) && failed.has(image.url);
  const url = image && !broken ? image.url : null;
  const go = (step: number) => setIndex((current + step + images.length) % images.length);

  const arrow =
    "absolute top-1/2 z-10 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white outline-none transition-opacity hover:bg-black/75 focus-visible:ring-2 focus-visible:ring-ring sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100";

  return (
    <div className={cn("group relative aspect-[4/3] w-full shrink-0 overflow-hidden bg-muted", className)}>
      {url ? (
        <div className={cn("absolute inset-0", dimmed && "opacity-50 grayscale")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a storage address, which next/image has nothing to optimise */}
          <img src={url} alt="" aria-hidden="true" className="absolute inset-0 size-full scale-110 object-cover opacity-45 blur-2xl" />
          <FadeImg
            src={url}
            alt={image.altText ?? alt}
            loading="lazy"
            className="absolute inset-0 size-full object-contain"
            onError={() => setFailed((set) => new Set(set).add(image.url))}
          />
        </div>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-muted-foreground">
          <ImageOff className="size-7" aria-hidden="true" />
          <span className="px-3 text-center text-xs">
            {broken ? "The picture could not be loaded. Add a new one in Edit." : "No picture yet"}
          </span>
        </div>
      )}
      {many ? (
        <>
          <button type="button" className={cn(arrow, "left-2")} onClick={() => go(-1)} aria-label={`Previous picture of ${alt}`}>
            <ChevronLeft className="size-5" />
          </button>
          <button type="button" className={cn(arrow, "right-2")} onClick={() => go(1)} aria-label={`Next picture of ${alt}`}>
            <ChevronRight className="size-5" />
          </button>
          <div className="absolute inset-x-0 bottom-2 flex justify-center gap-1.5" aria-hidden="true">
            {images.map((item, dot) => (
              <span key={item.url} className={cn("size-1.5 rounded-full bg-white/60 shadow", dot === current && "w-4 bg-white")} />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
