"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createLoadingQuote, settingsKeys, updateLoadingQuote, type LoadingQuote } from "@/features/settings/api";
import { isDuplicateQuote, normaliseQuote } from "@/features/settings/loadingQuotes";
import { ApiError } from "@/services/api-client";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";

const FORM_ID = "loading-quote-form";

/** Add a quote, or change the words and switch of one. The server has the last word on every rule. */
export function LoadingQuoteDialog({
  existing,
  others,
  maxLength,
  onClose,
}: {
  existing?: LoadingQuote;
  /** The company's other quotes, to catch the same words twice before asking the server. */
  others: readonly LoadingQuote[];
  maxLength: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);

  const schema = z.object({
    text: z
      .string()
      .refine((value) => normaliseQuote(value) !== "", "Enter the quote")
      .refine((value) => value.length <= maxLength, `Maximum ${maxLength} characters`),
    active: z.boolean(),
  });
  type FormValues = z.infer<typeof schema>;

  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { text: existing?.text ?? "", active: existing?.active ?? true },
  });
  const typed = useWatch({ control, name: "text" }) ?? "";

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const input = { text: normaliseQuote(values.text), active: values.active };
      return existing ? updateLoadingQuote(existing.id, input) : createLoadingQuote(input);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.loadingQuotes });
      toast.success(existing ? "Quote updated" : "Quote added");
      onClose();
    },
    onError: (error) => setFormError(error instanceof ApiError ? error.message : "Could not save the quote."),
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? "Edit quote" : "New quote"}
      description="Shown to customers on the storefront while a page is loading."
      className="max-w-lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form={FORM_ID} type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
            {existing ? "Save changes" : "Add quote"}
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        className="space-y-4"
        noValidate
        onSubmit={handleSubmit((values) => {
          setFormError(null);
          if (isDuplicateQuote(values.text, others, existing?.id)) {
            setError("text", { message: "That quote is already in the list" });
            return;
          }
          mutation.mutate(values);
        })}
      >
        {formError ? <Alert tone="error" title={formError} /> : null}
        <Field label="Quote" required error={errors.text?.message}>
          {(props) => (
            <div className="space-y-1">
              <Textarea {...props} {...register("text")} maxLength={maxLength} rows={3} placeholder="Every great event begins with a plan." autoFocus />
              <p className="text-right text-xs tabular-nums text-muted-foreground" aria-live="polite">
                {typed.length} / {maxLength}
              </p>
            </div>
          )}
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" {...register("active")} />
          <span>
            <span className="font-medium">Active</span>
            <span className="block text-xs text-muted-foreground">Only active quotes are shown on the storefront.</span>
          </span>
        </label>
      </form>
    </Dialog>
  );
}
