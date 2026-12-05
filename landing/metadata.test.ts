import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");

test("landing/canister.yaml has the console variables", () => {
  const vars: Record<string, string> = {};
  let inside = false;
  for (const line of read("./canister.yaml").split("\n")) {
    if (/^\s*environment_variables:\s*$/.test(line)) {
      inside = true;
      continue;
    }
    if (inside && /^\S/.test(line)) inside = false;
    const m = inside ? line.match(/^\s+(\w+):\s*"([^"]*)"\s*$/) : null;
    if (m) vars[m[1]] = m[2];
  }
  assert.deepEqual(vars, {
    __META_PROJECT: "Analytics Landing Page",
    __META_NAME: "Website",
    __META_MAIN_CANISTER: "true",
    __META_ICON_PATH: "/icon.svg",
  });
});

test("landing/icp.yaml lists only the landing canister", () => {
  const listed = read("./icp.yaml")
    .split("\n")
    .map((l) => l.match(/^\s+-\s+(\S+)\s*$/)?.[1])
    .filter(Boolean);
  assert.deepEqual(listed, ["."]);
});
