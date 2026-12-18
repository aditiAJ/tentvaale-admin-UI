import type { OrderView } from "@/features/orders/types";
import type { MovementDirection, StockMovementView } from "@/features/inventory/types";

export interface ProductFulfilment {
  ordered: number;
  dispatched: number;
  returned: number;
}

/** Goods still out from one warehouse, per product and variant. */
export interface OutstandingStock {
  warehouseId: string;
  productId: string;
  variantId: string | null;
  colourId: string | null;
  quantity: number;
}

export interface OrderFulfilment {
  byProduct: Map<string, ProductFulfilment>;
  /** Paintable items again, per `productId|colourId`. */
  byColour: Map<string, ProductFulfilment>;
  outstanding: OutstandingStock[];
  leftToDispatch: number;
  stillOut: number;
}

/**
 * Where an order's goods are, worked out from its movements the same way the
 * store checks a new one: dispatched against what was ordered per product,
 * and what is still out per warehouse + product + variant.
 */
export function orderFulfilment(order: OrderView, movements: StockMovementView[]): OrderFulfilment {
  const byProduct = new Map<string, ProductFulfilment>();
  const byColour = new Map<string, ProductFulfilment>();
  for (const line of order.lines) {
    // A one-time line has no product and no stock: nothing to dispatch or take back.
    if (!line.productId) continue;
    const entry = byProduct.get(line.productId) ?? { ordered: 0, dispatched: 0, returned: 0 };
    entry.ordered += line.quantity;
    byProduct.set(line.productId, entry);
    if (line.paint) {
      const key = `${line.productId}|${line.paint.colourId}`;
      const colour = byColour.get(key) ?? { ordered: 0, dispatched: 0, returned: 0 };
      colour.ordered += line.quantity;
      byColour.set(key, colour);
    }
  }

  const out = new Map<string, OutstandingStock>();
  for (const movement of movements) {
    const outward = movement.direction === "OUTWARD";
    for (const line of movement.lines) {
      for (const entry of [byProduct.get(line.productId), byColour.get(`${line.productId}|${line.colourId}`)]) {
        if (!entry) continue;
        if (outward) entry.dispatched += line.quantity;
        else entry.returned += line.quantity;
      }
      const warehouseId = movement.warehouseId ?? "";
      const key = `${warehouseId}|${line.productId}|${line.variantId ?? ""}|${line.colourId ?? ""}`;
      const held = out.get(key) ?? {
        warehouseId,
        productId: line.productId,
        variantId: line.variantId ?? null,
        colourId: line.colourId ?? null,
        quantity: 0,
      };
      held.quantity += outward ? line.quantity : -line.quantity;
      out.set(key, held);
    }
  }

  const outstanding = [...out.values()].filter((entry) => entry.quantity > 0);
  return {
    byProduct,
    byColour,
    outstanding,
    leftToDispatch: [...byProduct.values()].reduce(
      (sum, entry) => sum + Math.max(entry.ordered - entry.dispatched, 0),
      0,
    ),
    stillOut: outstanding.reduce((sum, entry) => sum + entry.quantity, 0),
  };
}

/** The directions the order's status allows next; empty once nothing can move. */
export function allowedDirections(
  order: OrderView,
  fulfilment: OrderFulfilment,
): MovementDirection[] {
  if (order.status === "CONFIRMED") return ["OUTWARD"];
  // Returns always come after installation (owner's rule, 2026-10-15): a dispatched order can only send the rest.
  if (order.status === "DISPATCHED") return fulfilment.leftToDispatch > 0 ? ["OUTWARD"] : [];
  // Items added during installation can still be sent (ADR-022); returns come first, as before.
  if (order.status === "INSTALLATION") return fulfilment.leftToDispatch > 0 ? ["INWARD", "OUTWARD"] : ["INWARD"];
  return [];
}
