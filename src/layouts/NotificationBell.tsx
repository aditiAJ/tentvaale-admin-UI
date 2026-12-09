"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { useCan } from "@/features/auth";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  getInbox,
  getUnreadCount,
  lowStockKeys,
  markAllRead,
  markRead,
  type InboxEntry,
} from "@/features/inventory/api/lowStock";

const RECENT = { unreadOnly: false, page: 0, size: 8 };

/**
 * The signed-in user's own notifications (low stock, ADR-021). Shown to anyone with warehouse access; the count is
 * theirs alone, and reading a line marks it read for them only. The count is asked for again every minute and whenever
 * the window comes back into focus.
 */
export function NotificationBell() {
  const canSee = useCan("WAREHOUSE_VIEW");
  if (!canSee) return null;
  return <Bell_ />;
}

function Bell_() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const unread = useQuery({
    queryKey: lowStockKeys.unread,
    queryFn: ({ signal }) => getUnreadCount(signal),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const recent = useQuery({
    queryKey: lowStockKeys.inbox(RECENT),
    queryFn: ({ signal }) => getInbox(RECENT, signal),
    enabled: open,
  });

  // A new unread count means something arrived: the open list should show it too.
  const count = unread.data ?? 0;
  useEffect(() => {
    if (open) queryClient.invalidateQueries({ queryKey: lowStockKeys.inbox(RECENT) });
  }, [count, open, queryClient]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const afterRead = (left: number) => {
    queryClient.setQueryData(lowStockKeys.unread, left);
    queryClient.invalidateQueries({ queryKey: ["low-stock", "inbox"] });
  };
  const readOne = useMutation({ mutationFn: (id: string) => markRead(id), onSuccess: afterRead });
  const readAll = useMutation({ mutationFn: () => markAllRead(), onSuccess: afterRead });

  const follow = (entry: InboxEntry) => {
    if (!entry.readAt) readOne.mutate(entry.id);
    setOpen(false);
    router.push(entry.link);
  };

  const items = recent.data?.items ?? [];

  return (
    <div ref={rootRef} className="relative">
      <Button
        ref={triggerRef}
        variant="ghost"
        size="icon"
        aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative"
      >
        <Bell />
        {count > 0 ? (
          <span
            aria-hidden="true"
            className="tabular absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[0.625rem] font-semibold leading-none text-white"
          >
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 top-full z-50 mt-2 w-[22rem] max-w-[calc(100vw-1.5rem)] rounded-lg border border-border bg-card shadow-lg"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
            <p className="text-sm font-medium">Notifications</p>
            <Button
              size="sm"
              variant="ghost"
              disabled={count === 0 || readAll.isPending}
              onClick={() => readAll.mutate()}
            >
              <CheckCheck />
              Mark all read
            </Button>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {recent.isPending ? <p className="px-3 py-4 text-sm text-muted-foreground">Loading…</p> : null}
            {recent.isError ? (
              <p className="px-3 py-4 text-sm text-destructive">Could not load notifications.</p>
            ) : null}
            {recent.data && items.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">No notifications yet.</p>
            ) : null}
            <ul>
              {items.map((entry) => (
                <li key={entry.id} className="border-b border-border last:border-0">
                  <button
                    type="button"
                    onClick={() => follow(entry)}
                    className={cn(
                      "flex w-full gap-2 px-3 py-2.5 text-left outline-none transition-colors hover:bg-accent focus-visible:bg-accent",
                      entry.readAt ? "text-muted-foreground" : "bg-primary/5",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn("mt-1.5 size-2 shrink-0 rounded-full", entry.readAt ? "bg-transparent" : "bg-primary")}
                    />
                    <span className="min-w-0">
                      <span className={cn("block truncate text-sm", entry.readAt ? "" : "font-medium text-foreground")}>
                        {entry.title}
                        {entry.readAt ? null : <span className="sr-only"> (unread)</span>}
                      </span>
                      <span className="block text-xs">{entry.text}</span>
                      <span className="block text-[0.7rem] text-muted-foreground">{formatDateTime(entry.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex justify-between gap-2 border-t border-border px-3 py-2 text-xs">
            <Link href="/my-notifications" className="font-medium text-primary hover:underline" onClick={() => setOpen(false)}>
              All my notifications
            </Link>
            <Link href="/inventory/low-stock" className="font-medium text-primary hover:underline" onClick={() => setOpen(false)}>
              Low stock alerts
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
