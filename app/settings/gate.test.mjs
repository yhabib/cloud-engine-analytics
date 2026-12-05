import test from "node:test";
import assert from "node:assert/strict";
import { gateHtml } from "./gate.ts";
import { renderNotOwner } from "../dashboard/onboarding.js";

test("sign-in button only with signIn, disabled when busy", () => {
  assert.doesNotMatch(String(gateHtml({ gate: "x" })), /data-action="sign-in"/);
  const on = String(gateHtml({ gate: "x", signIn: true, busy: false }));
  assert.match(on, /data-action="sign-in"/);
  assert.doesNotMatch(on, /disabled/);
  assert.match(String(gateHtml({ gate: "x", signIn: true, busy: true })), /data-action="sign-in" disabled/);
});

test("retry button only with retry", () => {
  assert.match(String(gateHtml({ gate: "x", retry: true })), /data-action="retry"/);
  assert.doesNotMatch(String(gateHtml({ gate: "x" })), /data-action="retry"/);
});

test("gate text is escaped", () => {
  const html = String(gateHtml({ gate: "<b>&" }));
  assert.ok(html.startsWith("<p>&lt;b&gt;&amp;</p>"));
});

test("not-owner markup", () => {
  const n = { principal: "p-1", canisterId: "c1" };
  assert.equal(String(gateHtml({ notOwner: n, gate: "x" })), String(renderNotOwner(n)));
});

test("empty without gate", () => {
  assert.equal(String(gateHtml({ gate: "", signIn: true })), "");
});
