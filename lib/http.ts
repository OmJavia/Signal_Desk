/**
 * The one HTTP helper for every external call (spec §15):
 *   - per-request timeout
 *   - retry with full jitter on 429 / 5xx / network errors, honouring Retry-After
 *   - per-host minimum interval (rate limit)
 *   - response size cap
 *   - structured JSON logs without query strings, headers or bodies
 *
 * Pure module (no `server-only`) so adapters and tests can use it directly.
 */

export type HttpOptions = {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  /** Retries after the first attempt. */
  retries?: number;
  /** Minimum milliseconds between requests to the same host. */
  minIntervalMs?: number;
  maxBytes?: number;
  /** Status codes that are an answer, not a failure (e.g. 404 for "board does not exist"). */
  acceptStatus?: number[];
};

export type HttpResponse = {
  status: number;
  url: string;
  headers: Headers;
  text: string;
  json<T = unknown>(): T;
};

export class HttpError extends Error {
  readonly status: number | null;
  readonly url: string;
  constructor(message: string, status: number | null, url: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.url = url;
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const DEFAULTS = { timeoutMs: 15_000, retries: 2, minIntervalMs: 1_000, maxBytes: 25 * 1024 * 1024 };
const MAX_RETRY_AFTER_MS = 30_000;

const lastRequestAt = new Map<string, number>();
const hostQueues = new Map<string, Promise<void>>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Serialises requests per host and spaces them by `minIntervalMs`. */
async function throttle(host: string, minIntervalMs: number) {
  const previous = hostQueues.get(host) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => (release = r));
  hostQueues.set(
    host,
    previous.then(() => mine),
  );
  await previous;
  const wait = (lastRequestAt.get(host) ?? 0) + minIntervalMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(host, Date.now());
  release();
}

export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  if (/^\d+$/.test(value.trim())) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

export function backoffMs(attempt: number, base = 500, cap = 8_000): number {
  return Math.floor(Math.random() * Math.min(cap, base * 2 ** attempt));
}

function log(event: Record<string, unknown>) {
  if (process.env.NODE_ENV === "test") return;
  console.log(JSON.stringify({ event: "http", ...event }));
}

async function readCapped(res: Response, maxBytes: number, url: string): Promise<string> {
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw new HttpError(`Response too large (${declared} bytes)`, res.status, url);
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new HttpError(`Response exceeded ${maxBytes} bytes`, res.status, url);
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function http(url: string, options: HttpOptions = {}, fetchImpl: FetchLike = fetch): Promise<HttpResponse> {
  const opts = { ...DEFAULTS, ...options };
  const { host, pathname } = new URL(url);
  const accept = new Set(opts.acceptStatus ?? []);

  for (let attempt = 0; ; attempt++) {
    const last = attempt >= opts.retries;
    await throttle(host, opts.minIntervalMs);
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
    try {
      let res: Response;
      try {
        res = await fetchImpl(url, {
          method: opts.method ?? "GET",
          headers: opts.headers,
          body: opts.body,
          signal: controller.signal,
          redirect: "follow",
        });
      } catch (err) {
        const aborted = (err as Error).name === "AbortError";
        const message = aborted ? `Timed out after ${opts.timeoutMs} ms (${host})` : `Network error (${host})`;
        log({ host, path: pathname, status: null, ms: Date.now() - started, attempt, error: message });
        if (last) throw new HttpError(message, null, url);
        await sleep(backoffMs(attempt));
        continue;
      }

      log({ host, path: pathname, status: res.status, ms: Date.now() - started, attempt });
      if (res.ok || accept.has(res.status)) {
        const text = await readCapped(res, opts.maxBytes, url);
        return { status: res.status, url: res.url || url, headers: res.headers, text, json: <T>() => JSON.parse(text) as T };
      }

      await res.body?.cancel();
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || last) throw new HttpError(`HTTP ${res.status} from ${host}`, res.status, url);
      const retryAfter = parseRetryAfter(res.headers.get("retry-after"));
      await sleep(retryAfter !== null ? Math.min(retryAfter, MAX_RETRY_AFTER_MS) : backoffMs(attempt));
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Test hook: forget per-host timing. */
export function resetHttpState() {
  lastRequestAt.clear();
  hostQueues.clear();
}
