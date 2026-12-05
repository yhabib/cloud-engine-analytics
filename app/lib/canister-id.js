import { safeGetCanisterEnv } from "@icp-sdk/core/agent/canister-env";
import { CANISTER_ID_PATTERN } from "@cloud-engine-analytics/shared/canister-id-pattern.js";

export function isCanisterId(text) {
  return typeof text === "string" && CANISTER_ID_PATTERN.test(text);
}

function valid(value) {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return CANISTER_ID_PATTERN.test(v) ? v : null;
}

export function resolveCanisterId({ search, built, env } = {}) {
  const fromQuery = new URLSearchParams(search || "").get("canister");
  return (
    valid(fromQuery) ||
    valid(built) ||
    valid(env && env["PUBLIC_CANISTER_ID:analytics"]) ||
    null
  );
}

export function readCanisterEnv() {
  try {
    return safeGetCanisterEnv() || {};
  } catch {
    return {};
  }
}
