"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { listWarehouses, masterDataKeys } from "@/features/master-data/api";
import { ApiError } from "@/services/api-client";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import {
  addRecipient,
  changeRecipient,
  EMAIL_STATUS_TEXT,
  listRecipients,
  lowStockKeys,
  removeRecipient,
  type AlertRecipient,
  type RecipientRequest,
} from "@/features/inventory/api/lowStock";

const EMAIL = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;
const message = (error: unknown, fallback: string) => (error instanceof ApiError ? error.message : fallback);

/**
 * Who gets low-stock emails, for every warehouse or for one. Uses the company's existing email setup; whether email is
 * switched on is shown here and never changed here. Only addresses that are active and cover the warehouse are emailed,
 * one email per operation (an import sends one summary).
 */
export function LowStockRecipientsDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const recipients = useQuery({ queryKey: lowStockKeys.recipients, queryFn: ({ signal }) => listRecipients(signal) });
  const warehouses = useQuery({ queryKey: masterDataKeys.warehouses, queryFn: ({ signal }) => listWarehouses(signal) });
  const [email, setEmail] = useState("");
  const [scope, setScope] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: lowStockKeys.recipients });
  const warehouseName = (id: string | null) =>
    id == null ? "All warehouses" : (warehouses.data?.find((w) => w.id === id)?.name ?? `Warehouse ${id}`);

  const add = useMutation({
    mutationFn: (request: RecipientRequest) => addRecipient(request),
    onSuccess: (saved) => {
      setEmail("");
      setFormError(null);
      toast.success(`${saved.email} added`);
      refresh();
    },
    onError: (error) => setFormError(message(error, "Could not add the address.")),
  });
  const change = useMutation({
    mutationFn: ({ id, request }: { id: string; request: RecipientRequest }) => changeRecipient(id, request),
    onSuccess: refresh,
    onError: (error) => toast.error(message(error, "Could not change the address.")),
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeRecipient(id),
    onSuccess: refresh,
    onError: (error) => toast.error(message(error, "Could not remove the address.")),
  });

  const submit = () => {
    const value = email.trim();
    if (!EMAIL.test(value)) {
      setFormError("Enter a valid email address");
      return;
    }
    const duplicate = recipients.data?.recipients.some(
      (r) => r.email.toLowerCase() === value.toLowerCase() && (r.warehouseId ?? "") === scope,
    );
    if (duplicate) {
      setFormError(`${value} is already on the list for ${warehouseName(scope || null).toLowerCase()}`);
      return;
    }
    add.mutate({ email: value, warehouseId: scope || null, active: true });
  };

  const update = (r: AlertRecipient, patch: Partial<RecipientRequest>) =>
    change.mutate({
      id: r.id,
      request: { email: r.email, warehouseId: r.warehouseId, active: r.active, ...patch },
    });

  const status = recipients.data?.emailStatus;

  return (
    <Dialog
      open
      onClose={onClose}
      title="Low stock email recipients"
      description="Everyone with warehouse access sees alerts in the bell. These addresses also get an email."
      className="max-w-2xl"
    >
      <div className="space-y-4">
        {status ? <Alert tone={status === "ON" ? "info" : "warning"} title={EMAIL_STATUS_TEXT[status]} /> : null}

        <form
          noValidate
          className="grid gap-3 sm:grid-cols-[2fr_1.4fr_auto] sm:items-start"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Field label="Email address" error={formError ?? undefined}>
            {(props) => (
              <Input
                {...props}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="stores@example.com"
              />
            )}
          </Field>
          <Field label="For">
            {(props) => (
              <Select {...props} value={scope} onChange={(event) => setScope(event.target.value)}>
                <option value="">All warehouses</option>
                {(warehouses.data ?? []).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="sm:pt-[1.375rem]">
            <Button type="submit" disabled={add.isPending}>
              {add.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
              Add
            </Button>
          </div>
        </form>

        {recipients.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
        {recipients.isError ? (
          <Alert tone="error" title={message(recipients.error, "Could not load the recipients.")} />
        ) : null}
        {recipients.data && recipients.data.recipients.length === 0 ? (
          <p className="text-sm text-muted-foreground">No addresses yet, so no low-stock email is sent.</p>
        ) : null}

        <ul className="divide-y divide-border rounded-md border border-border">
          {(recipients.data?.recipients ?? []).map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <span className={r.active ? "font-medium" : "text-muted-foreground line-through"}>{r.email}</span>
              {r.active ? null : <Badge>Inactive</Badge>}
              <div className="ml-auto flex max-w-full min-w-0 items-center gap-2">
                <Select
                  value={r.warehouseId ?? ""}
                  onChange={(event) => update(r, { warehouseId: event.target.value || null })}
                  aria-label={`Which warehouses ${r.email} hears about`}
                  className="h-8 w-44 min-w-0"
                  disabled={change.isPending}
                >
                  <option value="">All warehouses</option>
                  {(warehouses.data ?? []).map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={change.isPending}
                  onClick={() => update(r, { active: !r.active })}
                >
                  {r.active ? "Pause" : "Resume"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove ${r.email}`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(r.id)}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
