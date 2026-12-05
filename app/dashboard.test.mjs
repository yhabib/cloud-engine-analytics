import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { setTimeout as nextTask } from "node:timers/promises";
import { runInNewContext } from "node:vm";
import { build as bundle } from "esbuild";
import { readStyle, tokenNames, usedVars, hasRawColor, cssRules } from "./css-helpers.mjs";
import { startTags } from "@cloud-engine-analytics/shared/html-helpers.mjs";
import { build } from "./build.mjs";
import * as customPicker from "./dashboard/custom-picker.js";
import * as markup from "@cloud-engine-analytics/shared/ui/html.ts";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "index.html"), "utf8");
const tags = startTags(html);

const find = (list, id) => list.find((t) => t.attrs.id === id);
const indexOfId = (list, id) => list.findIndex((t) => t.attrs.id === id);
const idsIn = (list) => new Set(list.map((t) => t.attrs.id).filter(Boolean));

function assertDropped(page) {
  const ids = idsIn(startTags(page));
  for (const id of ["sub", "legend"]) assert.ok(!ids.has(id), id);
  assert.doesNotMatch(page, /here now/);
}

test("links the stylesheet, the favicon and loads the bundle as a module", () => {
  const sheet = tags.find((t) => t.name === "link" && t.attrs.rel === "stylesheet");
  assert.equal(sheet?.attrs.href, "/styles.css");
  const icon = tags.find((t) => t.name === "link" && t.attrs.rel === "icon");
  assert.equal(icon?.attrs.href, "/icon.svg");
  const script = tags.find((t) => t.name === "script" && t.attrs.src);
  assert.equal(script?.attrs.src, "/dashboard.js");
  assert.equal(script.attrs.type, "module");
});

test("body class is dash", () => {
  assert.equal(tags.find((t) => t.name === "body").attrs.class, "dash");
});

test("one theme marker, before the stylesheet", () => {
  assert.equal(html.match(/<!-- shell:theme -->/g).length, 1);
  const sheetAt = html.search(/<link\b[^>]*rel="stylesheet"/);
  assert.ok(sheetAt > 0 && html.indexOf("<!-- shell:theme -->") < sheetAt);
});

test("source has the app-header marker before the message and no inline header", () => {
  assert.equal(html.match(/<!-- shell:app-header dashboard -->/g).length, 1);
  assert.ok(!tags.some((t) => t.name === "header"));
  assert.ok(html.indexOf("<!-- shell:app-header dashboard -->") < html.indexOf('id="message"'));
  assert.ok(html.indexOf('class="dash-wrap"') < html.indexOf("<!-- shell:app-header dashboard -->"));
});

test("has no tracker script, no inline style and no shell header marker", () => {
  assert.doesNotMatch(html, /tracker/);
  assert.equal(tags.filter((t) => t.name === "style").length, 0);
  assert.equal(tags.filter((t) => "style" in t.attrs).length, 0);
  assert.doesNotMatch(html, /shell:header/);
});

test("has the canister meta", () => {
  const meta = tags.find((t) => t.name === "meta" && t.attrs.name === "analytics-canister-id");
  assert.equal(meta?.attrs.content, "%ANALYTICS_ID%");
});

test("900px media block shows the nav behind the toggle", () => {
  const rules = cssRules(readStyle("dashboard"));
  const small = rules.filter((r) => r.media === "(max-width: 900px)");
  const open = small.find((r) => r.selectors.includes('.dash .dash-nav-toggle[aria-expanded="true"] + .dash-nav'));
  assert.equal(open?.decls.top, "100%");
  assert.equal(small.find((r) => r.selectors.includes(".dash .dash-nav-toggle"))?.decls.display, "inline-flex");
  assert.equal(
    rules.find((r) => r.media === null && r.selectors.includes(".dash .dash-nav-toggle"))?.decls.display,
    "none",
  );
});

test("has the upper part, h1, plot, axis and report", () => {
  assert.ok(tags.some((t) => t.attrs.class === "dash-sky"));
  assert.equal(find(tags, "say").name, "h1");
  for (const id of ["plot", "axis", "report"]) assert.ok(find(tags, id), id);
  assert.deepEqual(
    tags.filter((t) => "aria-live" in t.attrs).map((t) => t.attrs.id),
    ["spike"],
  );
  assert.equal(find(tags, "message").attrs.role, "status");
  assert.ok(indexOfId(tags, "plot") < indexOfId(tags, "axis"));
});

test("has the hidden metric row between the sentence and the plot, and no legend or sub line", () => {
  assert.ok(find(tags, "metrics").attrs.hidden);
  assert.ok(indexOfId(tags, "say") < indexOfId(tags, "metrics"));
  assert.ok(indexOfId(tags, "metrics") < indexOfId(tags, "plot"));
  assertDropped(html);
});

async function buildIndex() {
  const dir = mkdtempSync(join(tmpdir(), "dashboard-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: "aaaaa-bbbbb-ccccc-ddddd-cai" });
    return readFileSync(join(dir, "index.html"), "utf8");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const built = await buildIndex();
const bt = startTags(built);

test("built page has one auth button, no shell header, the footer and the settings link", () => {
  assert.equal(bt.filter((t) => t.attrs.id === "auth-button").length, 1);
  assert.ok(!bt.some((t) => t.attrs.class === "shell-header"));
  assert.ok(bt.some((t) => t.name === "footer" && t.attrs.class === "shell-footer"));
  const settings = find(bt, "settings-link");
  assert.equal(settings.attrs.href, "/settings/");
  assert.ok(settings.attrs["data-canister-link"]);
  assert.equal(bt.find((t) => t.name === "body").attrs.class, "dash");
  assert.ok(find(bt, "metrics").attrs.hidden);
  assert.doesNotMatch(built, /shell:/);
  assertDropped(built);
});

test("built page has the header: brand, nav, docs link, theme toggle before the help button", () => {
  const header = bt.findIndex((t) => t.name === "header" && t.attrs.class === "dash-top");
  assert.ok(header >= 0);
  const brand = bt.findIndex((t) => t.name === "a" && t.attrs.class === "dash-brand");
  assert.ok(brand > header);
  assert.equal(bt[brand].attrs.href, "/");
  assert.equal(bt[brand + 1].name, "img");
  assert.equal(bt[brand + 1].attrs.src, "/icon.svg");
  const current = bt.filter((t) => t.name === "a" && t.attrs["aria-current"] === "page");
  assert.equal(current.length, 1);
  assert.equal(current[0].attrs.href, "/");
  const docs = bt.find((t) => t.name === "a" && /\/docs\/|#readme$/.test(t.attrs.href ?? ""));
  assert.ok(docs && !docs.attrs["data-canister-link"]);
  assert.equal(find(bt, "help-button").attrs["aria-label"], "Keyboard shortcuts");
  assert.equal(find(bt, "help-panel").name, "div");
  const toggles = bt.filter((t) => t.attrs["data-theme-toggle"]);
  assert.equal(toggles.length, 1);
  assert.equal(toggles[0].name, "button");
  assert.ok(bt.indexOf(toggles[0]) < indexOfId(bt, "help-button"));
  assert.ok(indexOfId(bt, "help-button") < indexOfId(bt, "auth-button"));
});

test("nav toggle controls the nav and comes before it", () => {
  const toggle = find(bt, "nav-toggle");
  assert.equal(toggle.attrs["aria-controls"], "dash-nav");
  assert.equal(toggle.attrs["aria-expanded"], "false");
  assert.equal(find(bt, "dash-nav").name, "nav");
  assert.ok(indexOfId(bt, "nav-toggle") < indexOfId(bt, "dash-nav"));
});

test("dashboard.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("dashboard");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(css), false);
});

test("dashboard.css themes selection and focus ring", () => {
  const rules = cssRules(readStyle("dashboard"));
  const sel = rules.find((r) => r.selectors.includes(".dash ::selection"));
  assert.match(sel.decls.background ?? sel.decls["background-color"], /var\(--dash-accent\)/);
  assert.match(sel.decls.color, /var\(--dash-on-accent\)/);
  const focus = rules.find((r) => r.selectors.includes(".dash :focus-visible"));
  assert.match(focus.decls.outline, /2px solid var\(--dash-accent\)/);
  assert.equal(focus.decls["outline-offset"], "3px");
});

test("has every element main.js looks up by id", () => {
  const main = readFileSync(join(here, "dashboard", "main.js"), "utf8");
  const wanted = new Set([...main.matchAll(/\$\("([a-z-]+)"\)/g)].map((m) => m[1]));
  assert.ok(wanted.size >= 8);
  const present = idsIn(bt);
  for (const id of wanted) assert.ok(present.has(id), id);
});

test("the hidden #live button follows the h1", () => {
  const live = find(tags, "live");
  assert.equal(live.name, "button");
  assert.ok(live.attrs.hidden);
  assert.ok(indexOfId(tags, "say") < indexOfId(tags, "live"));
});

test("live.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("live");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(css), false);
});

test("the hidden #change paragraph sits after #live and before #metrics", () => {
  const change = find(tags, "change");
  assert.equal(change.name, "p");
  assert.ok(change.attrs.hidden);
  assert.ok(indexOfId(tags, "live") < indexOfId(tags, "change"));
  assert.ok(indexOfId(tags, "change") < indexOfId(tags, "metrics"));
});

test("the hidden #chart-caption paragraph sits after #axis and before #report", () => {
  const caption = find(tags, "chart-caption");
  assert.equal(caption.name, "p");
  assert.ok(caption.attrs.hidden);
  assert.ok(indexOfId(tags, "axis") < indexOfId(tags, "chart-caption"));
  assert.ok(indexOfId(tags, "chart-caption") < indexOfId(tags, "report"));
});

test("dashboard.css styles .dash-caption and hides it when [hidden]", () => {
  const css = readStyle("dashboard");
  const rules = cssRules(css);
  assert.ok(rules.some((r) => r.selectors.includes(".dash .dash-caption")));
  const hidden = rules.find((r) => r.selectors.some((s) => s.startsWith(".dash .dash-caption[hidden]")));
  assert.equal(hidden?.decls.display, "none");
  assert.equal(hasRawColor(css), false);
});

test("#report-status is a visually hidden status inside main, before #report", () => {
  const status = find(tags, "report-status");
  assert.equal(status.attrs.class, "visually-hidden");
  assert.equal(status.attrs.role, "status");
  const main = tags.findIndex((t) => t.name === "main");
  assert.ok(main >= 0 && main < tags.indexOf(status));
  assert.ok(tags.indexOf(status) < indexOfId(tags, "report"));
});

test("one #spike paragraph sits after #metrics", () => {
  assert.equal(tags.filter((t) => t.attrs.id === "spike").length, 1);
  const spike = find(tags, "spike");
  assert.equal(spike.name, "p");
  assert.equal(spike.attrs.class, "dash-spike");
  assert.equal(spike.attrs["aria-live"], "polite");
  assert.ok(!("style" in spike.attrs));
  assert.ok(indexOfId(tags, "metrics") < indexOfId(tags, "spike"));
});

test("the hidden #zone block sits after #axis with the switch and the note inside", () => {
  const zone = find(tags, "zone");
  assert.equal(zone.name, "div");
  assert.equal(zone.attrs.class, "dash-zone");
  assert.ok(zone.attrs.hidden);
  assert.ok(!("style" in zone.attrs));
  assert.ok(indexOfId(tags, "axis") < indexOfId(tags, "zone"));
  assert.ok(indexOfId(tags, "zone") < indexOfId(tags, "zone-switch-label"));
  assert.ok(indexOfId(tags, "zone-switch-label") < indexOfId(tags, "zone-switch"));
  assert.ok(indexOfId(tags, "zone-switch") < indexOfId(tags, "zone-note"));
  assert.ok(find(tags, "zone-switch-label").attrs.hidden);
  assert.equal(find(tags, "zone-switch-label").name, "label");
  assert.equal(find(tags, "zone-switch").attrs.type, "checkbox");
  assert.equal(find(tags, "zone-switch").attrs.class, "switch");
  assert.equal(find(tags, "zone-note").name, "p");
  const divStack = [];
  const parents = new Map();
  for (const [tag] of html.matchAll(/<\/?div\b[^>]*>/g)) {
    if (tag.startsWith("</")) {
      divStack.pop();
    } else {
      const [div] = startTags(tag);
      if (div.attrs.id) parents.set(div.attrs.id, divStack.at(-1));
      divStack.push(div);
    }
  }
  const wrap = parents.get("axis");
  assert.equal(wrap?.attrs.class, "dash-wrap");
  assert.equal(parents.get("zone"), wrap);
});

test("clicking Custom range in the range menu leaves the date picker open", async (t) => {
  const modules = {
    "@cloud-engine-analytics/shared/ui/html.ts": markup,
    "@cloud-engine-analytics/shared/api.js": {},
    "./controller.js": {
      createController: ({ render, todayDay }) => ({
        start() {
          const to = todayDay();
          const from = to - 6;
          render({
            site: "a",
            range: "7d",
            metric: "visitors",
            from,
            to,
            zone: "local",
            stats: { from, to, total: {}, days: [] },
            html: markup.html``,
          });
        },
      }),
    },
    "./custom-picker.js": customPicker,
  };
  const {
    outputFiles: [script],
  } = await bundle({
    entryPoints: [join(here, "dashboard/main.js")],
    bundle: true,
    format: "cjs",
    write: false,
    external: Object.keys(modules),
  });

  class Element extends EventTarget {
    children = [];
    style = {};
    classList = { add() {}, remove() {}, toggle() {} };
    setAttribute() {}
    removeAttribute() {}
    querySelector() {
      return null;
    }
    querySelectorAll() {
      return [];
    }
    contains(el) {
      return this === el || this.children.some((child) => child.contains(el));
    }
    appendChild(el) {
      el.parent = this;
      this.children.push(el);
    }
    replaceChildren(...children) {
      this.children = children;
    }
    remove() {
      this.parent.children = this.parent.children.filter((child) => child !== this);
      this.parent = null;
    }
    focus() {
      document.activeElement = this;
    }
    click() {
      // The browser keeps the propagation path even when a click removes the menu.
      const path = [];
      for (let node = this; node; node = node.parent) path.push(node);
      for (const node of path) {
        const event = new Event("click");
        Object.defineProperty(event, "target", { value: this });
        node.dispatchEvent(event);
      }
    }
  }
  const document = new Element();
  const elements = new Map([...idsIn(bt)].map((id) => [id, new Element()]));
  document.body = new Element();
  document.appendChild(document.body);
  document.getElementById = (id) => elements.get(id);
  document.createElement = () => Object.assign(new Element(), { ownerDocument: document });
  const say = elements.get("say");
  const chip = document.createElement("button");
  chip.dataset = { pick: "range" };
  chip.closest = () => chip;
  say.querySelector = (selector) => (selector === '[data-pick="range"]' ? chip : null);
  say.appendChild(chip);
  document.body.appendChild(say);

  t.after(customPicker.closeCustomPicker);
  runInNewContext(script.text, {
    document,
    window: { location: new URL("https://example.test/site/?id=a") },
    URLSearchParams,
    setTimeout,
    require: (id) => modules[id],
  });
  chip.click();
  const menu = document.body.children.find((el) => el.className === "pick-menu");
  const item = menu?.children.find((el) => el.children[0]?.textContent === "Custom range…");
  assert.ok(item);
  item.click();
  await nextTask(0);
  assert.equal(customPicker.isCustomPickerOpen(), true);
  document.body.click();
  assert.equal(customPicker.isCustomPickerOpen(), false);
});

test("zone.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("zone");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(css), false);
  assert.match(css, /var\(--color-text-muted\)/);
  const rules = cssRules(css);
  for (const sel of [".dash-zone", ".dash-zone-switch", ".dash-zone-note"])
    assert.ok(
      rules.some((r) => r.selectors.includes(sel)),
      sel,
    );
});
