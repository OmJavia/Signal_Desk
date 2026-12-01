"use client";

import { CircleAlertIcon, InfoIcon, SearchCheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Textarea } from "@/components/ui/textarea";
import { addBoards, previewBoards, type BoardPreview } from "./actions";

const PROVIDER_LABEL = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby" } as const;

type Row = Extract<BoardPreview, { ok: true }> & { include: boolean; companyName: string; website: string; error?: string };

export function AddBoards({ autoFocus = false }: { autoFocus?: boolean }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [failures, setFailures] = useState<Extract<BoardPreview, { ok: false }>[]>([]);
  const [checking, startCheck] = useTransition();
  const [adding, startAdd] = useTransition();

  const selected = rows.filter((r) => r.include && !r.alreadyAdded);

  const check = () =>
    startCheck(async () => {
      if (!text.trim()) return;
      try {
        const { previews, truncated } = await previewBoards(text);
        setRows(
          previews
            .filter((p): p is Extract<BoardPreview, { ok: true }> => p.ok)
            .map((p) => ({ ...p, include: !p.alreadyAdded, companyName: p.suggestedName, website: p.suggestedDomain ?? "" })),
        );
        setFailures(previews.filter((p): p is Extract<BoardPreview, { ok: false }> => !p.ok));
        if (truncated) toast.info("Only the first 25 URLs were checked. Add the rest in a second batch.");
      } catch {
        toast.error("Couldn't check those URLs. Try again.");
      }
    });

  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch, error: undefined } : r)));

  const add = () =>
    startAdd(async () => {
      const chosen = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.include && !r.alreadyAdded);
      const result = await addBoards(
        chosen.map(({ r }) => ({
          provider: r.provider,
          token: r.token,
          region: r.region,
          sourceUrl: r.sourceUrl,
          companyName: r.companyName,
          website: r.website,
        })),
      );
      if (!result.ok) {
        if (result.rowErrors) {
          setRows((rs) =>
            rs.map((r, i) => {
              const pos = chosen.findIndex((c) => c.i === i);
              return pos >= 0 && result.rowErrors?.[pos] ? { ...r, error: result.rowErrors[pos] } : r;
            }),
          );
        }
        toast.error(result.message);
        return;
      }
      toast.success(`Added ${result.added} board${result.added === 1 ? "" : "s"}. Polling now…`, {
        description: result.skipped ? `${result.skipped} already existed and were skipped.` : undefined,
      });
      setRows([]);
      setFailures([]);
      setText("");
      router.refresh();
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Add careers pages</h2>
        </CardTitle>
        <CardDescription>Paste Greenhouse, Lever or Ashby board URLs, or a company careers page that embeds one.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Field>
          <FieldLabel htmlFor="board-urls">Careers URLs</FieldLabel>
          <Textarea
            id="board-urls"
            rows={4}
            value={text}
            autoFocus={autoFocus}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                check();
              }
            }}
            placeholder={"https://jobs.lever.co/company\nhttps://job-boards.greenhouse.io/company\nhttps://company.com/careers"}
            className="num text-ui"
            aria-describedby="board-urls-desc"
          />
          <FieldDescription id="board-urls-desc">
            One per line, up to 25. Each board is checked live before anything is saved.
          </FieldDescription>
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={check} disabled={checking || !text.trim()}>
            <SearchCheckIcon aria-hidden />
            {checking ? "Checking…" : "Check URLs"}
          </Button>
          <KbdGroup className="hidden text-muted-foreground sm:flex" aria-hidden>
            <Kbd>⌘</Kbd>
            <Kbd>↵</Kbd>
          </KbdGroup>
        </div>

        {(rows.length > 0 || failures.length > 0) && (
          <section aria-label="Check results" aria-live="polite" className="space-y-3">
            {rows.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {rows.map((r, i) => (
                  <li
                    key={`${r.provider}:${r.token}`}
                    className="grid gap-3 p-3 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.4fr)] md:items-start"
                  >
                    <Checkbox
                      checked={r.include && !r.alreadyAdded}
                      disabled={r.alreadyAdded}
                      onCheckedChange={(v) => update(i, { include: v === true })}
                      aria-label={`Add ${r.companyName || r.token}`}
                      className="mt-1"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">{PROVIDER_LABEL[r.provider]}</Badge>
                        <span className="num truncate text-ui font-medium">{r.token}</span>
                        {r.region === "eu" && <Badge variant="outline">EU</Badge>}
                        {r.alreadyAdded && <Badge variant="secondary">Already added</Badge>}
                      </div>
                      <p className="text-ui">
                        <span className="num font-medium">{r.openPostings}</span> open ·{" "}
                        <span className="num font-medium">{r.matching}</span> match your ICP ·{" "}
                        <span className="num font-medium">{r.matchingRecent}</span> posted in the last 45 days
                      </p>
                      {r.sampleTitles.length > 0 && (
                        <p className="truncate text-xs text-muted-foreground" title={r.sampleTitles.join(" · ")}>
                          {r.sampleTitles.join(" · ")}
                        </p>
                      )}
                    </div>
                    {!r.alreadyAdded && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field>
                          <FieldLabel htmlFor={`name-${i}`} className="text-xs">
                            Company name
                          </FieldLabel>
                          <Input
                            id={`name-${i}`}
                            value={r.companyName}
                            onChange={(e) => update(i, { companyName: e.target.value })}
                          />
                        </Field>
                        <Field data-invalid={!!r.error}>
                          <FieldLabel htmlFor={`site-${i}`} className="text-xs">
                            Company website
                          </FieldLabel>
                          <Input
                            id={`site-${i}`}
                            value={r.website}
                            placeholder="company.com"
                            aria-invalid={!!r.error}
                            onChange={(e) => update(i, { website: e.target.value })}
                          />
                          {r.error ? (
                            <FieldError>{r.error}</FieldError>
                          ) : (
                            <FieldDescription className="text-xs">
                              {r.suggestedDomain
                                ? "Detected from the job links. Check it."
                                : `${PROVIDER_LABEL[r.provider]} doesn't say. Enter it.`}
                            </FieldDescription>
                          )}
                        </Field>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {failures.length > 0 && (
              <ul className="space-y-2" aria-label="URLs that could not be added">
                {failures.map((f) => (
                  <li key={f.sourceUrl} className="flex gap-2 rounded-lg border border-dashed p-3 text-sm">
                    <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <div className="min-w-0">
                      <p className="num truncate text-ui font-medium">{f.sourceUrl}</p>
                      <p className="text-muted-foreground">{f.error}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={add} disabled={adding || selected.length === 0}>
                {adding ? "Adding…" : `Add ${selected.length} board${selected.length === 1 ? "" : "s"}`}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setRows([]);
                  setFailures([]);
                }}
              >
                Clear
              </Button>
              {selected.some((r) => !r.website.trim()) && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <InfoIcon className="size-3" aria-hidden /> Every selected board needs a company website.
                </p>
              )}
            </div>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
