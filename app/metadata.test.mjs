import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// Flat YAML reader: the `key: "value"` lines under environment_variables.
function envVars(text) {
  const vars = {};
  let inside = false;
  for (const line of text.split("\n")) {
    if (/^\s*#/.test(line) || !line.trim()) continue;
    if (/^\s*environment_variables:\s*$/.test(line)) {
      inside = true;
      continue;
    }
    if (inside && /^\S/.test(line)) inside = false;
    const m = inside && line.match(/^\s+(\w+):\s*"([^"]*)"\s*$/);
    if (m) vars[m[1]] = m[2];
  }
  return vars;
}

// The canisters listed in a project file: the `- name` lines.
function listed(text) {
  return text
    .split("\n")
    .map((l) => l.match(/^\s+-\s+(\S+)\s*$/)?.[1])
    .filter(Boolean);
}

test("app/canister.yaml has the console variables", () => {
  const vars = envVars(read("./canister.yaml"));
  assert.deepEqual(vars, {
    __META_PROJECT: "Cloud Engine Analytics",
    __META_NAME: "Dashboard",
    __META_MAIN_CANISTER: "true",
    __META_ICON_PATH: "/icon.svg",
  });
  assert.ok(!("__META_BASE_URL" in vars));
});

test("the analytics canister has the console variables", () => {
  assert.deepEqual(envVars(read("../canister/canister.yaml")), {
    __META_PROJECT: "Cloud Engine Analytics",
    __META_NAME: "Backend",
  });
});

test("the root project lists the canister and the app", () => {
  assert.deepEqual(listed(read("../icp.yaml")), ["canister", "app"]);
});
