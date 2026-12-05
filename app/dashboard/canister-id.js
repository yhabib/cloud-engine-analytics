import { safeGetCanisterEnv } from "@icp-sdk/core/agent/canister-env";

const CANISTER_ID = /^[a-z2-7]{5}(-[a-z2-7]{1,5}){1,10}$/;

export function isCanisterId(text) {
  return typeof text === "string" && CANISTER_ID.test(text);
}

function valid(value) {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return CANISTER_ID.test(v) ? v : null;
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
