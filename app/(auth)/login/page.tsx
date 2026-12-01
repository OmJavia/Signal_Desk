import { Suspense } from "react";
import type { Metadata } from "next";
import { Logo } from "@/components/app/logo";
import { env } from "@/lib/env";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  link_invalid: "That sign-in link is invalid or has expired. Request a new one.",
  no_workspace: "Your account is not a member of a workspace.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        <div className="space-y-3">
          <Logo className="size-9" />
          <div className="space-y-1">
            <h1 className="text-lg font-semibold tracking-tight">Sign in to SignalDesk</h1>
            <p className="text-sm text-muted-foreground">
              Hiring signals, grounded research and drafts you approve. Nothing is sent without you.
            </p>
          </div>
        </div>
        <Suspense fallback={<div className="h-36" />}>
          <LoginBody searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function LoginBody({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  // Read env only after a request-time API so it never runs during the static prerender.
  const mode = env().mode;
  const error = typeof params.error === "string" ? ERRORS[params.error] : undefined;
  const next = typeof params.next === "string" ? params.next : "/overview";
  return (
    <div className="space-y-8">
      <LoginForm mode={mode} next={next} error={error} />
      <p className="text-xs text-muted-foreground">
        {mode === "local"
          ? "Local mode: embedded database, single development user."
          : "We email you a one-time sign-in link. Only approved addresses receive one."}
      </p>
    </div>
  );
}
