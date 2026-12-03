import { test } from "node:test";
import assert from "node:assert/strict";
import { createState, ownersListHtml, ownersHtml, loadOwners, addOwner, removeOwner } from "./owners.js";

function setup(owners, over = {}) {
  const calls = [];
  const ctx = {
    principal: "me-aaa",
    notify: (t) => calls.push(["notify", t]),
    restart: async () => calls.push(["restart"]),
    client: {
      getOwners: async () => (calls.push(["get"]), owners),
      addOwner: async (p) => calls.push(["add", p]),
      removeOwner: async (p) => calls.push(["remove", p]),
      ...over,
    },
  };
  return { ctx, calls, state: createState() };
}

test("list marks you and escapes", () => {
  const html = ownersListHtml(["me-aaa", "<b>x</b>"], "me-aaa", {});
  assert.match(html, /me-aaa<\/code> \(you\)/);
  assert.ok(!html.includes("<b>x</b>"));
  assert.match(html, /&lt;b&gt;/);
});

test("remove disabled with one owner", () => {
  assert.match(ownersListHtml(["me-aaa"], "me-aaa", {}), /disabled/);
  assert.ok(!/disabled/.test(ownersListHtml(["a", "b"], "a", {})));
});

test("confirm labels", () => {
  const html = ownersListHtml(["me-aaa", "b"], "me-aaa", { confirming: "b" });
  assert.match(html, /Confirm remove/);
  assert.match(ownersListHtml(["me-aaa", "b"], "me-aaa", { confirming: "me-aaa" }), /Remove yourself/);
});

test("empty input error", async () => {
  const { ctx, calls, state } = setup([]);
  await addOwner(ctx, state, "   ");
  assert.equal(state.formError, "Enter a principal.");
  assert.deepEqual(calls, []);
  assert.match(ownersHtml(state, "me"), /settings__error/);
});

test("add success", async () => {
  const { ctx, calls, state } = setup(["me-aaa"]);
  await addOwner(ctx, state, "  p-1  ");
  assert.deepEqual(calls, [["add", "p-1"], ["get"], ["notify", "Owner added."]]);
  assert.equal(state.input, "");
});

test("add error inline", async () => {
  const { ctx, calls, state } = setup([], { addOwner: async () => { throw new Error("invalid principal"); } });
  await addOwner(ctx, state, "x");
  assert.equal(state.formError, "invalid principal");
  assert.match(ownersHtml(state, "me"), /invalid principal/);
  assert.deepEqual(calls, []);
});

test("remove other", async () => {
  const { ctx, calls, state } = setup(["me-aaa"]);
  await removeOwner(ctx, state, "b");
  assert.deepEqual(calls, [["remove", "b"], ["get"], ["notify", "Owner removed."]]);
});

test("remove self", async () => {
  const { ctx, calls, state } = setup([]);
  await removeOwner(ctx, state, "me-aaa");
  assert.deepEqual(calls, [["remove", "me-aaa"], ["notify", "You are no longer an owner."], ["restart"]]);
});

test("load error and loading", async () => {
  const { ctx, state } = setup([], { getOwners: async () => { throw new Error("boom"); } });
  assert.match(ownersHtml(state, "me"), /Loading owners\.\.\./);
  await loadOwners(ctx, state);
  const html = ownersHtml(state, "me");
  assert.match(html, /settings__error">boom/);
  assert.match(html, /Retry/);
});
