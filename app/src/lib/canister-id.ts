import { safeGetCanisterEnv } from "@icp-sdk/core/agent/canister-env";
import { CANISTER_ID_PATTERN } from "./shared.ts";

export function isCanisterId(text: unknown): text is string {
  return typeof text === "string" && CANISTER_ID_PATTERN.test(text);
}

function valid(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return CANISTER_ID_PATTERN.test(v) ? v : null;
}

export type CanisterSources = {
  search?: string;
  built?: string | null;
  env?: Record<string, string | undefined> | null;
};

// A valid ?canister= wins, then the id built into the page, then the canister environment.
export function resolveCanisterId({ search, built, env }: CanisterSources = {}): string | null {
  const fromQuery = new URLSearchParams(search || "").get("canister");
  return valid(fromQuery) || valid(built) || valid(env?.["PUBLIC_CANISTER_ID:analytics"]) || null;
}

export function readCanisterEnv(): Record<string, string | undefined> {
  try {
    return (safeGetCanisterEnv() as Record<string, string | undefined> | undefined) || {};
  } catch {
    return {};
  }
}

// The canister ID of the page: the query parameter, else the meta tag of the build.
export function pageCanisterId(): string | null {
  const search = globalThis.location?.search ?? "";
  const meta = globalThis.document?.querySelector<HTMLMetaElement>('meta[name="analytics-canister-id"]');
  return resolveCanisterId({ search, built: meta?.content ?? "", env: readCanisterEnv() });
}
