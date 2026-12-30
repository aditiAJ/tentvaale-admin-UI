"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Ruler } from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/features/auth";
import { infraKeys, listInfraRules, updateInfraRules } from "@/features/infra/api";
import type { InfraRule } from "@/features/infra/types";
import { ApiError } from "@/services/api-client";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Table, TableWrapper, TBody, TD, TH, THead, TR } from "@/components/ui/table";

type Draft = Record<string, { value: string; confirmed: boolean }>;

/**
 * The infra calculator rules D1 to D14 the client still has to confirm. Each has a default; a calculator result that
 * uses an unconfirmed rule shows a "Rule not confirmed" badge naming it. Rules that describe the only behaviour this
 * version has can be confirmed but not changed. Viewing needs Settings view (or Infra view), changing needs Settings edit.
 */
export function InfraRulesPanel() {
  const canEdit = useCan("SETTINGS_EDIT");
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>({});
  const [formError, setFormError] = useState<string | null>(null);

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: infraKeys.rules,
    queryFn: ({ signal }) => listInfraRules(signal),
  });
  const rules = useMemo(() => data?.rules ?? [], [data]);
  const current = (rule: InfraRule) => draft[rule.key] ?? { value: rule.value, confirmed: rule.confirmed };
  const changed = rules.filter((rule) => {
    const d = draft[rule.key];
    return d && (d.value !== rule.value || d.confirmed !== rule.confirmed);
  });
  const confirmedCount = rules.filter((rule) => current(rule).confirmed).length;

  const save = useMutation({
    mutationFn: () => updateInfraRules(changed.map((rule) => ({ key: rule.key, ...current(rule) }))),
    onSuccess: (saved) => {
      queryClient.setQueryData(infraKeys.rules, saved);
      setDraft({});
      setFormError(null);
      toast.success("Infra rules saved");
    },
    onError: (e) => setFormError(e instanceof ApiError ? e.message : "Could not save the rules."),
  });

  const set = (rule: InfraRule, patch: Partial<{ value: string; confirmed: boolean }>) =>
    setDraft((d) => ({ ...d, [rule.key]: { ...current(rule), ...patch } }));

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-base font-semibold">Infra rules</h2>
          <p className="text-sm text-muted-foreground">
            The rules the infra calculators use that the client has still to confirm. Until a rule is confirmed, every result that uses
            it shows a “Rule not confirmed” badge. Saved calculations keep the values they were made with.
          </p>
        </div>
        {canEdit ? (
          <div className="flex items-center gap-2">
            {changed.length ? (
              <Button variant="outline" onClick={() => setDraft({})} disabled={save.isPending}>
                Undo changes
              </Button>
            ) : null}
            <Button onClick={() => save.mutate()} disabled={!changed.length || save.isPending}>
              {save.isPending ? <Loader2 className="animate-spin" /> : null}
              {changed.length ? `Save ${changed.length} change${changed.length === 1 ? "" : "s"}` : "Save changes"}
            </Button>
          </div>
        ) : null}
      </header>

      {data ? (
        <p className="text-sm" aria-live="polite">
          <span className="font-medium tabular-nums">
            {confirmedCount} of {rules.length}
          </span>{" "}
          <span className="text-muted-foreground">confirmed</span>
        </p>
      ) : null}
      {formError ? <Alert tone="error" title={formError} /> : null}

      <Card>
        <TableWrapper>
          <Table className="stacked">
            <THead>
              <tr>
                <TH>Rule</TH>
                <TH>Value</TH>
                <TH>Confirmed</TH>
              </tr>
            </THead>
            <TBody>
              {isPending ? <TableSkeleton columns={3} /> : null}
              {rules.map((rule) => {
                const value = current(rule);
                const id = `infra-rule-${rule.key}`;
                return (
                  <TR key={rule.key}>
                    <TD data-wide className="max-w-md whitespace-normal align-top">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{rule.code}</Badge>
                        <label htmlFor={id} className="font-medium">
                          {rule.label}
                        </label>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{rule.description}</p>
                      {rule.note ? <p className="mt-1 text-xs text-[var(--warning)]">{rule.note}</p> : null}
                    </TD>
                    <TD data-label="Value" className="align-top">
                      <RuleValue rule={rule} id={id} value={value.value} disabled={!canEdit} onChange={(v) => set(rule, { value: v })} />
                    </TD>
                    <TD data-label="Confirmed" className="align-top">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--primary)]"
                          checked={value.confirmed}
                          disabled={!canEdit}
                          onChange={(e) => set(rule, { confirmed: e.target.checked })}
                          aria-label={`${rule.code} ${rule.label} confirmed`}
                        />
                        {value.confirmed ? (
                          <Badge variant="success">Confirmed</Badge>
                        ) : (
                          <Badge variant="warning">Not confirmed</Badge>
                        )}
                      </label>
                      {rule.updatedBy ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Last saved by {rule.updatedBy}
                          {rule.updatedAt ? `, ${new Date(rule.updatedAt).toLocaleDateString()}` : ""}
                        </p>
                      ) : null}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </TableWrapper>
        {isError ? (
          <EmptyState
            icon={<Ruler />}
            title="Could not load the infra rules"
            description={error instanceof Error ? error.message : undefined}
            action={
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            }
          />
        ) : null}
      </Card>
    </div>
  );
}

function RuleValue({
  rule,
  id,
  value,
  disabled,
  onChange,
}: {
  rule: InfraRule;
  id: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  if (rule.kind === "FIXED") {
    return (
      <div id={id} className="max-w-xs text-sm">
        {value}
        <p className="text-xs text-muted-foreground">Fixed in this version; can be confirmed.</p>
      </div>
    );
  }
  if (rule.kind === "BOOLEAN") {
    return (
      <Select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="w-28">
        <option value="true">Yes</option>
        <option value="false">No</option>
      </Select>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <Input
        id={id}
        className="w-24"
        inputMode={rule.kind === "DECIMAL" ? "decimal" : "numeric"}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
      {rule.unit ? <span className="text-sm text-muted-foreground">{rule.unit}</span> : null}
      {rule.min && rule.max ? (
        <span className="text-xs text-muted-foreground">
          {rule.min} to {rule.max}
        </span>
      ) : null}
    </div>
  );
}
