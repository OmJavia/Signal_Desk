/**
 * Lever Postings API: GET api.lever.co/v0/postings/{site}?mode=json
 * EU accounts answer on api.eu.lever.co; an unknown site returns 404 on the wrong region.
 */
import { z } from "zod";
import { htmlToText } from "./html.ts";
import { getJson, hostsOf, omit, parseDate, str } from "./shared.ts";
import { BoardNotFoundError, UnexpectedResponseError, type AtsProvider, type AtsRegion, type NormalizedJob } from "./types.ts";

const Job = z.looseObject({
  id: z.string().min(1),
  text: z.string().min(1),
  hostedUrl: z.string().nullish(),
  createdAt: z.number().nullish(),
  descriptionPlain: z.string().nullish(),
  additionalPlain: z.string().nullish(),
  lists: z.array(z.looseObject({ text: z.string().nullish(), content: z.string().nullish() })).nullish(),
  categories: z
    .looseObject({
      commitment: z.string().nullish(),
      department: z.string().nullish(),
      team: z.string().nullish(),
      location: z.string().nullish(),
      allLocations: z.array(z.string()).nullish(),
    })
    .nullish(),
});

const HOSTS: Record<AtsRegion, string> = { global: "https://api.lever.co", eu: "https://api.eu.lever.co" };

function describe(j: z.infer<typeof Job>): string | null {
  const parts = [str(j.descriptionPlain)];
  for (const list of j.lists ?? []) {
    const body = htmlToText(list.content);
    if (body) parts.push([str(list.text), body].filter(Boolean).join("\n"));
  }
  parts.push(str(j.additionalPlain));
  const text = parts.filter(Boolean).join("\n\n");
  return text ? text.slice(0, 20_000) : null;
}

export const lever: AtsProvider = {
  id: "lever",
  label: "Lever",
  async fetchBoard(token, region, ctx) {
    const order: AtsRegion[] = region === "eu" ? ["eu"] : ["global", "eu"];
    for (const r of order) {
      const res = await getJson(`${HOSTS[r]}/v0/postings/${encodeURIComponent(token)}?mode=json`, ctx);
      if (res.status === 404) continue;
      const body = res.json();
      if (!Array.isArray(body)) throw new UnexpectedResponseError("lever", "expected an array of postings");
      const jobs: NormalizedJob[] = [];
      let skipped = 0;
      for (const item of body) {
        const parsed = Job.safeParse(item);
        if (!parsed.success) {
          skipped++;
          continue;
        }
        const j = parsed.data;
        const c = j.categories ?? {};
        const locations = c.allLocations?.length ? c.allLocations.join("; ") : str(c.location);
        jobs.push({
          externalId: j.id,
          title: j.text.trim(),
          department: str(c.department) ?? str(c.team),
          location: locations,
          employmentType: str(c.commitment),
          url: str(j.hostedUrl),
          descriptionText: describe(j),
          postedAt: parseDate(j.createdAt),
          raw: omit(j, ["description", "descriptionBody", "descriptionBodyPlain", "lists", "additional", "opening"]),
        });
      }
      return { jobs, region: r, companyName: null, jobHosts: hostsOf(jobs.map((j) => j.url)), skipped };
    }
    throw new BoardNotFoundError("lever", token);
  },
};
