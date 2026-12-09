"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getInbox, lowStockKeys, markAllRead, markRead, type InboxEntry } from "@/features/inventory/api/lowStock";

/** Everything the bell ever showed the signed-in user, newest first, read or not. Nobody else's. */
export function MyNotificationsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const options = { unreadOnly, page: page - 1, size: pageSize };
  const inbox = useQuery({
    queryKey: lowStockKeys.inbox(options),
    queryFn: ({ signal }) => getInbox(options, signal),
    placeholderData: (previous) => previous,
  });

  const afterRead = (left: number) => {
    queryClient.setQueryData(lowStockKeys.unread, left);
    queryClient.invalidateQueries({ queryKey: ["low-stock", "inbox"] });
  };
  const readOne = useMutation({ mutationFn: (id: string) => markRead(id), onSuccess: afterRead });
  const readAll = useMutation({ mutationFn: () => markAllRead(), onSuccess: afterRead });

  const follow = (entry: InboxEntry) => {
    if (!entry.readAt) readOne.mutate(entry.id);
    router.push(entry.link);
  };

  const items = inbox.data?.items ?? [];
  const unread = inbox.data?.unread ?? 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="My notifications"
        description="Low stock alerts sent to you. Marking one read affects only you."
        actions={
          <Button variant="outline" disabled={unread === 0 || readAll.isPending} onClick={() => readAll.mutate()}>
            <CheckCheck />
            Mark all read
          </Button>
        }
      />

      <div role="group" aria-label="Show" className="flex gap-1.5">
        {(
          [
            [false, "All"],
            [true, "Unread"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={unreadOnly === value}
            onClick={() => {
              setUnreadOnly(value);
              setPage(1);
            }}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              unreadOnly === value
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {label}
            {value && inbox.data ? <span className="tabular ml-1.5 text-muted-foreground">{unread}</span> : null}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-md border border-border">
        {inbox.isPending ? <p className="px-3 py-4 text-sm text-muted-foreground">Loading…</p> : null}
        {inbox.isError ? (
          <EmptyState
            title="Could not load your notifications"
            description={inbox.error instanceof Error ? inbox.error.message : undefined}
            action={
              <Button variant="outline" onClick={() => inbox.refetch()}>
                Try again
              </Button>
            }
          />
        ) : null}
        {inbox.data && items.length === 0 ? (
          <EmptyState icon={<Bell />} title={unreadOnly ? "Nothing unread" : "No notifications yet"} />
        ) : null}
        <ul className="divide-y divide-border">
          {items.map((entry) => (
            <li key={entry.id} className={cn("flex flex-wrap items-start gap-3 px-3 py-3", entry.readAt ? "" : "bg-primary/5")}>
              <span
                aria-hidden="true"
                className={cn("mt-1.5 size-2 shrink-0 rounded-full", entry.readAt ? "bg-transparent" : "bg-primary")}
              />
              <button type="button" onClick={() => follow(entry)} className="min-w-0 flex-1 text-left">
                <span className={cn("block text-sm hover:underline", entry.readAt ? "text-muted-foreground" : "font-medium")}>
                  {entry.title}
                  {entry.readAt ? null : <span className="sr-only"> (unread)</span>}
                </span>
                <span className="block text-xs text-muted-foreground">{entry.text}</span>
                <span className="block text-[0.7rem] text-muted-foreground">{formatDateTime(entry.createdAt)}</span>
              </button>
              {entry.readAt ? null : (
                <Button size="sm" variant="ghost" disabled={readOne.isPending} onClick={() => readOne.mutate(entry.id)}>
                  Mark read
                </Button>
              )}
            </li>
          ))}
        </ul>
        <Pagination
          page={page}
          pageSize={pageSize}
          total={inbox.data?.total ?? 0}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          noun="notifications"
        />
      </div>
    </div>
  );
}
