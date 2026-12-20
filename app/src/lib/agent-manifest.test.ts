import { expect, test } from "vitest";
import { agentManifest } from "./agent-manifest.ts";

const ID = "rrkah-fqaaa-aaaaa-aaaaq-cai";

test("names the analytics canister as the only canister", () => {
  const manifest = JSON.parse(agentManifest(ID, "on") ?? "");
  expect(manifest.version).toBe("1.0.0");
  expect(manifest.canisters).toHaveLength(1);
  expect(manifest.canisters[0]).toMatchObject({ id: ID, name: "analytics", role: "backend" });
  expect(manifest.canisters[0].description).toContain("get_api_doc");
});

test("is absent with no analytics ID, also with the switch on", () => {
  expect(agentManifest("", "on")).toBeNull();
});

test.each([undefined, "", "off", "true", "1", "yes"])("is off by default: absent with AGENT_MANIFEST=%s", (flag) => {
  expect(agentManifest(ID, flag)).toBeNull();
});

test.each(["on", "ON", " on "])("is present with AGENT_MANIFEST=%s", (flag) => {
  expect(agentManifest(ID, flag)).not.toBeNull();
});
