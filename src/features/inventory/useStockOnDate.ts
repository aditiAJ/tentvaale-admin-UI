import { useQuery } from "@tanstack/react-query";
import { checkDateAvailability } from "@/features/inventory/api";
import type { DateStockResult } from "@/features/inventory/types";

/** The most lines the server checks in one request. */
const MAX_LINES = 200;
/** How long the date or the number of days must rest before the stock is asked for. */
const PAUSE_MS = 300;

/** The days being asked about: from `date` (yyyy-MM-dd) for `days` days. */
export interface StockPeriod {
  date: string;
  days: number;
}

export interface StockItem {
  productId: string;
  variantId?: string;
}

/** A result's key: the variant where one was asked about, otherwise the product. */
export const stockItemKey = (item: StockItem) => (item.variantId ? `v${item.variantId}` : `p${item.productId}`);

/**
 * What is owned, booked and free on the days of `period`, for each item. Nothing is asked for without a period. Lines of
 * one request compete for the same stock, so a product may be sent whole or by variant, never both together. While a new
 * answer is on its way there is no result, rather than the figures of another date.
 */
export function useStockOnDate(period: StockPeriod | null, items: StockItem[]) {
  const asked = items.slice(0, MAX_LINES);
  const query = useQuery({
    // Under "inventory", as the quotation's stock column is, so a dispatch, a return or a moved event date refreshes it.
    queryKey: ["inventory", "date-stock", "availability", period, asked.map(stockItemKey)],
    queryFn: async ({ signal }) => {
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      signal.throwIfAborted();
      return checkDateAvailability(
        {
          eventDate: period?.date,
          lines: asked.map((item) => ({ ...item, key: stockItemKey(item), quantity: 1, rentalDays: period?.days ?? 1 })),
        },
        signal,
      );
    },
    enabled: period !== null && asked.length > 0,
    staleTime: 15_000,
    retry: false,
  });
  return {
    results: new Map<string, DateStockResult>((query.data ?? []).map((result) => [result.key, result])),
    failed: query.isError,
    refetch: query.refetch,
  };
}

const dayFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function dayLabel(iso: string): string {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : dayFormat.format(date);
}

/** "20 Nov 2026", or "20 Nov 2026 – 22 Nov 2026" for several days. */
export function daysLabel(from: string, to: string): string {
  return from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`;
}

export function periodLabel({ date, days }: StockPeriod): string {
  const end = new Date(`${date}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + days - 1);
  return daysLabel(date, end.toISOString().slice(0, 10));
}
