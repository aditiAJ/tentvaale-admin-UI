"use client";

import { useQuery } from "@tanstack/react-query";
import { finishKey, getProductFinish } from "@/features/master-data/api/finish";
import { Select } from "@/components/ui/input";

/**
 * The colour a repaint product has in a bundle or mini bundle (repaint refinement): one of its palette, which the
 * customer may change when adding the set. Shows nothing for a product sold in one colour.
 */
export function SetColourSelect({
  productId,
  value,
  label,
  disabled,
  onChange,
  className,
}: {
  productId: string;
  value: string;
  label: string;
  disabled?: boolean;
  onChange: (colourId: string) => void;
  className?: string;
}) {
  const finish = useQuery({
    queryKey: finishKey(productId),
    queryFn: ({ signal }) => getProductFinish(productId, signal),
    retry: false,
  });
  if (finish.data?.finishMode !== "PAINTABLE") return null;
  return (
    <Select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={`Colour of ${label} in this set`}
      aria-invalid={!value}
      disabled={disabled}
      className={className ?? "h-8 text-xs"}
    >
      <option value="">Choose its colour</option>
      {finish.data.colours.map((colour) => (
        <option key={colour.colourId} value={colour.colourId}>
          {colour.name}
        </option>
      ))}
    </Select>
  );
}
