import { apiFetch, ApiError } from "@/services/api-client";
import { IS_MOCK } from "@/services/data-source";

/**
 * Minimum stock and low-stock alerts (ADR-021): the calls of LowStockAdminController, LowStockRecipientController and
 * AdminInboxController. Ids of warehouses, products and variants are strings here, as everywhere else in the app.
 *
 * There is no demo data for alerts. In mock mode the stock figures and the bell are simply empty, and every change is
 * refused, so nothing ever looks as if it worked.
 */

const INVENTORY = "/admin/inventory";
const NOTIFICATIONS = "/admin/notifications";
const NEEDS_BACKEND = "Stock alerts need the real backend. Set NEXT_PUBLIC_DATA_SOURCE=api.";
const needsBackend = <T>() => Promise.reject<T>(new ApiError(NEEDS_BACKEND, 422));
const str = (id: number | string | null | undefined) => (id == null ? null : String(id));

// ---- shapes -----------------------------------------------------------------------------------------

/**
 * HEALTHY: at or above its minimum. LOW: below it (an alert is open). NOT_MONITORED: no minimum (0).
 * PAUSED: has a minimum, but the warehouse, product or variant is inactive, so it is not watched.
 */
export type StockLevelStatus = "HEALTHY" | "LOW" | "NOT_MONITORED" | "PAUSED";

/** One stock line of a warehouse with what is free now: owned minus out on rent. */
export interface StockLevel {
  productId: string;
  variantId: string | null;
  owned: number;
  onRent: number;
  available: number;
  minimum: number;
  status: StockLevelStatus;
  alertId: string | null;
}

export interface MinimumLine {
  productId: string;
  /** Leave out for a product without variants. */
  variantId?: string | null;
  minimum: number;
}

export type AlertStatus = "ACTIVE" | "RESOLVED";

export type ResolutionReason =
  | "REPLENISHED"
  | "THRESHOLD_LOWERED"
  | "THRESHOLD_DISABLED"
  | "WAREHOUSE_INACTIVE"
  | "PRODUCT_INACTIVE"
  | "VARIANT_INACTIVE"
  | "ITEM_REMOVED";

export interface LowStockAlert {
  id: string;
  warehouseId: string;
  warehouseName: string;
  productId: string;
  variantId: string | null;
  productName: string;
  sku: string | null;
  variantName: string | null;
  status: AlertStatus;
  minimum: number;
  /** Available when the alert opened. */
  openedAvailable: number;
  /** Available now (or when it was resolved). */
  available: number;
  shortage: number;
  openedAt: string;
  resolvedAt: string | null;
  resolutionReason: ResolutionReason | null;
  triggerOperation: string | null;
  triggerReference: string | null;
}

export interface AlertFilters {
  status: AlertStatus;
  warehouseId?: string;
  productId?: string;
  variantId?: string;
  q?: string;
  page: number;
  size: number;
}

/** ON: a queued email is sent. Anything else says why it would not be (the bell works either way). */
export type EmailStatus = "ON" | "NO_SETTINGS" | "DISABLED" | "NO_MAIL_SERVER" | "NO_SENDER_ADDRESS";

export interface AlertRecipient {
  id: string;
  email: string;
  /** Null: every warehouse. */
  warehouseId: string | null;
  active: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface RecipientRequest {
  email: string;
  warehouseId: string | null;
  active: boolean;
}

export interface InboxEntry {
  id: string;
  alertId: string;
  title: string;
  text: string;
  /** An Admin path, e.g. /inventory/low-stock?alert=… */
  link: string;
  createdAt: string;
  readAt: string | null;
}

export interface Inbox {
  items: InboxEntry[];
  total: number;
  unread: number;
}

// ---- wording ----------------------------------------------------------------------------------------

export const RESOLUTION_LABELS: Record<ResolutionReason, string> = {
  REPLENISHED: "Stock back at the minimum",
  THRESHOLD_LOWERED: "Minimum lowered",
  THRESHOLD_DISABLED: "Monitoring switched off",
  WAREHOUSE_INACTIVE: "Warehouse made inactive",
  PRODUCT_INACTIVE: "Product made inactive",
  VARIANT_INACTIVE: "Variant made inactive",
  ITEM_REMOVED: "Product or variant removed",
};

export const OPERATION_LABELS: Record<string, string> = {
  STOCK_UPDATE: "Stock changed",
  THRESHOLD_CHANGE: "Minimum changed",
  DISPATCH: "Dispatch",
  RETURN: "Return",
  TRANSFER: "Stock transfer",
  WAREHOUSE_IMPORT: "Warehouse import",
  PRODUCT_IMPORT: "Product import",
  RECONCILIATION: "Periodic check",
};

export const EMAIL_STATUS_TEXT: Record<EmailStatus, string> = {
  ON: "Emails are sent to the addresses below.",
  NO_SETTINGS: "Email is not set up for this company, so no email is sent. The bell still works.",
  DISABLED: "Email is switched off for this company, so no email is sent. The bell still works.",
  NO_MAIL_SERVER: "No mail server is configured, so no email is sent. The bell still works.",
  NO_SENDER_ADDRESS: "Email is on but no sender address is set, so emails fail until one is. The bell still works.",
};

/** "Round Table (Red)"; the plain variant ("Standard") is not named. */
export function itemName(item: { productName: string; variantName: string | null }): string {
  return item.variantName && item.variantName !== "Standard" && item.variantName !== item.productName
    ? `${item.productName} (${item.variantName})`
    : item.productName;
}

// ---- wire mapping -----------------------------------------------------------------------------------

/* eslint-disable @typescript-eslint/no-explicit-any -- mapped field by field */
const levelFromWire = (r: any): StockLevel => ({
  ...r,
  productId: String(r.productId),
  variantId: str(r.variantId),
  alertId: r.alertId ?? null,
});

const alertFromWire = (a: any): LowStockAlert => ({
  ...a,
  warehouseId: String(a.warehouseId),
  productId: String(a.productId),
  variantId: str(a.variantId),
});

const recipientFromWire = (r: any): AlertRecipient => ({ ...r, warehouseId: str(r.warehouseId) });
/* eslint-enable @typescript-eslint/no-explicit-any */

// ---- stock levels and minimums ----------------------------------------------------------------------

/** Every stock line of a warehouse: owned, out on rent, available, its minimum and whether it is low. */
export async function listStockLevels(warehouseId: string, signal?: AbortSignal): Promise<StockLevel[]> {
  if (IS_MOCK) return [];
  const rows = await apiFetch<unknown[]>(`${INVENTORY}/warehouses/${encodeURIComponent(warehouseId)}/stock-levels`, {
    signal,
  });
  return rows.map(levelFromWire);
}

/** Sets minimums in one warehouse; 0 switches monitoring off. Answers with the warehouse's levels, already checked. */
export async function setMinimums(warehouseId: string, lines: MinimumLine[]): Promise<StockLevel[]> {
  if (IS_MOCK) return needsBackend();
  const rows = await apiFetch<unknown[]>(`${INVENTORY}/warehouses/${encodeURIComponent(warehouseId)}/stock-thresholds`, {
    method: "PUT",
    body: {
      lines: lines.map((l) => ({
        productId: Number(l.productId),
        variantId: l.variantId ? Number(l.variantId) : null,
        minimum: l.minimum,
      })),
    },
  });
  return rows.map(levelFromWire);
}

// ---- alerts -----------------------------------------------------------------------------------------

export async function listAlerts(
  filters: AlertFilters,
  signal?: AbortSignal,
): Promise<{ items: LowStockAlert[]; total: number }> {
  if (IS_MOCK) return { items: [], total: 0 };
  const params = new URLSearchParams({
    status: filters.status,
    page: String(filters.page),
    size: String(filters.size),
  });
  if (filters.warehouseId) params.set("warehouseId", filters.warehouseId);
  if (filters.productId) params.set("productId", filters.productId);
  if (filters.variantId) params.set("variantId", filters.variantId);
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  const page = await apiFetch<{ items: unknown[]; total: number }>(`${INVENTORY}/low-stock-alerts?${params}`, {
    signal,
  });
  return { items: page.items.map(alertFromWire), total: page.total };
}

export async function getAlert(id: string, signal?: AbortSignal): Promise<LowStockAlert> {
  if (IS_MOCK) return needsBackend();
  return alertFromWire(await apiFetch(`${INVENTORY}/low-stock-alerts/${encodeURIComponent(id)}`, { signal }));
}

export async function countActiveAlerts(signal?: AbortSignal): Promise<number> {
  if (IS_MOCK) return 0;
  return (await apiFetch<{ active: number }>(`${INVENTORY}/low-stock-alerts/count`, { signal })).active;
}

// ---- email recipients -------------------------------------------------------------------------------

export async function listRecipients(
  signal?: AbortSignal,
): Promise<{ emailStatus: EmailStatus; recipients: AlertRecipient[] }> {
  if (IS_MOCK) return needsBackend();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mapped below
  const answer = await apiFetch<any>(`${NOTIFICATIONS}/low-stock-recipients`, { signal });
  return { emailStatus: answer.emailStatus, recipients: answer.recipients.map(recipientFromWire) };
}

const recipientToWire = (r: RecipientRequest) => ({
  email: r.email.trim(),
  warehouseId: r.warehouseId ? Number(r.warehouseId) : null,
  active: r.active,
});

export async function addRecipient(request: RecipientRequest): Promise<AlertRecipient> {
  if (IS_MOCK) return needsBackend();
  return recipientFromWire(
    await apiFetch(`${NOTIFICATIONS}/low-stock-recipients`, { method: "POST", body: recipientToWire(request) }),
  );
}

export async function changeRecipient(id: string, request: RecipientRequest): Promise<AlertRecipient> {
  if (IS_MOCK) return needsBackend();
  return recipientFromWire(
    await apiFetch(`${NOTIFICATIONS}/low-stock-recipients/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: recipientToWire(request),
    }),
  );
}

export async function removeRecipient(id: string): Promise<void> {
  if (IS_MOCK) return needsBackend();
  await apiFetch(`${NOTIFICATIONS}/low-stock-recipients/${encodeURIComponent(id)}`, { method: "DELETE" });
}

// ---- the bell: the signed-in user's own notifications -----------------------------------------------

export async function getInbox(
  options: { unreadOnly?: boolean; page?: number; size?: number },
  signal?: AbortSignal,
): Promise<Inbox> {
  if (IS_MOCK) return { items: [], total: 0, unread: 0 };
  const params = new URLSearchParams({
    unreadOnly: String(Boolean(options.unreadOnly)),
    page: String(options.page ?? 0),
    size: String(options.size ?? 20),
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mapped below
  const inbox = await apiFetch<any>(`${NOTIFICATIONS}/inbox?${params}`, { signal });
  return { items: inbox.items, total: inbox.total, unread: inbox.unread };
}

export async function getUnreadCount(signal?: AbortSignal): Promise<number> {
  if (IS_MOCK) return 0;
  return (await apiFetch<{ unread: number }>(`${NOTIFICATIONS}/inbox/unread-count`, { signal })).unread;
}

/** Marks one of the caller's own notifications read; answers with the caller's new unread count. */
export async function markRead(id: string): Promise<number> {
  if (IS_MOCK) return 0;
  return (
    await apiFetch<{ unread: number }>(`${NOTIFICATIONS}/inbox/${encodeURIComponent(id)}/read`, { method: "POST" })
  ).unread;
}

export async function markAllRead(): Promise<number> {
  if (IS_MOCK) return 0;
  return (await apiFetch<{ unread: number }>(`${NOTIFICATIONS}/inbox/read-all`, { method: "POST" })).unread;
}

export const lowStockKeys = {
  /** Prefix of everything here, so one call refreshes alerts, counts, levels and the bell. */
  all: ["low-stock"] as const,
  levels: (warehouseId: string) => ["low-stock", "levels", warehouseId] as const,
  alerts: (filters: AlertFilters) => ["low-stock", "alerts", filters] as const,
  alert: (id: string) => ["low-stock", "alert", id] as const,
  activeCount: ["low-stock", "active-count"] as const,
  recipients: ["low-stock", "recipients"] as const,
  inbox: (options: { unreadOnly?: boolean; page?: number; size?: number }) => ["low-stock", "inbox", options] as const,
  unread: ["low-stock", "unread"] as const,
};
