/** Greenhouse Job Board API: GET boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true */
import { z } from "zod";
import { htmlToText } from "./html.ts";
import { getJson, hostsOf, omit, parseDate, str } from "./shared.ts";
import { BoardNotFoundError, UnexpectedResponseError, type AtsProvider, type NormalizedJob } from "./types.ts";

const Job = z.looseObject({
  id: z.union([z.number(), z.string()]),
  title: z.string().min(1),
  absolute_url: z.string().nullish(),
  content: z.string().nullish(),
  company_name: z.string().nullish(),
  first_published: z.string().nullish(),
  updated_at: z.string().nullish(),
  location: z.looseObject({ name: z.string().nullish() }).nullish(),
  departments: z.array(z.looseObject({ name: z.string().nullish() })).nullish(),
});
const Response = z.looseObject({ jobs: z.array(z.unknown()) });

export const greenhouse: AtsProvider = {
  id: "greenhouse",
  label: "Greenhouse",
  async fetchBoard(token, _region, ctx) {
    const res = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`, ctx);
    if (res.status === 404) throw new BoardNotFoundError("greenhouse", token);
    const parsed = Response.safeParse(res.json());
    if (!parsed.success) throw new UnexpectedResponseError("greenhouse", "missing `jobs` array");

    const jobs: NormalizedJob[] = [];
    let skipped = 0;
    let companyName: string | null = null;
    for (const item of parsed.data.jobs) {
      const job = Job.safeParse(item);
      if (!job.success) {
        skipped++;
        continue;
      }
      const j = job.data;
      companyName ??= str(j.company_name);
      const departments = (j.departments ?? []).map((d) => str(d.name)).filter((d): d is string => !!d);
      jobs.push({
        externalId: String(j.id),
        title: j.title.trim(),
        department: departments.length ? departments.join(", ") : null,
        location: str(j.location?.name),
        employmentType: null,
        url: str(j.absolute_url),
        descriptionText: htmlToText(j.content),
        postedAt: parseDate(j.first_published) ?? parseDate(j.updated_at),
        raw: omit(j, ["content"]),
      });
    }
    return { jobs, region: "global", companyName, jobHosts: hostsOf(jobs.map((j) => j.url)), skipped };
  },
};
