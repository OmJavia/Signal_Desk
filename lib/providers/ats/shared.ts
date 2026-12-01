import { http, type HttpResponse } from "../../http.ts";
import type { AtsContext } from "./types.ts";

export async function getJson(url: string, ctx: AtsContext, acceptStatus: number[] = [404]): Promise<HttpResponse> {
  return http(
    url,
    {
      headers: { "user-agent": ctx.userAgent, accept: "application/json" },
      timeoutMs: 25_000,
      retries: 2,
      minIntervalMs: 250,
      maxBytes: 40 * 1024 * 1024,
      acceptStatus,
    },
    ctx.fetch,
  );
}

export function parseDate(value: unknown): Date | null {
  if (typeof value === "number" && Number.isFinite(value)) return new Date(value);
  if (typeof value === "string" && value.trim()) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function hostsOf(urls: (string | null)[]): string[] {
  const hosts = new Set<string>();
  for (const u of urls) {
    if (!u) continue;
    try {
      hosts.add(new URL(u).hostname.toLowerCase());
    } catch {
      /* ignore malformed */
    }
  }
  return [...hosts];
}

export function omit<T extends Record<string, unknown>>(obj: T, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));
}

export const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
