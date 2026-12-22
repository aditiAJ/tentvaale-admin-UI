"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Quote } from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/features/auth";
import {
  deleteLoadingQuote,
  listLoadingQuotes,
  settingsKeys,
  updateLoadingQuote,
  type LoadingQuote,
} from "@/features/settings/api";
import { LoadingQuoteDialog } from "@/features/settings/components/LoadingQuoteDialog";
import { QUOTE_MAX_COUNT, QUOTE_MAX_LENGTH, capacityLabel, remainingQuotes } from "@/features/settings/loadingQuotes";
import { RowActions } from "@/features/master-data/components/RowActions";
import { ApiError } from "@/services/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

/**
 * The quotes the storefront shows while a page loads, one list for the whole shop. Every quote is listed, switched-off
 * ones too; only the active ones reach customers. Viewing needs the Settings view access, changing needs Settings edit.
 */
export function LoadingQuotesPanel() {
  const canEdit = useCan("SETTINGS_EDIT");
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<LoadingQuote | null>(null);
  const [removing, setRemoving] = useState<LoadingQuote | null>(null);

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: settingsKeys.loadingQuotes,
    queryFn: ({ signal }) => listLoadingQuotes(signal),
  });
  const quotes = data?.quotes ?? [];
  const limit = data?.limit ?? QUOTE_MAX_COUNT;
  const maxLength = data?.maxLength ?? QUOTE_MAX_LENGTH;
  const room = remainingQuotes(quotes.length, limit);
  const full = room === 0;
  const activeCount = quotes.filter((q) => q.active).length;

  // Switching one on or off keeps its words; one request per row at a time, and a refusal is said out loud.
  const toggle = useMutation({
    mutationFn: (quote: LoadingQuote) => updateLoadingQuote(quote.id, { text: quote.text, active: !quote.active }),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.loadingQuotes });
      toast.success(saved.active ? "Quote activated" : "Quote deactivated");
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not change the quote."),
  });

  const addButton =
    canEdit && !full ? (
      <Button onClick={() => setCreating(true)}>
        <Plus />
        New quote
      </Button>
    ) : null;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-base font-semibold">Storefront loading quotes</h2>
          <p className="text-sm text-muted-foreground">
            One quote is shown at random while a major storefront page loads, and changes every few seconds if the wait is long. Only
            active quotes are used; with none active, the storefront shows its own default.
          </p>
        </div>
        {addButton}
      </header>

      {data ? (
        <p className="text-sm" aria-live="polite">
          <span className="font-medium tabular-nums">{capacityLabel(quotes.length, limit)}</span> quotes
          <span className="text-muted-foreground">
            {" "}
            · {activeCount} active · {full ? "the list is full, delete one to add another" : `room for ${room} more`}
          </span>
        </p>
      ) : null}

      <Card>
        <TableWrapper>
          <Table>
            <THead>
              <tr>
                <TH>Quote</TH>
                <TH>Status</TH>
                {canEdit ? (
                  <TH className="text-right">
                    <span className="sr-only">Actions</span>
                  </TH>
                ) : null}
              </tr>
            </THead>
            <TBody>
              {isPending ? <TableSkeleton columns={canEdit ? 3 : 2} /> : null}
              {quotes.map((quote) => (
                <TR key={quote.id}>
                  <TD className="max-w-xl whitespace-normal break-words">{quote.text}</TD>
                  <TD>
                    <Badge variant={quote.active ? "success" : "default"}>{quote.active ? "Active" : "Inactive"}</Badge>
                  </TD>
                  {canEdit ? (
                    <TD>
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => toggle.mutate(quote)}
                          disabled={toggle.isPending}
                          aria-label={`${quote.active ? "Deactivate" : "Activate"} quote: ${quote.text}`}
                        >
                          {toggle.isPending && toggle.variables?.id === quote.id ? <Loader2 className="animate-spin" /> : null}
                          {quote.active ? "Deactivate" : "Activate"}
                        </Button>
                        <RowActions label="quote" onEdit={() => setEditing(quote)} onRemove={() => setRemoving(quote)} />
                      </div>
                    </TD>
                  ) : null}
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrapper>

        {isError ? (
          <EmptyState
            title="Could not load the quotes"
            description={error instanceof Error ? error.message : undefined}
            action={
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            }
          />
        ) : null}

        {!isPending && !isError && quotes.length === 0 ? (
          <EmptyState
            icon={<Quote />}
            title="No quotes yet"
            description="Until you add one, the storefront shows its own default quote while pages load."
            action={addButton}
          />
        ) : null}
      </Card>

      {creating ? <LoadingQuoteDialog others={quotes} maxLength={maxLength} onClose={() => setCreating(false)} /> : null}
      {editing ? (
        <LoadingQuoteDialog
          existing={editing}
          others={quotes}
          maxLength={maxLength}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {removing ? (
        <ConfirmDialog
          title="Delete this quote?"
          description={`“${removing.text}” will be removed for good. Storefront visitors may keep seeing it for a few minutes.`}
          confirmLabel="Delete quote"
          fallbackError="Could not delete the quote."
          action={() => deleteLoadingQuote(removing.id)}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: settingsKeys.loadingQuotes });
            toast.success("Quote deleted");
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}
