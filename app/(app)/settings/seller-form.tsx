"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTransition } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { sellerFormSchema, type SellerFormValues } from "@/lib/validation/seller";
import { saveSellerProfile } from "./actions";

type FieldSpec = {
  name: FieldPath<SellerFormValues>;
  label: string;
  description?: string;
  multiline?: boolean;
  rows?: number;
  inputMode?: "numeric" | "url";
  placeholder?: string;
  required?: boolean;
  wide?: boolean;
};

const FIELDS: FieldSpec[] = [
  { name: "name", label: "Company name", required: true, placeholder: "e.g. Acme Inc." },
  { name: "website", label: "Website", inputMode: "url", placeholder: "https://" },
  { name: "senderName", label: "Sender name", required: true },
  { name: "senderTitle", label: "Sender title" },
  {
    name: "offerText",
    label: "Offer",
    required: true,
    multiline: true,
    rows: 3,
    wide: true,
    description: "What you sell, in one or two plain sentences. Drafts only describe the offer using this text.",
  },
  {
    name: "proofPoints",
    label: "Proof points",
    multiline: true,
    rows: 3,
    wide: true,
    description: "One per line. Only facts you can stand behind. The AI never invents proof points.",
  },
  {
    name: "postalAddress",
    label: "Postal address",
    required: true,
    multiline: true,
    rows: 2,
    wide: true,
    description: "Added to every email signature. A valid physical address is required for commercial email (CAN-SPAM).",
  },
  {
    name: "dailyDraftCap",
    label: "Daily draft cap",
    required: true,
    inputMode: "numeric",
    description: "Approvals stop for the day at this number.",
  },
  {
    name: "manualMinutesPerAccount",
    label: "Manual minutes per account",
    inputMode: "numeric",
    description: "Your baseline without SignalDesk. Used to calculate time saved.",
  },
  {
    name: "toneRules",
    label: "Tone rules",
    multiline: true,
    rows: 2,
    wide: true,
    description: "Optional guidance for the draft writer, in your own words.",
  },
  {
    name: "bannedPhrases",
    label: "Banned phrases",
    multiline: true,
    rows: 5,
    wide: true,
    description: "One per line. A draft containing any of these fails its rule check.",
  },
];

export function SellerForm({ defaultValues, exists }: { defaultValues: SellerFormValues; exists: boolean }) {
  const [pending, startTransition] = useTransition();
  const form = useForm<SellerFormValues>({ resolver: zodResolver(sellerFormSchema), defaultValues, mode: "onTouched" });
  const { register, handleSubmit, formState, setError, reset } = form;

  const onSubmit = handleSubmit((values) =>
    startTransition(async () => {
      const result = await saveSellerProfile(values);
      if (result.ok) {
        reset(values);
        toast.success("Seller profile saved");
        return;
      }
      for (const [name, message] of Object.entries(result.fieldErrors ?? {})) {
        setError(name as FieldPath<SellerFormValues>, { message });
      }
      toast.error(result.message);
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Seller profile">
      <FieldGroup className="grid gap-5 md:grid-cols-2">
        {FIELDS.map((f) => {
          const error = formState.errors[f.name];
          const id = `seller-${f.name}`;
          const common = {
            id,
            "aria-invalid": !!error,
            "aria-required": f.required,
            "aria-describedby": f.description ? `${id}-desc` : undefined,
            placeholder: f.placeholder,
            ...register(f.name),
          };
          return (
            <Field key={f.name} data-invalid={!!error} className={f.wide ? "md:col-span-2" : undefined}>
              <FieldLabel htmlFor={id}>
                {f.label}
                {f.required && (
                  <span className="text-muted-foreground" aria-hidden>
                    *
                  </span>
                )}
              </FieldLabel>
              {f.multiline ? (
                <Textarea rows={f.rows} {...common} />
              ) : (
                <Input inputMode={f.inputMode} className={f.inputMode === "numeric" ? "num" : undefined} {...common} />
              )}
              {f.description && <FieldDescription id={`${id}-desc`}>{f.description}</FieldDescription>}
              <FieldError errors={[error]} />
            </Field>
          );
        })}
      </FieldGroup>
      <div className="mt-6 flex items-center gap-3">
        <Button type="submit" disabled={pending || (exists && !formState.isDirty)}>
          {pending ? "Saving…" : exists ? "Save changes" : "Create seller profile"}
        </Button>
        {exists && formState.isDirty && !pending && (
          <Button type="button" variant="ghost" onClick={() => reset(defaultValues)}>
            Discard
          </Button>
        )}
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {formState.isDirty ? "Unsaved changes" : exists ? "All changes saved" : ""}
        </p>
      </div>
    </form>
  );
}
