import { test } from "node:test";
import assert from "node:assert/strict";
import { Html } from "@cloud-engine-analytics/shared/ui/html.ts";
import { createState, ownersListHtml, ownersHtml, loadOwners, addOwner, removeOwner } from "./owners.ts";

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
  const html = String(ownersListHtml(["me-aaa", "<b>x</b>"], "me-aaa", {}));
  assert.match(html, /me-aaa<\/code> \(you\)/);
  assert.ok(!html.includes("<b>x</b>"));
  assert.match(html, /&lt;b&gt;/);
});

test("remove disabled with one owner", () => {
  assert.match(String(ownersListHtml(["me-aaa"], "me-aaa", {})), /disabled/);
  assert.ok(!/disabled/.test(String(ownersListHtml(["a", "b"], "a", {}))));
});

test("confirm labels", () => {
  const html = String(ownersListHtml(["me-aaa", "b"], "me-aaa", { confirming: "b" }));
  assert.match(html, /Confirm remove/);
  assert.match(String(ownersListHtml(["me-aaa", "b"], "me-aaa", { confirming: "me-aaa" })), /Remove yourself/);
});

test("empty input error", async () => {
  const { ctx, calls, state } = setup([]);
  await addOwner(ctx, state, "   ");
  assert.equal(state.formError, "Enter a principal.");
  assert.deepEqual(calls, []);
  assert.match(String(ownersHtml(state, "me")), /settings__error/);
});

test("add success", async () => {
  const { ctx, calls, state } = setup(["me-aaa"]);
  await addOwner(ctx, state, "  p-1  ");
  assert.deepEqual(calls, [["add", "p-1"], ["get"], ["notify", "Owner added."]]);
  assert.equal(state.input, "");
});

test("add error inline", async () => {
  const { ctx, calls, state } = setup([], {
    addOwner: async () => {
      throw new Error("invalid principal");
    },
  });
  await addOwner(ctx, state, "x");
  assert.equal(state.formError, "invalid principal");
  assert.match(String(ownersHtml(state, "me")), /invalid principal/);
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
  const { ctx, state } = setup([], {
    getOwners: async () => {
      throw new Error("boom");
    },
  });
  assert.match(String(ownersHtml(state, "me")), /Loading owners\.\.\./);
  await loadOwners(ctx, state);
  const html = String(ownersHtml(state, "me"));
  assert.match(html, /settings__error">boom/);
  assert.match(html, /Retry/);
});

test("mount attaches listeners to a wrapper that replaceChildren drops", async () => {
  const { mount } = await import("./owners.ts");
  const makeEl = () => {
    const el = {
      children: [],
      listeners: {},
      isConnected: true,
      innerHTML: "",
      addEventListener(t, f) {
        el.listeners[t] ||= [];
        el.listeners[t].push(f);
      },
      appendChild(c) {
        el.children.push(c);
        c.isConnected = true;
      },
      replaceChildren() {
        el.children.forEach((c) => {
          c.isConnected = false;
        });
        el.children = [];
      },
      querySelector() {
        return null;
      },
    };
    return el;
  };
  const doc = { createElement: makeEl, activeElement: null };
  const root = makeEl();
  root.ownerDocument = doc;
  doc.createElement = () => {
    const e = makeEl();
    e.ownerDocument = doc;
    return e;
  };
  const calls = [];
  const mk = (name) => ({
    principal: "aaa",
    notify() {},
    restart: async () => {},
    client: {
      getOwners: async () => ["aaa", "bbb"],
      addOwner: async (p) => {
        calls.push([name, p]);
      },
    },
  });
  mount(root, mk("A"));
  root.replaceChildren();
  mount(root, mk("B"));
  assert.equal(Object.keys(root.listeners).length, 0);
  await new Promise((r) => setTimeout(r, 0));
  const wrapB = root.children[0];
  wrapB.listeners.input[0]({ target: { id: "owner-input", value: "ccc" } });
  wrapB.listeners.submit[0]({ preventDefault() {} });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls, [["B", "ccc"]]);
});

test("ownersHtml starts with the section heading and has no card title", () => {
  const html = String(ownersHtml(createState(), "me"));
  assert.ok(html.startsWith('<h2 class="settings__heading">Owners</h2>'));
  assert.doesNotMatch(html, /card__title/);
  assert.doesNotMatch(html, /card__header/);
});

test("owner renderers return Html and escape owner principals", () => {
  const principal = "<img src=x onerror=alert(1)>";
  const state = { ...createState(), loading: false, owners: [principal] };
  const escaped = "&lt;img src=x onerror=alert(1)&gt;";
  for (const result of [ownersListHtml(state.owners, principal), ownersHtml(state, principal)]) {
    assert.ok(result instanceof Html);
    assert.ok(String(result).includes(`<code>${escaped}</code>`));
    assert.ok(String(result).includes(`data-principal="${escaped}"`));
    assert.doesNotMatch(String(result), /<img/);
  }
});
