"use client";

import { useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { uploadMedia } from "@/features/master-data/api/backend";
import { IMAGE_TYPES } from "@/features/master-data/media";

/** The one picture of a one-time line: it is uploaded when picked, and the line keeps its address. */
export function OneTimePhoto({
  url,
  label,
  disabled,
  onChange,
  onBusy,
}: {
  url: string;
  label: string;
  disabled: boolean;
  onChange: (url: string) => void;
  /** So the form is not saved while a picture is still on its way. */
  onBusy: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File) => {
    setError(null);
    setBusy(true);
    onBusy(true);
    try {
      const [result] = await uploadMedia([file]);
      if (result?.ok && result.url) onChange(result.url);
      else setError(result?.error ?? "The picture could not be stored.");
    } finally {
      setBusy(false);
      onBusy(false);
    }
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="size-12 shrink-0 rounded border border-border bg-muted object-contain" />
        ) : null}
        <label className="flex cursor-pointer items-center gap-1 text-xs text-primary hover:underline has-disabled:cursor-default has-disabled:opacity-60">
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
          {busy ? "Uploading" : url ? "Change photo" : "Add photo"}
          <input
            type="file"
            accept={IMAGE_TYPES.join(",")}
            className="sr-only"
            aria-label={label}
            disabled={disabled || busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Cleared so the same file can be picked again after a failure.
              event.target.value = "";
              if (file) void pick(file);
            }}
          />
        </label>
        {url ? (
          <button
            type="button"
            onClick={() => onChange("")}
            disabled={disabled || busy}
            aria-label={`Remove the ${label.toLowerCase()}`}
            title="Remove photo"
            className="text-muted-foreground hover:text-destructive"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
