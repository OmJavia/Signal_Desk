"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useTransition } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { icpFormSchema, SENIORITIES, type IcpFormValues } from "@/lib/validation/icp";
import { saveIcp } from "./actions";

export function IcpForm({ defaultValues }: { defaultValues: IcpFormValues }) {
  const [pending, start] = useTransition();
  const form = useForm<IcpFormValues>({ resolver: zodResolver(icpFormSchema), defaultValues, mode: "onTouched" });
  const { register, control, handleSubmit, formState, reset } = form;
  const families = useFieldArray({ control, name: "families" });

  const onSubmit = handleSubmit((values) =>
    start(async () => {
      const r = await saveIcp(values);
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      reset(values);
      toast.success("ICP saved", {
        description: r.newSignals
          ? `${r.newSignals} open posting${r.newSignals === 1 ? "" : "s"} now match and became signals.`
          : undefined,
      });
    }),
  );

  const err = formState.errors;
  return (
    <form onSubmit={onSubmit} noValidate aria-label="Ideal customer profile" className="space-y-6">
      <FieldSet>
        <FieldLegend>Role families</FieldLegend>
        <FieldDescription>
          A posting becomes a signal when its title contains an include keyword and no exclude keyword. Whole words,
          case-insensitive.
        </FieldDescription>
        <ul className="space-y-3">
          {families.fields.map((f, i) => {
            const fe = err.families?.[i];
            return (
              <li key={f.id} className="grid gap-3 rounded-lg border p-3 md:grid-cols-[160px_1fr_1fr_auto]">
                <Field data-invalid={!!fe?.name}>
                  <FieldLabel htmlFor={`fam-name-${i}`} className="text-xs">
                    Family
                  </FieldLabel>
                  <Input id={`fam-name-${i}`} aria-invalid={!!fe?.name} {...register(`families.${i}.name`)} />
                  <FieldError errors={[fe?.name]} />
                </Field>
                <Field data-invalid={!!fe?.include}>
                  <FieldLabel htmlFor={`fam-inc-${i}`} className="text-xs">
                    Include keywords
                  </FieldLabel>
                  <Textarea id={`fam-inc-${i}`} rows={2} aria-invalid={!!fe?.include} {...register(`families.${i}.include`)} />
                  <FieldError errors={[fe?.include]} />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`fam-exc-${i}`} className="text-xs">
                    Exclude keywords
                  </FieldLabel>
                  <Textarea id={`fam-exc-${i}`} rows={2} {...register(`families.${i}.exclude`)} />
                </Field>
                <div className="flex items-end md:pb-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={families.fields.length === 1}
                    onClick={() => families.remove(i)}
                    aria-label={`Remove family ${i + 1}`}
                  >
                    <Trash2Icon aria-hidden />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
        {err.families?.root?.message || err.families?.message ? (
          <FieldError>{err.families?.root?.message ?? err.families?.message}</FieldError>
        ) : null}
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={families.fields.length >= 10}
            onClick={() => families.append({ name: "", include: "", exclude: "" })}
          >
            <PlusIcon aria-hidden /> Add family
          </Button>
        </div>
      </FieldSet>

      <FieldSet>
        <FieldLegend>Seniority targets</FieldLegend>
        <FieldDescription>Used by the qualifier and the seniority-fit score.</FieldDescription>
        <Controller
          control={control}
          name="seniorityTargets"
          render={({ field }) => (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Seniority targets">
              {SENIORITIES.map((level) => {
                const checked = field.value.includes(level);
                return (
                  <Label
                    key={level}
                    htmlFor={`sen-${level}`}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-ui capitalize has-data-[state=checked]:border-foreground has-data-[state=checked]:font-semibold"
                  >
                    <Checkbox
                      id={`sen-${level}`}
                      checked={checked}
                      onCheckedChange={(v) =>
                        field.onChange(v ? [...field.value, level] : field.value.filter((x) => x !== level))
                      }
                    />
                    {level}
                  </Label>
                );
              })}
            </div>
          )}
        />
      </FieldSet>

      <FieldGroup className="grid gap-5 md:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="loc-inc">Locations to include</FieldLabel>
          <Input id="loc-inc" placeholder="e.g. remote, new york, london" {...register("locationsInclude")} />
          <FieldDescription>Comma-separated. Empty means any location.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="loc-exc">Locations to exclude</FieldLabel>
          <Input id="loc-exc" {...register("locationsExclude")} />
        </Field>
        <Field data-invalid={!!err.companySizeMin}>
          <FieldLabel htmlFor="size-min">Company size, minimum employees</FieldLabel>
          <Input id="size-min" inputMode="numeric" className="num" {...register("companySizeMin")} />
          <FieldError errors={[err.companySizeMin]} />
        </Field>
        <Field data-invalid={!!err.companySizeMax}>
          <FieldLabel htmlFor="size-max">Company size, maximum employees</FieldLabel>
          <Input id="size-max" inputMode="numeric" className="num" {...register("companySizeMax")} />
          <FieldError errors={[err.companySizeMax]} />
        </Field>
      </FieldGroup>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending || !formState.isDirty}>
          {pending ? "Saving…" : "Save ICP"}
        </Button>
        {formState.isDirty && !pending && (
          <Button type="button" variant="ghost" onClick={() => reset(defaultValues)}>
            Discard
          </Button>
        )}
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {formState.isDirty ? "Unsaved changes" : "All changes saved"}
        </p>
      </div>
    </form>
  );
}
