"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createDriver, masterDataKeys, updateDriver } from "@/features/master-data/api";
import type { DriverView } from "@/features/master-data/types";
import { formatPhone, mobileDigits } from "@/features/master-data/drivers";
import { ApiError } from "@/services/api-client";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";

const FORM_ID = "driver-form";

const schema = z.object({
  name: z.string().trim().min(1, "Enter the driver's name").max(150, "Maximum 150 characters"),
  phone: z
    .string()
    .trim()
    .min(1, "Enter the driver's mobile number")
    .refine((value) => mobileDigits(value) !== null, "Enter a valid 10-digit mobile number"),
  licenceNumber: z.string().trim().max(40, "Maximum 40 characters"),
});

type FormInput = z.input<typeof schema>;
type FormOutput = z.output<typeof schema>;

/** Add or edit one of the company's drivers. Kept with the trucks, under the same permissions. */
export function DriverDialog({
  existing,
  onClose,
  onCreated,
}: {
  existing?: DriverView;
  onClose: () => void;
  /** Called with a new driver before the dialog closes, for a form that picks them straight away (a delivery challan). */
  onCreated?: (driver: DriverView) => void;
}) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: existing?.name ?? "",
      phone: existing ? formatPhone(existing.phone) : "",
      licenceNumber: existing?.licenceNumber ?? "",
    },
  });

  const mutation = useMutation({
    mutationFn: (values: FormOutput) => {
      // An edit replaces every field; an empty licence number clears it.
      const request = { name: values.name, phone: mobileDigits(values.phone) ?? values.phone, licenceNumber: values.licenceNumber };
      return existing ? updateDriver(existing.id, request) : createDriver(request);
    },
    onSuccess: (driver) => {
      queryClient.invalidateQueries({ queryKey: masterDataKeys.drivers });
      toast.success(existing ? `${driver.name} updated` : `${driver.name} added`);
      if (!existing) onCreated?.(driver);
      onClose();
    },
    onError: (error) => setFormError(error instanceof ApiError ? error.message : "Could not save the driver."),
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? "Edit driver" : "New driver"}
      description="Someone who drives your trucks. A challan keeps its own copy of the name and phone."
      className="max-w-md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form={FORM_ID} type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
            {existing ? "Save changes" : "Add driver"}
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
          mutation.mutate(values);
        })}
      >
        {formError ? <Alert tone="error" title={formError} /> : null}
        <Field label="Name" required error={errors.name?.message}>
          {(props) => <Input {...props} {...register("name")} placeholder="Ramesh Patel" autoFocus />}
        </Field>
        <Field label="Mobile number" required error={errors.phone?.message}>
          {(props) => <Input {...props} {...register("phone")} inputMode="tel" placeholder="98250 00000" className="tabular" />}
        </Field>
        <Field label="Licence number" error={errors.licenceNumber?.message} hint="Optional.">
          {(props) => <Input {...props} {...register("licenceNumber")} className="font-mono" />}
        </Field>
      </form>
    </Dialog>
  );
}
