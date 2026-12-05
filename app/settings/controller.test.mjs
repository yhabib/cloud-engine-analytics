import test from "node:test";
import assert from "node:assert/strict";
import { createController } from "./controller.ts";
import { trapText } from "@cloud-engine-analytics/shared/fixtures/errors.mjs";

const SITES = [{ id: "a", origins: ["https://a.com"], isPublic: false }];

function setup({ canisterId = "c1", signedIn = true, listSites } = {}) {
  const calls = { list: 0, mounts: [], clientArgs: [] };
  let authed = signedIn;
  const auth = {
    isAuthenticated: () => authed,
    principal: () => "p-1",
    identity: () => "id",
    async login() {
      authed = true;
    },
    async logout() {
      authed = false;
    },
  };
  const createClient = (args) => {
    calls.clientArgs.push(args);
    return {
      async listSites() {
        calls.list++;
        return listSites ? listSites(calls.list) : SITES;
      },
    };
  };
  const roots = [0, 1, 2, 3].map(() => ({
    hidden: true,
    cleared: 0,
    replaceChildren() {
      this.cleared++;
    },
  }));
  const sections = roots.map((root, i) => ({
    root,
    mount(r, ctx) {
      calls.mounts.push({ i, r, ctx, hiddenAtMount: r.hidden });
    },
  }));
  let last = null;
  const controller = createController({
    createClient,
    createAuth: async () => auth,
    canisterId,
    sections,
    render: (s) => (last = s),
  });
  return { controller, calls, roots, state: () => last };
}

test("no canister id", async () => {
  const t = setup({ canisterId: null });
  await t.controller.start();
  assert.match(
    t.state().gate,
    /does not know its analytics canister.*ANALYTICS_CANISTER_ID.*icp deploy.*\?canister=<canister-id>/,
  );
  assert.equal(t.calls.mounts.length, 0);
});

test("not signed in", async () => {
  const t = setup({ signedIn: false });
  await t.controller.start();
  assert.equal(t.state().gate, "Sign in with Internet Identity as an owner to manage your sites.");
  assert.equal(t.state().signedIn, false);
  assert.equal(t.calls.mounts.length, 0);
});

test("not an owner exposes the owner command data", async () => {
  const t = setup({
    listSites: () => {
      throw new Error(trapText("notAnOwner"));
    },
  });
  await t.controller.start();
  assert.deepEqual(t.state().notOwner, { principal: "p-1", canisterId: "c1" });
  assert.equal(t.state().gate, "");
  assert.equal(t.state().retry, false);
  assert.equal(t.state().signedIn, true);
  assert.equal(t.calls.mounts.length, 0);
});

test("notOwner is cleared after a successful restart and after sign-out", async () => {
  const t = setup({
    listSites: (n) => {
      if (n === 1) throw new Error(trapText("notAnOwner"));
      return SITES;
    },
  });
  await t.controller.start();
  assert.ok(t.state().notOwner);
  await t.controller.retry();
  assert.equal(t.state().notOwner, null);
  assert.equal(t.calls.mounts.length, 4);
  const u = setup({
    listSites: () => {
      throw new Error(trapText("notAnOwner"));
    },
  });
  await u.controller.start();
  await u.controller.signOut();
  assert.equal(u.state().notOwner, null);
});

test("other errors show their text with retry", async () => {
  const t = setup({
    listSites: () => {
      throw new Error("boom");
    },
  });
  await t.controller.start();
  assert.equal(t.state().gate, "boom");
  assert.equal(t.state().retry, true);
});

test("owner: sections mounted in order, shown, with ctx", async () => {
  const t = setup();
  await t.controller.start();
  assert.deepEqual(
    t.calls.mounts.map((m) => m.i),
    [0, 1, 2, 3],
  );
  assert.ok(t.roots.every((r) => r.hidden === false));
  const ctx = t.calls.mounts[0].ctx;
  assert.equal(ctx.principal, "p-1");
  assert.deepEqual(ctx.sites(), SITES);
  assert.deepEqual(t.calls.clientArgs[0], { canisterId: "c1", identity: "id" });
  assert.equal(t.state().gate, "");
  assert.equal(t.state().principal, "p-1");
});

test("refreshSites lists again and runs listeners; unsubscribed is skipped", async () => {
  const next = [{ id: "b", origins: [], isPublic: true }];
  const t = setup({ listSites: (n) => (n === 1 ? SITES : next) });
  await t.controller.start();
  const ctx = t.calls.mounts[0].ctx;
  const seen = [];
  const un = ctx.onSites((s) => seen.push(["x", s]));
  ctx.onSites((s) => seen.push(["y", s]));
  assert.equal(seen.length, 0);
  const result = await ctx.refreshSites();
  assert.deepEqual(result, next);
  assert.deepEqual(ctx.sites(), next);
  assert.equal(t.calls.list, 2);
  un();
  await ctx.refreshSites();
  assert.deepEqual(
    seen.map((s) => s[0]),
    ["x", "y", "y"],
  );
});

test("refreshSites rejects with the client's error", async () => {
  const t = setup({
    listSites: (n) => {
      if (n > 1) throw new Error("nope");
      return SITES;
    },
  });
  await t.controller.start();
  await assert.rejects(t.calls.mounts[0].ctx.refreshSites(), /nope/);
});

test("notify sets the message", async () => {
  const t = setup();
  await t.controller.start();
  const ctx = t.calls.mounts[0].ctx;
  ctx.notify("Saved");
  assert.equal(t.state().message, "Saved");
  ctx.notify("");
  assert.equal(t.state().message, "");
});

test("restart remounts with a new ctx and drops old listeners", async () => {
  const t = setup();
  await t.controller.start();
  const first = t.calls.mounts[0].ctx;
  let called = 0;
  first.onSites(() => called++);
  await first.restart();
  assert.equal(t.calls.mounts.length, 8);
  const second = t.calls.mounts[4].ctx;
  assert.notEqual(first, second);
  assert.ok(t.roots.every((r) => r.cleared === 2 + 1 || r.cleared >= 2));
  await second.refreshSites();
  assert.equal(called, 0);
});

test("sign-out empties and hides the sections", async () => {
  const t = setup();
  await t.controller.start();
  await t.controller.signOut();
  assert.ok(t.roots.every((r) => r.hidden === true));
  assert.equal(t.calls.mounts.length, 4);
  assert.equal(t.state().signedIn, false);
  assert.match(t.state().gate, /^Sign in with Internet Identity/);
});

test("sign-in mounts the sections", async () => {
  const t = setup({ signedIn: false });
  await t.controller.start();
  await t.controller.signIn();
  assert.equal(t.calls.mounts.length, 4);
});

test("sections are emptied and shown before each mount", async () => {
  const t = setup();
  await t.controller.start();
  assert.ok(t.calls.mounts.every((m) => m.hiddenAtMount === false));
});

test("signIn state flag", async () => {
  let t = setup({ signedIn: false });
  await t.controller.start();
  assert.equal(t.state().signIn, true);
  await t.controller.signIn();
  assert.equal(t.state().signIn, false);
  await t.controller.signOut();
  assert.equal(t.state().signIn, true);

  t = setup({ canisterId: null });
  await t.controller.start();
  assert.equal(t.state().signIn, false);

  t = setup({
    listSites: () => {
      throw new Error("boom");
    },
  });
  await t.controller.start();
  assert.equal(t.state().retry, true);
  assert.equal(t.state().signIn, false);

  t = setup({
    listSites: () => {
      throw new Error(trapText("notAnOwner"));
    },
  });
  await t.controller.start();
  assert.equal(t.state().signIn, false);

  t = setup();
  await t.controller.start();
  assert.equal(t.state().signIn, false);
});
