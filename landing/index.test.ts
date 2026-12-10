import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { stylesDir, uiDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { RANGES } from "@cloud-engine-analytics/shared/range.ts";
import { build, trackerFile } from "./build.ts";
import { GITHUB_URL } from "@cloud-engine-analytics/shared/shell.mjs";
import { readStyle, tokenNames, usedVars, hasRawColor, cssRules } from "./css-helpers.ts";
import { startTags as rawStartTags, visibleText } from "./html-helpers.mjs";

// startTags comes from an untyped .mjs file, so its attrs are inferred as {}; give them their real shape.
type Tag = { name: string; attrs: Record<string, string | true | undefined> };
const startTags = (html: string): Tag[] => rawStartTags(html) as Tag[];

const here = dirname(fileURLToPath(import.meta.url));

const html = readFileSync(join(here, "index.html"), "utf8");
const tags = startTags(html);
const classes = (attrs: Tag["attrs"]): string[] => String(attrs.class ?? "").split(/\s+/);

// Extract the content of paired elements. Use startTags to read their attributes.
type Element = { attrs: Tag["attrs"]; contentStart: number; content?: string };
type ClosedElement = Element & { content: string };

function elements(markup: string, name: string): ClosedElement[] {
  const source = markup.replace(/<!--[\s\S]*?-->/g, "");
  const tags = new RegExp(`</?${name}(?=[\\s>])(?:"[^"]*"|'[^']*'|[^>"'])*>`, "gi");
  const open: Element[] = [];
  const found: Element[] = [];
  for (const match of source.matchAll(tags)) {
    if (match[0].startsWith("</")) {
      const element = open.pop();
      if (element) element.content = source.slice(element.contentStart, match.index);
    } else {
      const { attrs } = startTags(match[0])[0];
      const element = { attrs, contentStart: match.index + match[0].length };
      open.push(element);
      found.push(element);
    }
  }
  return found.filter((element): element is ClosedElement => element.content !== undefined);
}

const elementText = (element: ClosedElement): string => visibleText(element.content);
const labelledSection = (id: string): ClosedElement => {
  const section = elements(html, "section").find(({ attrs }) => attrs["aria-labelledby"] === id);
  assert.ok(section, id);
  return section;
};
const links = (markup: string) => elements(markup, "a").map(({ attrs, content }) => [attrs.href, visibleText(content)]);

test("index.html scripts: one inline theme script, one deferred classic tracker, four modules", () => {
  assert.equal(html.match(/<!-- shell:theme -->/g)?.length, 1);
  const scripts = tags.filter((t) => t.name === "script");
  const classic = scripts.filter((t) => t.attrs.type === undefined || t.attrs.type === "text/javascript");
  assert.equal(classic.length, 1);
  assert.equal(classic[0].attrs.src, "/tracker.js");
  assert.notEqual(classic[0].attrs.defer, undefined);
  assert.equal(classic[0].attrs["data-site-id"], "landing");
  assert.equal(classic[0].attrs["data-canister-url"], "%ANALYTICS_URL%");
  const others = scripts.filter((t) => !classic.includes(t));
  assert.deepEqual(
    others.map((t) => [t.attrs.type, t.attrs.src]),
    [
      ["module", "/ui/copy.js"],
      ["module", "/preview.js"],
      ["module", "/motion.js"],
      ["module", "/receipt.js"],
    ],
  );
});

test("page.css uses only tokens and no raw colour", () => {
  const css = readStyle("page");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
});

test("page.css wraps the long snippet", () => {
  const rules = cssRules(readStyle("page")).filter((r) => r.selectors.includes(".snippet--wrap"));
  assert.ok(rules.some((r) => r.decls["white-space"] === "pre-wrap"));
});

test("index.html has no placeholder wording", () => {
  assert.doesNotMatch(visibleText(html), /placeholder|sample/i);
  for (const { attrs } of tags) {
    for (const value of Object.values(attrs)) {
      if (typeof value === "string") assert.doesNotMatch(value, /placeholder|sample/i);
    }
  }
});

test("the first two sections of main are #zero and #receipt, and id receipt appears once", () => {
  const main = elements(html.replace(/<!--[\s\S]*?-->/g, ""), "main")[0];
  const sections = elements(main.content, "section");
  assert.deepEqual(
    sections.slice(0, 2).map(({ attrs }) => attrs.id),
    ["zero", "receipt"],
  );
  assert.equal(tags.filter((t) => t.attrs.id === "receipt").length, 1);
});

test("zero section: heading, six items", () => {
  const { content } = labelledSection("zero-title");
  const [h2] = elements(content, "h2");
  assert.equal(elementText(h2), "01 What you do not get");
  assert.ok(classes(h2.attrs).includes("land-eyebrow") && classes(h2.attrs).includes("land-rv"));
  assert.deepEqual(elements(content, "h3").map(elementText), [
    "0 cookies",
    "0 third parties",
    "0 IP addresses stored",
    "0 servers to run",
    "0 plans and fees",
    "0 hidden code",
  ]);
  assert.deepEqual(
    elements(content, "li").map((li) => elementText(elements(li.content, "p")[0])),
    [
      "The script sets no cookie and writes nothing to the browser. So you need no cookie banner for it.",
      "No other company receives a page view. Your own canister serves the script, and your own canister stores the numbers.",
      "The canister hashes the IP with a salt that changes each day. It never stores the IP, and it deletes the salt at 00:00 UTC.",
      "No virtual machine, no database, no backup job. Your engine runs two canisters like your other apps.",
      "This product has no plan, no fee for each page view and no cycles to top up. Your engine already runs it.",
      "You can read each line that counts a visit. The license is Apache 2.0.",
    ],
  );
});

test("receipt section: heading, paragraphs and slip", () => {
  const { content } = labelledSection("receipt-title");
  assert.deepEqual(elements(content, "h2").map(elementText), ["This is all that we kept about your visit."]);
  const texts = elements(content, "p").map(elementText);
  assert.ok(
    texts.includes(
      "The values on the receipt are real. Your browser read them just now, and they are what a page view sends to the canister. The canister stores them as one small row, without a name, an IP or an ID that lasts past the day.",
    ),
  );
  assert.ok(
    texts.includes(
      "At 00:00 UTC the canister deletes the salt of the day. After that, nobody can connect the row to you. Not your team, and not us.",
    ),
  );
  const slip = elements(content, "div").find(({ attrs }) => classes(attrs).includes("land-slip"));
  assert.ok(slip);
  assert.equal(slip.attrs["aria-label"], "Receipt for your visit");
  assert.deepEqual(elements(slip.content, "dt").map(elementText), [
    "Page",
    "Came from",
    "Language",
    "Time zone",
    "Device",
    "Browser",
    "System",
    "Cookies set",
    "Browser storage used",
    "IP addresses stored",
    "Companies informed",
  ]);
  const dd = Object.fromEntries(elements(slip.content, "dd").map((d) => [d.attrs.id, elementText(d)]));
  assert.deepEqual(dd, {
    "receipt-page": "/",
    "receipt-ref": "(direct)",
    "receipt-lang": "-",
    "receipt-tz": "-",
    "receipt-device": "-",
    "receipt-browser": "-",
    "receipt-os": "-",
    undefined: "0",
  });
  assert.ok(visibleText(slip.content).includes("PERSONAL DATA KEPT 0"));
  assert.ok(visibleText(slip.content).includes("Thank you for your visit. We forget you at midnight (UTC)."));
  const rows = elements(slip.content, "dl").flatMap((dl) => elements(dl.content, "div"));
  assert.equal(rows.length, 11);
  for (const row of rows) assert.ok(classes(row.attrs).includes("land-slip-ln"));
});

test("the built page has no take-from-visitor section and no land-ledger", async () => {
  const built = await builtIndex();
  assert.ok(!built.includes("What the script takes from a visitor."));
  assert.ok(!built.includes("land-ledger"));
  assert.ok(!built.includes("%TRACKER_KB%"));
});

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("tokens: slip colours in both themes and contrast of the dark band and the slip", () => {
  const tokens = readStyle("tokens");
  const light = tokens.slice(0, tokens.indexOf(':root[data-theme="dark"]'));
  const dark = tokens.slice(tokens.indexOf(':root[data-theme="dark"]'));
  for (const block of [light, dark]) {
    const value = (name: string): string => {
      const m = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(block);
      assert.ok(m, name);
      return m[1];
    };
    assert.ok(contrast(value("--dash-code-ink"), value("--dash-code")) >= 4.5);
    assert.ok(contrast(value("--dash-code-dim"), value("--dash-code")) >= 4.5);
    assert.ok(contrast(value("--dash-slip-ink"), value("--dash-slip")) >= 4.5);
  }
});

const codeText = (markup: string, id: string): string => {
  const code = elements(markup, "code").find(({ attrs }) => attrs.id === id);
  assert.ok(code, id);
  return code.content;
};
const codeLines = (h: string, id: string): string[] =>
  codeText(h, id)
    .replace(/<\/?em>/g, "")
    .split("\n")
    .map((l: string) => visibleText(l))
    .filter(Boolean);

const decode = (s: string): string =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
const installSection = (): ClosedElement => {
  const install = elements(html, "section").find(({ attrs }) => attrs.id === "install");
  assert.ok(install, "#install");
  return install;
};
const DEPLOY_LINES = (url: string): string[] => [
  `curl -fsSLO ${url}/releases/latest/download/cloud-engine-analytics.tar.gz`,
  "mkdir analytics && tar -xzf cloud-engine-analytics.tar.gz -C analytics",
  "cd analytics",
  "icp deploy -e ic --engine <your-engine>",
];

test("install section: eyebrow, heading, four steps, needs line and guide link", () => {
  const install = installSection();
  const tags = startTags(install.content);
  assert.equal(tags.filter((t) => t.name === "ol").length, 1);
  assert.ok(tags.some((t) => t.name === "ol" && classes(t.attrs).includes("land-steps")));
  const h3s = elements(install.content, "h3").map(elementText);
  assert.deepEqual(h3s, [
    "Deploy the release to your engine",
    "Make yourself an owner",
    "Add your site",
    "Add the script tag",
  ]);
  const text = elementText(install);
  for (const s of [
    "05 Install",
    "One download. One command. No build.",
    "The release is built and ready. The command creates two canisters, the backend and the dashboard.",
    "Open the dashboard and sign in. It shows one command with your principal. Run it one time.",
    "In the dashboard, add a site and the origins that can send data.",
    "Put one tag in the head of your pages. It counts the first load and each route change.",
    "You need the icp CLI and an engine admin account. You do not need git, Node.js or a compiler.",
  ])
    assert.ok(text.includes(s), s);
  assert.ok(
    links(install.content).some(
      ([href, label]) => href === "/docs/index.html#install-title" && label === "Read the install guide",
    ),
  );
  for (const s of ["git clone", "You need:", "install-tools", "install-commands", "install-owner", "add_owner"])
    assert.ok(!install.content.includes(s), s);
});

test("install section: Copy buttons point to existing code ids", () => {
  const install = installSection();
  const ids = new Set(
    startTags(install.content)
      .filter((t) => t.name === "code")
      .map((t) => t.attrs.id),
  );
  const buttons = elements(install.content, "button");
  assert.deepEqual(
    buttons.map(({ attrs }) => attrs["data-copy"]),
    ["install-deploy", "install-snippet"],
  );
  for (const b of buttons) {
    assert.ok(ids.has(b.attrs["data-copy"] as string));
    assert.equal(b.attrs.type, "button");
    assert.equal(elementText(b), "Copy");
  }
});

test("built install terminal matches the docs page and the deploy copy source", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, {
      ANALYTICS_CANISTER_ID: "aaaaa-aa",
      APP_CANISTER_ID: "ccccc-cc",
    });
    const built = readFileSync(join(out, "index.html"), "utf8");
    const docs = readFileSync(join(out, "docs", "index.html"), "utf8");
    assert.ok(elements(docs, "h2").some(({ attrs }) => attrs.id === "install-title"));
    const strip = (s: string) => decode(s.replace(/<\/?em>/g, ""));
    const bundle = strip(codeText(docs, "docs-bundle")).split("\n");
    const install = elements(built, "section").find(({ attrs }) => attrs.id === "install");
    assert.ok(install);
    const pre = elements(install.content, "pre")[0].content;
    const cmds = pre
      .replace(/<code id="install-snippet">[\s\S]*?<\/code>/, "")
      .replace(/<span class="land-term-c">[^\n]*?<\/span>/g, "")
      .replace(/<span class="land-term-p"[^>]*>\$ <\/span>/g, "$ ")
      .split("\n")
      .filter((l) => l.startsWith("$ "))
      .map((l) => strip(l.slice(2)));
    assert.equal(cmds.length, 4);
    for (const c of cmds) assert.ok(bundle.includes(c), c);
    assert.equal(strip(codeText(built, "install-snippet")), strip(codeText(docs, "docs-snippet")));
    assert.equal(decode(codeText(built, "install-deploy")), DEPLOY_LINES(GITHUB_URL).join("\n"));
    assert.ok(built.includes(`${GITHUB_URL}/releases/latest/download/cloud-engine-analytics.tar.gz`));
    assert.ok(!built.includes("%"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("landing.css: the terminal scrolls inside itself and the prompt is not selectable", () => {
  const rules = cssRules(readStyle("landing"));
  const decls = (sel: string) => rules.filter((r) => r.selectors.includes(sel)).map((r) => r.decls);
  const has = (sel: string, prop: string, value: string) => decls(sel).some((d) => d[prop] === value);
  assert.ok(has(".land .land-term pre", "overflow-x", "auto"));
  assert.ok(has(".land .land-term-p", "user-select", "none"));
});

test("the snippet never names the landing canister or %LANDING_URL%", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, {
      ANALYTICS_CANISTER_ID: "aaaaa-aa",
      LANDING_CANISTER_ID: "bbbbb-bb",
      APP_CANISTER_ID: "ccccc-cc",
    });
    const built = readFileSync(join(out, "index.html"), "utf8");
    const code = codeText(built, "install-snippet");
    assert.ok(!code.includes("https://bbbbb-bb.icp.net") && !code.includes("%LANDING_URL%"));
    assert.ok(!codeText(html, "install-snippet").includes("%LANDING_URL%"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("features: the dashboard grid of seven cells", () => {
  assert.doesNotMatch(html, /What you can read\./);
  assert.ok(!html.includes("land-strip"));
  assert.ok(html.indexOf('<section id="compare"') < html.indexOf('<section id="features"'));
  const { content } = labelledSection("features-title");
  assert.ok(content.includes('<p class="land-eyebrow"><b>04</b> The dashboard</p>'));
  assert.deepEqual(elements(content, "h2").map(elementText), ["One page. One sentence. Each number that you need."]);
  const cells = elements(content, "div").filter(({ attrs }) => classes(attrs).includes("land-cell"));
  assert.equal(cells.length, 7);
  assert.deepEqual(
    cells.map((c) => elementText(elements(c.content, "h3")[0])),
    [
      "A sentence, not a wall of charts",
      "Now",
      "Where they come from",
      "What they read",
      "What they do",
      "What changed",
      "Who can see it",
    ],
  );
  for (const cell of cells) {
    assert.ok(classes(cell.attrs).includes("land-rv"));
    assert.equal(elements(cell.content, "p").length, 1);
  }
  const uis = elements(content, "div").filter(({ attrs }) => classes(attrs).includes("land-ui"));
  assert.equal(uis.length, 7);
  for (const ui of uis) assert.ok(ui.attrs["aria-hidden"] === "true" || ui.attrs["aria-label"]);
  assert.deepEqual(
    elements(content, "kbd").map(elementText),
    RANGES.map((r) => r.key),
  );
  assert.ok(content.includes('<span class="land-st land-st-soon">Coming</span> Page exclusion.'));
  assert.ok(
    content.includes("<p>Top pages, entry pages, exit pages, bounce rate. Path patterns keep IDs out of the data.</p>"),
  );
  const rules = cssRules(readStyle("landing"));
  const bento = rules.find((r) => r.media === null && r.selectors.includes(".land .land-bento"))?.decls;
  assert.equal(bento?.["grid-template-columns"], "repeat(6, minmax(0, 1fr))");
  assert.equal(bento?.gap, "14px");
  const narrow = rules.find((r) => r.media === "(max-width: 900px)" && r.selectors.includes(".land .land-bento"));
  assert.equal(narrow?.decls["grid-template-columns"], "minmax(0, 1fr)");
});

test("what it cannot do: four limits", () => {
  const section = labelledSection("limits-title");
  assert.equal(section.attrs.id, "limits");
  const { content } = section;
  const eyebrow = elements(content, "p").find(({ attrs }) => classes(attrs).includes("land-eyebrow"));
  assert.ok(eyebrow);
  assert.equal(elementText(eyebrow), "07 Honest limits");
  assert.deepEqual(elements(content, "h2").map(elementText), ["What it cannot do."]);
  assert.deepEqual(elements(content, "h3").map(elementText), [
    "Countries are approximate",
    "Numbers are estimates",
    "The IP passes through",
    "100,000 visitors a day for each site",
  ]);
  assert.equal(elements(content, "p").filter(({ attrs }) => !classes(attrs).includes("land-eyebrow")).length, 4);
  const text = visibleText(content);
  assert.ok(text.includes("at most 100000 distinct visitors per day of the site"));
  assert.ok(text.includes("The canister now stores the country from the IP"));
  assert.ok(text.includes("dashboard still shows the country from the browser time zone"));
  assert.ok(text.includes("The canister looks up the country and hashes the IP, and never stores the IP."));
});

test("compare section: eyebrow, heading and three routes", () => {
  const section = labelledSection("compare-title");
  assert.equal(section.attrs.id, "compare");
  const eyebrow = elements(section.content, "p").find(({ attrs }) => classes(attrs).includes("land-eyebrow"));
  assert.ok(eyebrow);
  assert.equal(elementText(eyebrow), "03 Where a page view goes");
  const h2 = elements(section.content, "h2").find(({ attrs }) => attrs.id === "compare-title");
  assert.ok(h2);
  assert.equal(elementText(h2), "A typical analytics tool sends it away. This one keeps it at home.");
  const routes = elements(section.content, "div").filter(({ attrs }) => classes(attrs).includes("land-route"));
  assert.equal(routes.length, 3);
  const count = (route: ClosedElement, cls: string) =>
    elements(route.content, "li").filter(({ attrs }) => classes(attrs).includes(cls)).length;
  for (const route of routes) {
    const lists = elements(route.content, "ol");
    assert.equal(lists.length, 1);
    assert.ok(classes(lists[0].attrs).includes("land-hops"));
  }
  const arrows = elements(section.content, "li").filter(({ attrs }) => classes(attrs).includes("land-hop-arrow"));
  assert.ok(arrows.length > 0);
  for (const { attrs } of arrows) assert.equal(attrs["aria-hidden"], "true");
  assert.deepEqual(
    routes.map((r) => count(r, "land-hop-warn")),
    [3, 1, 0],
  );
  assert.deepEqual(
    routes.map((r) => count(r, "land-hop-me")),
    [0, 0, 1],
  );
  assert.ok(classes(routes[2].attrs).includes("land-route-ours"));
});

test("compare section: table, groups, rows and statuses", () => {
  const { content } = labelledSection("compare-title");
  const wrappers = elements(content, "div").filter(({ attrs }) => classes(attrs).includes("land-cmp-scroll"));
  assert.equal(wrappers.length, 1);
  const [wrap] = wrappers;
  assert.equal(wrap.attrs.tabindex, "0");
  assert.equal(wrap.attrs.role, "region");
  assert.ok(String(wrap.attrs["aria-label"]).length > 0);
  const tables = elements(wrap.content, "table");
  assert.equal(tables.length, 1);
  assert.ok(classes(tables[0].attrs).includes("land-cmp"));
  const rows = elements(tables[0].content, "tr");
  const groups = rows.filter(({ attrs }) => classes(attrs).includes("land-cmp-grp"));
  assert.deepEqual(groups.map(elementText), [
    "Where we are different",
    "Where we are equal",
    "Where a typical tool does more today",
  ]);
  const features = rows.filter(({ content }) => elements(content, "th").some(({ attrs }) => attrs.scope === "row"));
  assert.equal(features.length, 20);
  for (const row of features) assert.equal(elements(row.content, "td").length, 3);
  const words: Record<string, string> = {
    yes: "Yes",
    part: "Partly",
    soon: "Coming",
    no: "No",
  };
  const spans = elements(content, "span").filter(({ attrs }) => classes(attrs).includes("land-st"));
  assert.ok(spans.length > 0);
  for (const span of spans) {
    const kinds = Object.keys(words).filter((k) => classes(span.attrs).includes(`land-st-${k}`));
    assert.equal(kinds.length, 1);
    assert.equal(elementText(span), words[kinds[0]]);
  }
  const rowByName = (name: string) => {
    const found = features.find((row) => elementText(elements(row.content, "th")[0]) === name);
    assert.ok(found, name);
    return found;
  };
  const order = rows.map((r) =>
    classes(r.attrs).includes("land-cmp-grp") ? elementText(r) : elementText(elements(r.content, "th")[0]),
  );
  const equalAt = order.indexOf("Where we are equal");
  const moreAt = order.indexOf("Where a typical tool does more today");
  const lastCell = (name: string) => elements(rowByName(name).content, "td")[2];
  const inEqual = (name: string) => order.indexOf(name) > equalAt && order.indexOf(name) < moreAt;
  const duration = lastCell("Visit duration, entry pages");
  assert.ok(inEqual("Visit duration, entry pages"));
  assert.ok(duration.content.includes("land-st-yes"));
  assert.ok(!duration.content.includes("land-st-soon"));
  const exclusion = lastCell("Page exclusion");
  assert.ok(order.indexOf("Page exclusion") > moreAt);
  assert.equal(elementText(elements(exclusion.content, "span")[0]), "Coming");
  assert.ok(exclusion.content.includes("land-st-soon"));
  assert.ok(!exclusion.content.includes("land-st-yes"));
  const filter = lastCell("Filter by a click on a row");
  assert.ok(inEqual("Filter by a click on a row"));
  assert.equal(order.indexOf("Filter by a click on a row"), moreAt - 1);
  assert.ok(filter.content.includes("land-st-yes"));
  assert.ok(elementText(filter).endsWith("For the last 90 days."));
  const country = lastCell("Country of a visitor");
  assert.ok(country.content.includes("land-st-part"));
  assert.ok(elementText(country).includes("Stored from the IP; dashboard still shows the time zone."));
  for (const row of features) {
    const at = rows.indexOf(row);
    if (at <= equalAt) continue;
    const cell = elements(row.content, "td")[2];
    assert.equal(elements(cell.content, "span").filter(({ attrs }) => classes(attrs).includes("land-st")).length, 1);
  }
  const script = features.find((row) => elementText(elements(row.content, "th")[0]).startsWith("Script domain"));
  assert.ok(script);
  assert.ok(links(script.content).some(([href]) => href === "/docs/index.html#csp-title"));
});

test("the page names no other analytics product", () => {
  assert.doesNotMatch(html, otherProducts);
});

test("the built page has no for-title or why-title section", async () => {
  const built = await builtIndex();
  for (const tag of startTags(built)) {
    assert.ok(!["for-title", "why-title"].includes(String(tag.attrs.id)));
    assert.ok(!["for-title", "why-title"].includes(String(tag.attrs["aria-labelledby"])));
  }
});

test("landing.css: the table scrolls on its own and the routes stack on a phone", () => {
  const rules = cssRules(readStyle("landing"));
  const find = (sel: string, media: string | null) =>
    rules.find((r) => r.media === media && r.selectors.includes(sel))?.decls;
  assert.equal(find(".land .land-cmp-scroll", null)?.["overflow-x"], "auto");
  assert.ok(find(".land .land-cmp", null)?.["min-width"]);
  assert.equal(find(".land .land-route", "(max-width: 600px)")?.["grid-template-columns"], "1fr");
});

test("cost section: three zeros and a note", () => {
  const section = labelledSection("cost-title");
  assert.equal(section.attrs.id, "cost");
  const eyebrow = elements(section.content, "p").find(({ attrs }) => classes(attrs).includes("land-eyebrow"));
  assert.ok(eyebrow);
  assert.equal(elementText(eyebrow), "06 Cost");
  assert.deepEqual(elements(section.content, "h2").map(elementText), ["Unlimited page views. No extra bill."]);
  const norm = (e: ClosedElement) => elementText(e).replace(/\s+/g, " ").trim();
  assert.deepEqual(elements(section.content, "h3").map(norm), [
    "0 plans",
    "0 fees for each event",
    "0 cycles to top up",
  ]);
  const facts = elements(section.content, "div").filter(({ attrs }) => classes(attrs).includes("land-fact"));
  assert.deepEqual(
    facts.map((f) => elementText(elements(f.content, "p")[0])),
    [
      "This product has no plan and no tier. Each feature is in each install.",
      "A busy day costs the same as a quiet day. Count each page view.",
      "On a cloud engine, the canisters need no cycles. There is no balance to watch.",
    ],
  );
  const note = elements(section.content, "p").find(({ attrs }) => classes(attrs).includes("land-note"));
  assert.ok(note);
  assert.equal(
    elementText(note),
    "Your engine already runs the app. Analytics adds no plan, no fee for each event and no cycles. You pay for your engine, and that is all.",
  );
});

test("the built page names no cycle amount", async () => {
  const built = await builtIndex();
  for (const word of ["XDR", "million cycles", "trillion cycles"]) assert.ok(!built.includes(word), word);
});

test("faq section: six questions", () => {
  const section = labelledSection("faq-title");
  assert.equal(section.attrs.id, "faq");
  const eyebrow = elements(section.content, "p").find(({ attrs }) => classes(attrs).includes("land-eyebrow"));
  assert.ok(eyebrow);
  assert.equal(elementText(eyebrow), "08 Questions");
  assert.deepEqual(elements(section.content, "h2").map(elementText), ["Before you install."]);
  const details = elements(section.content, "details");
  assert.equal(details.length, 6);
  for (const d of details) assert.equal(elements(d.content, "summary").length, 1);
  assert.deepEqual(
    details.map((d) => elementText(elements(d.content, "summary")[0])),
    [
      "What is a cloud engine?",
      "Can I count a site that does not run on my engine?",
      "Do I need a cookie banner?",
      "Who can see my numbers?",
      "How do I upgrade?",
      "Can I build it from the source?",
    ],
  );
  assert.deepEqual(
    details.map((d) => d.attrs.open !== undefined),
    [true, false, false, false, false, false],
  );
  assert.deepEqual(links(section.content), [
    ["https://opencloud.org", "Open Cloud"],
    ["/docs/index.html#origins-title", "allowed origins"],
    ["/docs/index.html#upgrade", "upgrade"],
    ["/docs/index.html#install-title", "The docs"],
  ]);
  assert.doesNotMatch(elementText(section), otherProducts);
});

test("main sections come in order", () => {
  const main = elements(html, "main")[0];
  const ids: string[] = [];
  let depth = 0;
  for (const m of main.content.matchAll(/<(\/?)section\b([^>]*)>/g)) {
    if (m[1]) depth--;
    else {
      if (depth === 0) ids.push(/\bid="([^"]*)"/.exec(m[2])?.[1] ?? "");
      depth++;
    }
  }
  assert.deepEqual(ids, ["zero", "receipt", "compare", "features", "install", "cost", "limits", "faq"]);
});

test("landing.css: the cost box is one column on a phone, the zero is giant", () => {
  const rules = cssRules(readStyle("landing"));
  const narrow = rules.find((r) => r.media === "(max-width: 900px)" && r.selectors.includes(".land .land-cost"));
  assert.equal(narrow?.decls["grid-template-columns"], "minmax(0, 1fr)");
  const zero = rules.find((r) => r.media === null && r.selectors.includes(".land .land-fact-n"));
  assert.equal(zero?.decls["font-size"], "clamp(88px, 12vw, 176px)");
});

test("index.html has no style element or style attribute", () => {
  assert.equal(tags.filter((t) => t.name === "style").length, 0);
  assert.equal(tags.filter((t) => t.attrs.style !== undefined).length, 0);
});

test("build fills the canister URLs", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, {
      ANALYTICS_CANISTER_ID: "aaaaa-aa",
      LANDING_CANISTER_ID: "bbbbb-bb",
    });
    const built = readFileSync(join(out, "index.html"), "utf8");
    const tags = startTags(built);
    assert.equal(
      tags.find((t) => t.name === "script" && t.attrs["data-site-id"] === "landing")?.attrs["data-canister-url"],
      "https://aaaaa-aa.icp.net",
    );
    assert.ok(!built.includes("%"));
    const hrefs = tags.filter((t) => t.name === "a").map((t) => t.attrs.href);
    assert.ok(hrefs.includes("/index.html") && !built.includes("/dashboard.html"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("build fills the preview canister", async () => {
  const cases: [Record<string, string>, string][] = [
    [{ ANALYTICS_CANISTER_ID: "aaaaa-aa" }, "aaaaa-aa"],
    [{}, ""],
  ];
  for (const [env, want] of cases) {
    const out = mkdtempSync(join(tmpdir(), "landing-"));
    try {
      await build(out, env);
      const built = readFileSync(join(out, "index.html"), "utf8");
      const mount = startTags(built).find((t) => t.attrs.id === "preview");
      assert.ok(mount);
      assert.equal(mount.attrs["data-canister"], want);
      assert.equal(mount.attrs["data-site"], "landing");
      assert.ok(!built.includes("%"));
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }
});

test("build without canister IDs leaves the tracker off", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, {});
    const built = readFileSync(join(out, "index.html"), "utf8");
    const tracker = startTags(built).find((t) => t.name === "script" && t.attrs["data-site-id"] === "landing");
    assert.ok(tracker);
    assert.equal(tracker.attrs["data-canister-url"], "");
    assert.ok(!built.includes("%"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("build output has the ui modules the pages load and none of the removed ones", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out);
    for (const f of ["copy", "theme", "html"]) assert.ok(existsSync(join(out, `ui/${f}.js`)), `ui/${f}.js`);
    for (const f of ["menu", "shell", "dialog", "tabs"]) assert.ok(!existsSync(join(out, `ui/${f}.js`)), `ui/${f}.js`);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("build writes index.html and byte-identical tracker scripts", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out);
    assert.ok(existsSync(join(out, "index.html")));
    for (const file of ["tracker.js", "tracker.auto.js"]) {
      assert.deepEqual(readFileSync(join(out, file)), readFileSync(join(dirname(trackerFile), file)));
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("index.html links /styles.css", () => {
  const stylesheets = tags.filter((t) => t.name === "link" && t.attrs.rel === "stylesheet");
  assert.equal(stylesheets.filter((t) => t.attrs.href === "/styles.css").length, 1);
});

test("build writes styles.css starting with tokens.css and containing base.css", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out);
    const css = readFileSync(join(out, "styles.css"), "utf8");
    assert.ok(css.startsWith(readFileSync(join(stylesDir, "tokens.css"), "utf8")));
    assert.ok(css.includes(readFileSync(join(stylesDir, "base.css"), "utf8")));
    assert.ok(css.indexOf("box-sizing") > css.indexOf("--control-height"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("build works while landing/ui does not exist", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out);
    if (!existsSync(uiDir)) assert.ok(!existsSync(join(out, "ui")));
    assert.ok(existsSync(join(out, "styles.css")));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

async function builtIndex() {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, {
      ANALYTICS_CANISTER_ID: "aaaaa-aa",
      LANDING_CANISTER_ID: "bbbbb-bb",
      APP_CANISTER_ID: "ccccc-cc",
    });
    return readFileSync(join(out, "index.html"), "utf8");
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

const dashboardUrl = "https://ccccc-cc.icp.net/site/?id=landing";
const otherProducts = /\b(?:Plausible|Google Analytics|Fathom|Matomo|Umami|Simple Analytics)\b/i;

test("built index.html has one header, one footer, the nav and the theme button", async () => {
  const built = await builtIndex();
  const tags = startTags(built);
  const body = tags.filter((t) => t.name === "body");
  assert.equal(body.length, 1);
  assert.equal(body[0].attrs.class, "dash land land-home");
  assert.equal(tags.filter((t) => t.name === "header").length, 1);
  assert.equal(tags.filter((t) => t.name === "footer").length, 1);
  const themeToggles = tags.filter(({ attrs }) => attrs["data-theme-toggle"] !== undefined);
  assert.equal(themeToggles.length, 1);
  assert.equal(themeToggles[0].name, "button");
  const header = elements(built, "header")[0];
  const nav = elements(header.content, "nav").find(({ attrs }) => attrs["aria-label"] === "Main");
  assert.ok(nav, "Main navigation");
  assert.deepEqual(links(nav.content), [
    ["#receipt", "Privacy"],
    ["#compare", "Compare"],
    ["#features", "Features"],
    ["#install", "Install"],
    ["#cost", "Cost"],
    ["/docs/index.html", "Docs"],
    [GITHUB_URL, "GitHub"],
  ]);
  for (const id of ["receipt", "compare", "features", "install", "cost"]) {
    assert.equal(tags.filter(({ attrs }) => attrs.id === id).length, 1, id);
  }
  const pill = elements(header.content, "a").find(({ attrs }) => classes(attrs).includes("dash-pill"));
  assert.ok(pill);
  assert.equal(pill.attrs.href, dashboardUrl);
  assert.equal(elementText(pill), "Live dashboard");
  assert.doesNotMatch(elementText(header), otherProducts);
  assert.ok(!tags.some(({ attrs }) => attrs.id === "auth-button"));
  assert.ok(!tags.some(({ attrs }) => attrs["aria-current"] !== undefined));
  assert.ok(!built.includes("shell:"));
  assert.ok(!built.includes("%"));
});

function checkCommand(markup: string, id: string) {
  const chip = elements(markup, "div").find(({ attrs }) => classes(attrs).includes("land-cmd"));
  assert.ok(chip, id);
  assert.equal(codeText(chip.content, id).replace(/<\/?em>/g, ""), "icp deploy -e ic --engine my-engine");
  const [button, ...otherButtons] = elements(chip.content, "button");
  assert.equal(otherButtons.length, 0);
  assert.ok(button);
  assert.ok(classes(button.attrs).includes("land-cmd-copy"));
  assert.equal(button.attrs.type, "button");
  assert.equal(button.attrs["data-copy"], id);
  assert.equal(button.attrs["aria-live"], "polite");
  assert.equal(elementText(button), "Copy");
}

test("built hero has the headline, the lede and the install actions", async () => {
  const built = await builtIndex();
  const heading = "Analytics that never leaves your engine.";
  const headings = elements(built, "h1");
  assert.equal(headings.length, 1);
  assert.equal(headings[0].content.replace(/<[^>]+>/g, ""), heading);
  assert.equal(headings[0].attrs["aria-label"], heading);
  const hero = elements(built, "div").find(({ attrs }) => classes(attrs).includes("land-hero"));
  assert.ok(hero, "Hero");
  assert.deepEqual(elements(hero.content, "p").map(elementText), [
    "● Web analytics for apps on an ICP cloud engine",
    "Two canisters on your own cloud engine count the visits and keep the data. No cookies. No consent banner. No third party. No server to run. Unlimited page views, with no extra bill.",
  ]);
  assert.deepEqual(links(hero.content), [
    ["https://opencloud.org", "cloud engine"],
    ["#install", "Install it"],
  ]);
  checkCommand(hero.content, "hero-cmd");
  assert.doesNotMatch(elementText(hero), otherProducts);
  assert.doesNotMatch(elementText(hero), /\b(?:cycles|costs)\b/i);
});

test("the traffic mount is in the sky and #install exists", () => {
  const sky = elements(html, "div").find(({ attrs }) => classes(attrs).includes("dash-sky"));
  assert.ok(sky, "Sky");
  const mounts = startTags(sky.content).filter(({ attrs }) => attrs.id === "preview");
  assert.equal(mounts.length, 1);
  const [{ attrs }] = mounts;
  assert.ok(classes(attrs).includes("land-panel"));
  assert.equal(attrs["data-canister"], "%ANALYTICS_ID%");
  assert.equal(attrs["data-site"], "landing");
  assert.notEqual(attrs.hidden, undefined);
  assert.equal(tags.filter(({ attrs }) => attrs.id === "install").length, 1);
});

test("built end band has its headline, install actions and footer", async () => {
  const built = await builtIndex();
  const band = elements(built, "div").find(({ attrs }) => classes(attrs).includes("land-band"));
  assert.ok(band, "End band");
  const eyebrow = elements(band.content, "p").find(({ attrs }) => classes(attrs).includes("land-eyebrow"));
  assert.ok(eyebrow);
  assert.equal(elementText(eyebrow), "● Open source. Apache 2.0.");
  assert.deepEqual(elements(eyebrow.content, "b").map(elementText), ["●"]);
  const [heading] = elements(band.content, "h2");
  assert.equal(heading?.content.replace(/<[^>]+>/g, ""), "Keep it on your engine.");
  assert.equal(heading?.attrs["aria-label"], "Keep it on your engine.");
  const actions = elements(band.content, "div").find(({ attrs }) => classes(attrs).includes("land-cta"));
  assert.ok(actions);
  assert.deepEqual(links(actions.content), [
    ["#install", "Install it"],
    [dashboardUrl, "Open the live dashboard"],
  ]);
  checkCommand(actions.content, "end-cmd");
  const footers = elements(band.content, "footer");
  assert.equal(footers.length, 1);
  assert.ok(classes(footers[0].attrs).includes("land-footer"));
  assert.doesNotMatch(elementText(band), otherProducts);
});

test("built links go to the app and carry no canister", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    await build(out, {
      ANALYTICS_CANISTER_ID: "aaaaa-aa",
      APP_CANISTER_ID: "ccccc-cc",
    });
    const built = readFileSync(join(out, "index.html"), "utf8");
    const hrefs = startTags(built)
      .filter((t) => t.name === "a")
      .map((t) => t.attrs.href);
    const hrefCount = (h: string): number => hrefs.filter((x) => x === h).length;
    assert.equal(hrefCount(dashboardUrl), 3);
    assert.ok(!built.includes("?canister="));
    assert.ok(hrefs.includes("/index.html"));
    assert.equal(hrefCount("/docs/index.html"), 2);
    assert.equal(hrefCount("/docs/index.html#csp-title"), 1);
    assert.equal(hrefCount(GITHUB_URL), 2);
    assert.ok(!built.includes("git clone"));
    assert.equal(hrefCount("#install"), 3);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("landing.css defines the heading scale, home width and mobile nav", () => {
  const rules = cssRules(readStyle("landing"));
  const base = (selector: string) => rules.find((r) => r.media === null && r.selectors.includes(selector))?.decls;
  assert.equal(base(".land .land-h1")?.["font-size"], "clamp(52px, 10.4vw, 160px)");
  assert.equal(base(".land .land-h2")?.["font-size"], "clamp(38px, 6.2vw, 92px)");
  assert.equal(base(".land-home .dash-wrap")?.["max-width"], "1240px");
  const mobileNav = rules.find(
    (r) =>
      r.media === "(max-width: 900px)" && r.selectors.includes(".land .dash-top:not(:has(.dash-nav-toggle)) .dash-nav"),
  );
  assert.equal(mobileNav?.decls.display, "none");
});

test("landing.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("landing");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
  const rules = cssRules(css);
  assert.ok(rules.some((r) => r.decls["scroll-behavior"] === "smooth"));
  assert.ok(rules.some((r) => r.media?.includes("prefers-reduced-motion")));
});

test("landing.css widens .land-note outside .land-two and keeps 40ch inside it", () => {
  const rules = cssRules(readStyle("landing"));
  assert.ok(
    rules.some(
      (r) =>
        r.media === null &&
        r.selectors.some((s: string) => /\.land-two\b.*\.land-note\b/.test(s)) &&
        r.decls["max-width"] === "40ch",
    ),
  );
  const base = rules.find((r) => r.media === null && r.selectors.includes(".land .land-note"));
  assert.ok(base);
  const match = /^(\d+(?:\.\d+)?)ch$/.exec(base.decls["max-width"] ?? "");
  assert.ok(match, base.decls["max-width"]);
  const ch = Number(match[1]);
  assert.ok(ch > 40 && ch <= 60, `expected 40 < max-width <= 60ch, got ${ch}ch`);
});

test("build fills the gzipped tracker size and keeps the dashboard tracker URL in the snippet", async () => {
  const built = await builtIndex();
  assert.ok(
    visibleText(codeText(built, "install-snippet").replace(/<\/?em>/g, "")).includes(
      'src="https://<your-dashboard-id>.icp.net/tracker.js"',
    ),
  );
  assert.ok(!built.includes("https://bbbbb-bb.icp.net/tracker.js"));
  assert.ok(!built.includes("%TRACKER_KB%"));
});

test("land-rv is on each section h2 and not in the header or the hero", () => {
  const body = html.replace(/<!--[\s\S]*?-->/g, "");
  const main = elements(body, "main")[0];
  const h2s = elements(main.content, "h2");
  assert.ok(h2s.length >= 6);
  for (const h2 of h2s) assert.ok(classes(h2.attrs).includes("land-rv"));
  const hero = elements(body, "div").find(({ attrs }) => classes(attrs).includes("land-hero"));
  assert.ok(hero);
  assert.ok(!/land-rv/.test(hero.content));
  assert.ok(!/land-rv/.test(body.slice(0, body.indexOf('class="land-hero"'))));
  const preview = tags.find((t) => t.attrs.id === "preview");
  assert.ok(preview && !classes(preview.attrs).includes("land-rv"));
  const band = elements(body, "div").find(({ attrs }) => classes(attrs).includes("land-band"));
  assert.ok(band && /land-eyebrow land-rv/.test(band.content) && /land-cta land-rv/.test(band.content));
  assert.ok(!/style=|<style/i.test(html));
});

test("landing.css hides things only under .js-motion", () => {
  const rules = cssRules(readStyle("landing"));
  const hiding = rules.filter((r) => r.decls.opacity === "0");
  assert.ok(hiding.length >= 3);
  for (const r of hiding) {
    assert.ok(
      r.selectors.every((s: string) => /\.js-motion\b/.test(s)),
      r.selectors.join(","),
    );
    assert.equal(r.media, null);
  }
  const reduced = rules.filter(
    (r) => r.media?.includes("prefers-reduced-motion") && r.selectors.some((s: string) => s.includes(".land-rv")),
  );
  assert.ok(reduced.some((r) => r.decls.opacity === "1"));
});
