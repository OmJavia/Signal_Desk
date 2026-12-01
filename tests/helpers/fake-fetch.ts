import { readFileSync } from "node:fs";
import type { FetchLike } from "@/lib/http";

export type Route = { match: RegExp; status?: number; body?: unknown; headers?: Record<string, string>; times?: number };

/** A fetch double: routes by URL regex, records calls, can fail N times before succeeding. */
export function fakeFetch(routes: Route[]) {
  const calls: string[] = [];
  const used = new Map<Route, number>();
  const impl: FetchLike = async (url) => {
    calls.push(url);
    const route = routes.find((r) => r.match.test(url) && (r.times === undefined || (used.get(r) ?? 0) < r.times));
    if (!route) return new Response("not found", { status: 404 });
    used.set(route, (used.get(route) ?? 0) + 1);
    const body = typeof route.body === "string" ? route.body : JSON.stringify(route.body ?? {});
    return new Response(body, { status: route.status ?? 200, headers: route.headers });
  };
  return { fetch: impl, calls };
}

export const fixture = (name: string): unknown => JSON.parse(readFileSync(`tests/fixtures/ats/${name}`, "utf8"));
