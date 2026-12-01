"use client";

import { useActionState } from "react";
import { MailCheckIcon, TriangleAlertIcon } from "lucide-react";
import { Button, ChromaButton } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { devSignIn, sendMagicLink, type LoginState } from "./actions";

export function LoginForm({ mode, next, error }: { mode: "local" | "supabase"; next: string; error?: string }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(sendMagicLink, { status: "idle" });

  const alert = error ?? (state.status === "error" ? state.message : undefined);

  return (
    <div className="space-y-4">
      {alert && (
        <div role="alert" className="flex gap-2 rounded-lg border p-3 text-sm">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="font-medium">{alert}</p>
        </div>
      )}

      {mode === "local" ? (
        <form action={devSignIn}>
          <input type="hidden" name="next" value={next} />
          <ChromaButton type="submit" className="w-full">
            Continue as dev user
          </ChromaButton>
        </form>
      ) : state.status === "sent" ? (
        <div role="status" className="space-y-2 rounded-lg border p-4">
          <MailCheckIcon className="size-5" aria-hidden />
          <p className="font-medium">Check your email</p>
          <p className="text-sm text-muted-foreground">
            If <span className="font-medium text-foreground">{state.email}</span> is allowed to sign in, a link is on its way. It
            expires in one hour.
          </p>
        </div>
      ) : (
        <form action={formAction} className="space-y-4" noValidate>
          <input type="hidden" name="next" value={next} />
          <Field data-invalid={state.status === "error"}>
            <FieldLabel htmlFor="email">Work email</FieldLabel>
            <Input id="email" name="email" type="email" autoComplete="email" required autoFocus placeholder="you@company.com" />
            <FieldError />
          </Field>
          <ChromaButton type="submit" className="w-full" disabled={pending}>
            {pending ? "Sending link…" : "Email me a sign-in link"}
          </ChromaButton>
        </form>
      )}
    </div>
  );
}
