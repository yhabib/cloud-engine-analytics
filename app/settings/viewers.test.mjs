import { test } from "node:test";
import assert from "node:assert/strict";
import { isHtml } from "@cloud-engine-analytics/shared/ui/html.js";
import {
  createState,
  viewersListHtml,
  viewersBodyHtml,
  loadViewers,
  selectSite,
  updateSites,
  addViewer,
  removeViewer,
} from "./viewers.ts";

function setup(ids = ["first", "second"], client = {}) {
  const calls = [];
  const ctx = {
    sites: () => ids.map((id) => ({ id })),
    client: {
      listViewers: async (site) => {
        calls.push(["list", site]);
        return [];
      },
      addViewer: async (site, principal) => calls.push(["add", site, principal]),
      removeViewer: async (site, principal) => calls.push(["remove", site, principal]),
      ...client,
    },
  };
  const state = createState();
  const ready = updateSites(ctx, state, ctx.sites());
  return { ctx, state, calls, ready };
}

test("both renderers return Html", async () => {
  const { state, ready } = setup();
  assert.ok(isHtml(viewersListHtml([])));
  assert.ok(isHtml(viewersListHtml(["abc"])));
  assert.ok(isHtml(viewersBodyHtml(createState())));
  assert.ok(isHtml(viewersBodyHtml(state)));
  await ready;
  assert.ok(isHtml(viewersBodyHtml(state)));
});

test("escapes principals and renders one Remove button per viewer", () => {
  const html = String(viewersListHtml(["abc", '<b>"x"</b>']));
  assert.match(html, /<code>abc<\/code>/);
  assert.match(html, /<code>&lt;b&gt;&quot;x&quot;&lt;\/b&gt;<\/code>/);
  assert.match(html, /data-principal="&lt;b&gt;&quot;x&quot;&lt;\/b&gt;"/);
  assert.doesNotMatch(html, /<b>/);
  assert.equal((html.match(/>Remove<\/button>/g) ?? []).length, 2);
});

test("an empty list says there are no viewers", async () => {
  const { state, ready } = setup();
  assert.match(String(viewersBodyHtml(state)), /Loading viewers\.\.\./);
  await ready;
  assert.match(String(viewersBodyHtml(state)), /No viewers yet\./);
});

test("no sites shows a message without a form or a request", () => {
  const { state, calls } = setup([]);
  const html = String(viewersBodyHtml(state));
  assert.match(html, /No sites yet\./);
  assert.doesNotMatch(html, /<(?:form|select)\b/);
  assert.deepEqual(calls, []);
});

test("the select escapes site IDs and keeps their order", async () => {
  const { state, ready } = setup(['z<"', "a", "b"]);
  await ready;
  const html = String(viewersBodyHtml(state));
  assert.match(html, /<label[^>]* for="viewer-site">Site<\/label>/);
  assert.deepEqual(
    [...html.matchAll(/<option ([^>]+)>([^<]+)<\/option>/g)].map((m) => m.slice(1)),
    [
      ['value="z&lt;&quot;" selected', "z&lt;&quot;"],
      ['value="a"', "a"],
      ['value="b"', "b"],
    ],
  );
});

test("escapes markup in a site ID and form error", async () => {
  const { state, ready } = setup(['<b>"x"</b>']);
  await ready;
  state.view.formError = '<b>"x"</b>';
  const html = String(viewersBodyHtml(state));
  assert.match(
    html,
    /<option value="&lt;b&gt;&quot;x&quot;&lt;\/b&gt;" selected>&lt;b&gt;&quot;x&quot;&lt;\/b&gt;<\/option>/,
  );
  assert.match(html, /settings__error" role="alert">&lt;b&gt;&quot;x&quot;&lt;\/b&gt;<\/p>/);
});

test("add trims the principal, uses the selected site, and reloads", async () => {
  const { ctx, state, calls, ready } = setup();
  await ready;
  await selectSite(ctx, state, "second");
  await addViewer(ctx, state, "  viewer-1  ");
  assert.deepEqual(calls, [
    ["list", "first"],
    ["list", "second"],
    ["add", "second", "viewer-1"],
    ["list", "second"],
  ]);
  assert.equal(state.view.input, "");
});

test("empty input shows an error without making a call", async () => {
  const { ctx, state, calls, ready } = setup();
  await ready;
  await addViewer(ctx, state, "   ");
  assert.deepEqual(calls, [["list", "first"]]);
  assert.match(String(viewersBodyHtml(state)), /settings__error" role="alert">Enter a principal\./);
});

test("an add error is shown and keeps the input", async () => {
  const { ctx, state, calls, ready } = setup(undefined, {
    addViewer: async () => {
      throw new Error("invalid viewer");
    },
  });
  await ready;
  const adding = addViewer(ctx, state, '  <viewer>"  ');
  assert.match(String(viewersBodyHtml(state)), /disabled>Add<\/button>/);
  await adding;
  const html = String(viewersBodyHtml(state));
  assert.match(html, /settings__error" role="alert">invalid viewer/);
  assert.ok(html.includes('value="  &lt;viewer&gt;&quot;  "'));
  assert.deepEqual(calls, [["list", "first"]]);
});

test("remove uses the selected site and principal and reloads", async () => {
  const { ctx, state, calls, ready } = setup();
  await ready;
  const removing = removeViewer(ctx, state, "viewer-1");
  assert.match(String(viewersBodyHtml(state)), /disabled>Add<\/button>/);
  assert.match(String(viewersListHtml(["viewer-1"], state.busy)), /disabled>Remove<\/button>/);
  await removing;
  assert.deepEqual(calls, [
    ["list", "first"],
    ["remove", "first", "viewer-1"],
    ["list", "first"],
  ]);
});

test("a list error shows Retry and a new request can recover", async () => {
  let fail = true;
  const { ctx, state, ready } = setup(undefined, {
    listViewers: async () => {
      if (fail) throw new Error("not implemented");
      return ["viewer-1"];
    },
  });
  await ready;
  const html = String(viewersBodyHtml(state));
  assert.match(html, /settings__error" role="alert">not implemented/);
  assert.match(html, /data-action="retry">Retry<\/button>/);
  fail = false;
  await loadViewers(ctx, state);
  assert.match(String(viewersBodyHtml(state)), /<code>viewer-1<\/code>/);
});

test("changing the selected site loads its viewers and ignores a late answer for the previous site", async () => {
  const first = Promise.withResolvers();
  const { ctx, state, ready } = setup(undefined, {
    listViewers: (site) => (site === "first" ? first.promise : Promise.resolve(["current-viewer"])),
  });
  let rendered = "";
  const render = () => {
    rendered = String(viewersBodyHtml(state));
  };
  await selectSite(ctx, state, "second", render);
  assert.match(rendered, /<code>current-viewer<\/code>/);
  first.resolve(["late-viewer"]);
  await ready;
  assert.equal(String(viewersBodyHtml(state)), rendered);
  assert.doesNotMatch(rendered, /late-viewer/);
});

test("a refreshed site list preserves the selection or falls back to the first site", async () => {
  const { ctx, state, calls, ready } = setup();
  await ready;
  await selectSite(ctx, state, "second");
  await updateSites(ctx, state, [{ id: "new" }, { id: "second" }]);
  assert.match(String(viewersBodyHtml(state)), /value="second" selected/);
  await updateSites(ctx, state, [{ id: "new" }, { id: "first" }]);
  assert.match(String(viewersBodyHtml(state)), /value="new" selected/);
  assert.deepEqual(calls, [
    ["list", "first"],
    ["list", "second"],
    ["list", "new"],
  ]);
});
