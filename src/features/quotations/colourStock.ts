import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/services/api-client";
import { IS_MOCK } from "@/services/data-source";

/**
 * Free units of each colour of a paintable product on a line's days (repaint refinement), for planning which colours to
 * paint over. Advice only: it never stops a quotation from being saved.
 */

export interface ColourStockLine {
  key: string;
  productId: string;
  colourId: string;
  quantity: number;
  rentalDays: number;
  /** yyyy-MM-dd. A line that serves a function starts on that day instead of the event date. */
  functionDate?: string;
  /** The line's own plan, so later lines see what it takes. */
  plan?: { colourId: number; quantity: number }[];
}

export interface ColourFree {
  colourId: number;
  name: string;
  owned: number;
  /** The most other orders hold on any one of the line's days. */
  held: number;
  free: number;
}

export interface ColourStockResult {
  key: string;
  /** False when neither the line nor the quotation has a date to check. */
  dated: boolean;
  colours: ColourFree[];
}

const PAUSE_MS = 400;

export function useColourStock({
  eventDate,
  excludeQuotationId,
  lines,
}: {
  eventDate?: string;
  excludeQuotationId?: string;
  lines: ColourStockLine[];
}): Map<string, ColourStockResult> {
  const request = JSON.stringify({ eventDate, excludeQuotationId, lines });
  const query = useQuery({
    queryKey: ["inventory", "colour-stock", request],
    queryFn: async ({ signal }) => {
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      if (signal.aborted) return [];
      const body = JSON.parse(request) as { eventDate?: string; excludeQuotationId?: string; lines: ColourStockLine[] };
      return apiFetch<ColourStockResult[]>("/admin/inventory/colour-availability", {
        method: "POST",
        signal,
        body: {
          eventDate: body.eventDate || undefined,
          excludeQuotationId: body.excludeQuotationId || undefined,
          lines: body.lines.map((line) => ({
            key: line.key,
            productId: Number(line.productId),
            colourId: Number(line.colourId),
            quantity: line.quantity,
            rentalDays: line.rentalDays,
            functionDate: line.functionDate || undefined,
            plan: line.plan,
          })),
        },
      });
    },
    enabled: !IS_MOCK && lines.length > 0,
    placeholderData: keepPreviousData,
    retry: false,
  });
  return new Map((query.data ?? []).map((result) => [result.key, result]));
}
