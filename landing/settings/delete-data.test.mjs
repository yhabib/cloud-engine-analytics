import test from "node:test";
import assert from "node:assert/strict";
import { canConfirm, dialogHtml, confirmDelete } from "./delete-data.js";

test("canConfirm requires an exact match", () => {
  assert.equal(canConfirm("shop", "shop"), true);
  assert.equal(canConfirm("", "shop"), false);
  assert.equal(canConfirm("Shop", "shop"), false);
  assert.equal(canConfirm(" shop ", "shop"), false);
  assert.equal(canConfirm("sho", "shop"), false);
});

test("dialog html contains the escaped site id", () => {
  const html = dialogHtml(`a"<b>`);
  assert.match(html, /Delete all data of a&quot;&lt;b&gt;\?/);
  assert.ok(!html.includes("<b>"));
  assert.match(html, /autocomplete="off"/);
});

function mockCtx(deleteSiteData) {
  const notes = [];
  return { notes, client: { deleteSiteData }, notify: (t) => notes.push(t) };
}

test("confirmDelete deletes and notifies", async () => {
  const ids = [];
  const ctx = mockCtx(async (id) => void ids.push(id));
  assert.deepEqual(await confirmDelete(ctx, "shop"), { ok: true });
  assert.deepEqual(ids, ["shop"]);
  assert.deepEqual(ctx.notes, ["All data of shop deleted."]);
});

test("confirmDelete returns the error and does not notify", async () => {
  const ctx = mockCtx(async () => {
    throw new Error("not an owner");
  });
  assert.deepEqual(await confirmDelete(ctx, "shop"), { ok: false, error: "not an owner" });
  assert.deepEqual(ctx.notes, []);
});
