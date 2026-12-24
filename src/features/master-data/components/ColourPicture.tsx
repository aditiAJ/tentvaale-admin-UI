"use client";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImagePlus, Loader2, X } from "lucide-react";
import { finishKey, getProductFinish } from "@/features/master-data/api/finish";
import { uploadMedia } from "@/features/master-data/api/backend";
import { MAX_PRODUCT_IMAGE_PICK_BYTES, formatBytes } from "@/features/master-data/media";
import type { ProductView } from "@/features/master-data/types";
import { MediaThumb } from "@/features/master-data/components/MediaThumb";
import { FadeImg } from "@/components/ui/fade-img";
import { cn } from "@/lib/utils";

/** The picture of one colour of a repaint product; empty strings when it has none. */
export interface ColourPictureValue {
  imageUrl: string;
  thumbnailUrl: string;
}

/** A repaint product's colour pictures by colour, for a bundle that holds it in one of them. */
export function useColourPictures(productId: string | undefined) {
  const finish = useQuery({
    queryKey: finishKey(productId ?? ""),
    queryFn: ({ signal }) => getProductFinish(productId!, signal),
    enabled: Boolean(productId),
    retry: false,
  });
  return (colourId: string | number | undefined) => {
    const colour = colourId ? finish.data?.colours.find((c) => String(c.colourId) === String(colourId)) : undefined;
    return colour?.thumbnailUrl || colour?.imageUrl || undefined;
  };
}

/** A line's small picture: its colour's own when it has one, else the product's first. */
export function ColourThumb({ product, colourId, className }: { product: ProductView | undefined; colourId?: string; className?: string }) {
  const picture = useColourPictures(colourId ? product?.id : undefined)(colourId);
  return picture ? (
    <div className={cn("relative size-9 shrink-0 overflow-hidden rounded border border-border bg-muted", className)}>
      <FadeImg src={picture} alt="" className="size-full object-cover" />
    </div>
  ) : (
    <MediaThumb media={product?.media} className={className} />
  );
}

/**
 * One colour's own picture, as a small square you press to upload. It shows where the colour is chosen, such as a
 * bundle holding the pillar in gold. Uploaded straight away (PNG or JPEG, made smaller on the way) and kept by the
 * caller until it saves.
 */
export function ColourUpload({
  name,
  value,
  disabled,
  onChange,
}: {
  name: string;
  value: ColourPictureValue;
  disabled?: boolean;
  onChange: (value: ColourPictureValue) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = value.thumbnailUrl || value.imageUrl;

  async function pick(file: File | undefined) {
    if (!file) return;
    setProblem(null);
    if (file.type !== "image/jpeg" && file.type !== "image/png") {
      setProblem("PNG or JPEG only.");
      return;
    }
    if (file.size > MAX_PRODUCT_IMAGE_PICK_BYTES) {
      setProblem(`Over ${formatBytes(MAX_PRODUCT_IMAGE_PICK_BYTES)}.`);
      return;
    }
    setBusy(true);
    try {
      const [result] = await uploadMedia([file], "product");
      if (result?.ok && result.url) onChange({ imageUrl: result.url, thumbnailUrl: result.thumbnailUrl ?? "" });
      else setProblem(result?.error ?? "Could not store it.");
    } catch (caught) {
      setProblem(caught instanceof Error ? caught.message : "The upload failed.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        className="sr-only"
        aria-label={`Picture of ${name}`}
        onChange={(event) => void pick(event.target.files?.[0])}
      />
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => input.current?.click()}
        title={shown ? `Change the picture of ${name}` : `Upload a picture of ${name}`}
        className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-dashed border-border bg-muted text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : shown ? (
          <FadeImg src={shown} alt="" className="size-full border-0 object-cover" />
        ) : (
          <ImagePlus className="size-4" aria-hidden="true" />
        )}
      </button>
      {shown && !disabled ? (
        <button
          type="button"
          onClick={() => onChange({ imageUrl: "", thumbnailUrl: "" })}
          aria-label={`Remove the picture of ${name}`}
          title="Remove"
          className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive"
        >
          <X className="size-3" />
        </button>
      ) : null}
      {problem ? <span className="text-[11px] text-destructive">{problem}</span> : null}
    </div>
  );
}
