/** Server-side access to the validated environment. See lib/env-core.ts for the schema. */
import "server-only";
import { parseEnv, type Env } from "./env-core";

export type { Env };

let cached: Env | undefined;
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
