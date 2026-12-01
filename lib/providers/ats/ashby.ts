/** Ashby Posting API: GET api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true */
import { z } from "zod";
import { htmlToText } from "./html.ts";
import { getJson, hostsOf, omit, parseDate, str } from "./shared.ts";
import { BoardNotFoundError, UnexpectedResponseError, type AtsProvider, type NormalizedJob } from "./types.ts";

const Job = z.looseObject({
  id: z.string().min(1),
  title: z.string().min(1),
  department: z.string().nullish(),
  team: z.string().nullish(),
  employmentType: z.string().nullish(),
  location: z.string().nullish(),
  secondaryLocations: z.array(z.looseObject({ location: z.string().nullish() })).nullish(),
  publishedAt: z.string().nullish(),
  isListed: z.boolean().nullish(),
  jobUrl: z.string().nullish(),
  descriptionPlain: z.string().nullish(),
  descriptionHtml: z.string().nullish(),
});
const Response = z.looseObject({ jobs: z.array(z.unknown()) });

export const ashby: AtsProvider = {
  id: "ashby",
  label: "Ashby",
  async fetchBoard(token, _region, ctx) {
    const res = await getJson(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}?includeCompensation=true`,
      ctx,
    );
    if (res.status === 404) throw new BoardNotFoundError("ashby", token);
    const parsed = Response.safeParse(res.json());
    if (!parsed.success) throw new UnexpectedResponseError("ashby", "missing `jobs` array");

    const jobs: NormalizedJob[] = [];
    let skipped = 0;
    for (const item of parsed.data.jobs) {
      const job = Job.safeParse(item);
      if (!job.success) {
        skipped++;
        continue;
      }
      const j = job.data;
      if (j.isListed === false) continue;
      const secondary = (j.secondaryLocations ?? []).map((l) => str(l.location)).filter((l): l is string => !!l);
      const location = [str(j.location), ...secondary].filter(Boolean).join("; ") || null;
      jobs.push({
        externalId: j.id,
        title: j.title.trim(),
        department: str(j.department) ?? str(j.team),
        location,
        employmentType: str(j.employmentType),
        url: str(j.jobUrl),
        descriptionText: str(j.descriptionPlain)?.slice(0, 20_000) ?? htmlToText(j.descriptionHtml),
        postedAt: parseDate(j.publishedAt),
        raw: omit(j, ["descriptionHtml", "descriptionPlain"]),
      });
    }
    return { jobs, region: "global", companyName: null, jobHosts: hostsOf(jobs.map((j) => j.url)), skipped };
  },
};
