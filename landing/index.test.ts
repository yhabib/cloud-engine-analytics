import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { stylesDir, uiDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { RANGES } from "@cloud-engine-analytics/shared/range.ts";
import { build, renderPreviewFrame, trackerFile } from "./build.ts";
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
  assert.equal(classic[0].attrs.src, "/tracker.auto.js");
  assert.equal(classic[0].attrs["data-auto-events"], "outbound,downloads");
  assert.notEqual(classic[0].attrs.defer, undefined);
  assert.equal(classic[0].attrs["data-site-id"], "landing");
  assert.equal(classic[0].attrs["data-canister-url"], "%ANALYTICS_URL%");
  const others = scripts.filter((t) => !classic.includes(t));
  assert.deepEqual(
    others.map((t) => [t.attrs.type, t.attrs.src]),
    [
      ["module", "/ui/copy.js"],
      ["module", "/menu.js"],
      ["module", "/preview.js"],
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

test("zero section: the cookies item names the ic_env cookie of the platform", () => {
  const [cookies] = elements(labelledSection("zero-title").content, "li");
  const fine = elements(cookies.content, "p").filter(({ attrs }) => classes(attrs).includes("land-fine"));
  assert.equal(fine.length, 1);
  assert.equal(
    elementText(fine[0]).replaceAll(" ,", ","),
    "The asset canister of the platform adds one technical cookie, ic_env, to the HTML pages of the dashboard and of this page. It holds the public key of the network and canister IDs, the same for each visitor. The script and the beacon set no cookie, so your own pages get none from the analytics.",
  );
});

test("zero section: heading, six items", () => {
  const { content } = labelledSection("zero-title");
  const [h2] = elements(content, "h2");
  assert.equal(elementText(h2), "01 What you do not get");
  assert.ok(classes(h2.attrs).includes("land-eyebrow"));
  assert.deepEqual(elements(content, "h3").map(elementText), [
    "0 cookies from the script",
    "0 analytics companies",
    "0 IP addresses stored",
    "0 servers to run",
    "0 plans and fees",
    "0 hidden code",
  ]);
  for (const li of elements(content, "li")) assert.equal(elements(li.content, "span").length, 1);
  assert.deepEqual(
    elements(content, "li").map((li) => elementText(elements(li.content, "p")[0])),
    [
      "The script sets no cookie and writes nothing to the browser. Whether you need consent depends on your country and your use. This is not legal advice.",
      "Your own canister serves the script and stores the numbers. Each request passes the HTTP gateway and the nodes of your engine. They see the IP address, as any web host does.",
      "The canister uses the IP in memory to make a hash for the day. It never stores the IP.",
      "No virtual machine and no database server. Your engine runs two canisters like your other apps.",
      "No plan, no fee for each page view, no cycles to top up. You pay for your engine, and that is all.",
      "You can read each line that counts a visit. The license is Apache 2.0.",
    ],
  );
});

test("receipt section: heading, paragraphs and slip", () => {
  const { content } = labelledSection("receipt-title");
  assert.deepEqual(elements(content, "h2").map(elementText), ["This is what we kept about this page view."]);
  const texts = elements(content, "p").map(elementText);
  assert.ok(
    texts.includes(
      "The values of your browser are real. The script sends the page, the source, the tags, the language and the time zone. The canister reads the device, the browser and the system from the User-Agent header. It stores the country, from the 2-letter code that the gateway adds.",
    ),
  );
  assert.ok(
    texts.includes(
      "The canister keeps one row for each page view and event for 90 days. After that, only totals stay. The row has no name, no IP address and no ID that lasts past the day. When you leave, one more beacon sends the time on the page and how far you scrolled, and the canister adds them to the totals of the page. A click on a link to another site sends the name of that site.",
    ),
  );
  assert.ok(
    texts.includes(
      "At midnight in the time zone of the site, the canister deletes the salt of the day. After that, the canister cannot compute your hash again.",
    ),
  );
  const slip = elements(content, "div").find(({ attrs }) => classes(attrs).includes("land-slip"));
  assert.ok(slip);
  assert.equal(slip.attrs["aria-label"], "Receipt for your visit");
  assert.deepEqual(elements(slip.content, "dt").map(elementText), [
    "Minute (shown in UTC)",
    "Page",
    "Came from",
    "UTM tags",
    "Ref tag",
    "Language",
    "Time zone",
    "Country",
    "Device",
    "Browser",
    "System",
    "Visitor number",
    "Session number",
    "Cookies set by the script",
    "Browser storage written",
    "IP addresses stored",
    "Analytics companies",
  ]);
  const cells = elements(slip.content, "dd");
  const dd = Object.fromEntries(cells.filter((d) => d.attrs.id).map((d) => [d.attrs.id, elementText(d)]));
  assert.deepEqual(dd, {
    "receipt-time": "-",
    "receipt-page": "/",
    "receipt-ref": "(direct)",
    "receipt-utm": "(none)",
    "receipt-reftag": "(none)",
    "receipt-lang": "-",
    "receipt-tz": "-",
    "receipt-device": "-",
    "receipt-browser": "-",
    "receipt-os": "-",
  });
  assert.deepEqual(cells.filter((d) => !d.attrs.id).map(elementText), [
    "2-letter code",
    "valid one day",
    "valid one day",
    "0",
    "0",
    "0",
    "0",
  ]);
  assert.ok(visibleText(slip.content).includes("NAME, IP, COOKIE ID KEPT 0"));
  assert.ok(
    visibleText(slip.content).includes(
      "Thank you for your visit. Your hash goes at midnight of the site. This row goes after 90 days.",
    ),
  );
  const rows = elements(slip.content, "dl").flatMap((dl) => elements(dl.content, "div"));
  assert.equal(rows.length, 17);
  for (const row of rows) assert.ok(classes(row.attrs).includes("land-slip-ln"));
});

test("the built page has no take-from-visitor section and no land-ledger", async () => {
  const built = await builtIndex();
  assert.ok(!built.includes("What the script takes from a visitor."));
  assert.ok(!built.includes("land-ledger"));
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
  `curl -fsSLO ${url}/releases/latest/download/cloud-engine-analytics.icp`,
  "mkdir analytics && tar -xzf cloud-engine-analytics.icp -C analytics",
  "cd analytics",
  "icp deploy -e ic --engine <your-engine>",
];

test("install section: eyebrow, heading, four steps, needs line and guide link", () => {
  // The path with no terminal leads. The icp CLI path is second, in a closed details element.
  const install = installSection();
  const tags = startTags(install.content);
  assert.equal(tags.filter((t) => t.name === "ol").length, 1);
  assert.ok(tags.some((t) => t.name === "ol" && classes(t.attrs).includes("land-steps")));
  const h3s = elements(install.content, "h3").map(elementText);
  assert.deepEqual(h3s, [
    "Download the bundle",
    "Drop it on your engine",
    "Become the owner",
    "Add your site and the script tag",
  ]);
  const text = elementText(install);
  for (const s of [
    "06 Install",
    "One file. No terminal. No build.",
    "One file holds the two canisters, the backend and the dashboard.",
    'In your engine console, click "Upload a bundle" and drop the file. The console creates the two canisters.',
    "Open the dashboard and sign in. Enter the setup code from the log of the backend.",
    "In the dashboard, add a site and the origins that can send data. Then put one tag in the head of your pages.",
    "You need an engine and its console. You do not need a terminal, git, Node.js or a compiler.",
    "An upgrade uses the icp CLI. Do not upload the bundle a second time: a second upload makes new canisters.",
  ])
    assert.ok(text.includes(s), s);
  assert.ok(!text.includes("One command"));
  const download = startTags(install.content).filter(
    (t) => t.name === "a" && String(t.attrs.href).endsWith("/releases/latest/download/cloud-engine-analytics.icp"),
  );
  assert.equal(download.length, 1);
  assert.equal(download[0].attrs.href, "%GITHUB_URL%/releases/latest/download/cloud-engine-analytics.icp");
  assert.ok(classes(download[0].attrs).includes("dash-pill"));
  assert.ok(
    links(install.content).some(([href, label]) => href === "%GITHUB_URL%/releases/latest" && label === "release page"),
  );
  assert.ok(links(install.content).some(([href, label]) => href === "/docs/#upgrade" && label === "How to upgrade"));
  const cli = elements(install.content, "details");
  assert.equal(cli.length, 1);
  assert.equal(cli[0].attrs.open, undefined);
  assert.deepEqual(elements(cli[0].content, "summary").map(elementText), ["Use the icp CLI"]);
  assert.ok(elementText(cli[0]).includes("You need the icp CLI and an engine admin account."));
  assert.ok(cli[0].content.includes('id="install-deploy"'));
  assert.ok(!cli[0].content.includes('id="install-snippet"'));
  assert.ok(
    links(install.content).some(
      ([href, label]) => href === "/docs/#install-title" && label === "Read the install guide",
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
    ["install-snippet", "install-deploy"],
  );
  assert.deepEqual(buttons.map(elementText), ["Copy tag", "Copy commands"]);
  for (const b of buttons) {
    assert.ok(ids.has(b.attrs["data-copy"] as string));
    assert.equal(b.attrs.type, "button");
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
    const bundle = ["docs-download", "docs-bundle"].flatMap((id) => strip(codeText(docs, id)).split("\n"));
    const install = elements(built, "section").find(({ attrs }) => attrs.id === "install");
    assert.ok(install);
    const joinLines = (s: string) => s.replace(/ \\\n {2}/g, " ");
    const cmds = elements(codeText(install.content, "install-deploy"), "span").map((l) => joinLines(strip(l.content)));
    assert.deepEqual(cmds, DEPLOY_LINES(GITHUB_URL));
    for (const c of cmds) assert.ok(bundle.includes(c), c);
    assert.equal(strip(codeText(built, "install-snippet")), strip(codeText(docs, "docs-snippet")));
    const copied = decode(codeText(built, "install-deploy").replace(/<[^>]+>/g, ""));
    assert.ok(copied.startsWith(`curl -fsSLO \\\n  ${GITHUB_URL}/`), copied);
    assert.equal(joinLines(copied), DEPLOY_LINES(GITHUB_URL).join("\n"));
    assert.ok(built.includes(`${GITHUB_URL}/releases/latest/download/cloud-engine-analytics.icp`));
    assert.ok(!built.includes("%"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("landing.css: the terminal wraps a long line and draws the prompt outside the copy text", () => {
  const rules = cssRules(readStyle("landing"));
  const decls = (sel: string) => rules.filter((r) => r.selectors.includes(sel)).map((r) => r.decls);
  const has = (sel: string, prop: string, value: string) => decls(sel).some((d) => d[prop] === value);
  assert.ok(has(".land .land-term pre", "white-space", "pre-wrap"));
  assert.ok(has(".land .land-term pre", "overflow-wrap", "anywhere"));
  assert.ok(has(".land .land-term pre", "overflow-x", "auto"));
  assert.ok(has(".land .land-term-p::before", "content", '"$ "'));
  assert.ok(has(".land .land-term-p::before", "user-select", "none"));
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
  assert.ok(html.indexOf('<section id="features"') < html.indexOf('<section id="compare"'));
  const { content } = labelledSection("features-title");
  assert.ok(content.includes('<p class="land-eyebrow"><b>03</b> The dashboard</p>'));
  assert.deepEqual(elements(content, "h2").map(elementText), ["One page. Each number that you need."]);
  const cells = elements(content, "div").filter(({ attrs }) => classes(attrs).includes("land-cell"));
  assert.equal(cells.length, 7);
  assert.deepEqual(
    cells.map((c) => elementText(elements(c.content, "h3")[0])),
    [
      "Six numbers and one chart",
      "Now",
      "Where they come from",
      "What they read",
      "What they do",
      "What changed",
      "Who can see it",
    ],
  );
  for (const cell of cells) {
    assert.equal(elements(cell.content, "p").length, 1);
  }
  const uis = elements(content, "div").filter(({ attrs }) => classes(attrs).includes("land-ui"));
  assert.equal(uis.length, 7);
  for (const ui of uis) assert.ok(ui.attrs["aria-hidden"] === "true" || ui.attrs["aria-label"]);
  assert.deepEqual(
    elements(content, "kbd").map(elementText),
    RANGES.map((r) => r.key),
  );
  assert.ok(!content.includes("land-soon"));
  // The cards draw what the dashboard draws: an online pill with a line of the minutes, and the strip of movers.
  const now = cells[1].content;
  assert.match(now, /<span class="land-online"><i><\/i>12 online<\/span>/);
  const line = /class="land-panel-line" d="([^"]+)"/.exec(now)?.[1] ?? "";
  assert.equal(line.match(/[ML]/g)?.length, 30);
  assert.ok(now.includes("<span>-30 min</span><span>-20 min</span><span>-10 min</span><span>Now</span>"));
  const changed = cells[5].content;
  assert.deepEqual(
    elements(changed, "span")
      .filter(({ attrs }) => classes(attrs).includes("land-mover"))
      .map((m) => visibleText(m.content).replace(/\s+/g, " ").trim()),
    ["▲ +270 Page /", "▲ +184 Referrer t.co", "▼ −216 Browser Chrome", "▲ +96 Country Switzerland"],
  );
  assert.doesNotMatch(content, /spike/i);
  assert.ok(!content.includes("land-bars"));
  assert.match(cells[6].content, /Invite a person with a link/);
  assert.ok(
    content.includes(
      "<p>Top, entry and exit pages, and bounce rate. The auto script adds time on page and scroll depth. Path patterns keep IDs out of the data.</p>",
    ),
  );
  const rules = cssRules(readStyle("landing"));
  const bento = rules.find((r) => r.media === null && r.selectors.includes(".land .land-bento"))?.decls;
  assert.equal(bento?.["grid-template-columns"], "repeat(6, minmax(0, 1fr))");
  assert.equal(bento?.gap, "14px");
  const narrow = rules.find((r) => r.media === "(max-width: 900px)" && r.selectors.includes(".land .land-bento"));
  assert.equal(narrow?.decls["grid-template-columns"], "minmax(0, 1fr)");
});

test("what it cannot do: one list of six limits", () => {
  const section = labelledSection("limits-title");
  assert.equal(section.attrs.id, "limits");
  const { content } = section;
  const eyebrow = elements(content, "p").find(({ attrs }) => classes(attrs).includes("land-eyebrow"));
  assert.ok(eyebrow);
  assert.equal(elementText(eyebrow), "05 Honest limits");
  assert.deepEqual(elements(content, "h2").map(elementText), ["What it cannot do."]);
  assert.deepEqual(elements(content, "h3").map(elementText), [
    "Numbers are estimates",
    "Countries can be wrong",
    "The IP passes through",
    "100,000 visitors a day for each site",
    "No REST API",
    "Not in the product",
  ]);
  assert.equal(elements(content, "p").filter(({ attrs }) => !classes(attrs).includes("land-eyebrow")).length, 6);
  assert.ok(
    visibleText(content).includes(
      "After 100,000 visitors in one day, the site still counts page views, but not new visitors or sessions.",
    ),
  );
});

test("compare section: eyebrow, heading and three routes", () => {
  const section = labelledSection("compare-title");
  assert.equal(section.attrs.id, "compare");
  const eyebrow = elements(section.content, "p").find(({ attrs }) => classes(attrs).includes("land-eyebrow"));
  assert.ok(eyebrow);
  assert.equal(elementText(eyebrow), "04 Where a page view goes");
  const h2 = elements(section.content, "h2").find(({ attrs }) => attrs.id === "compare-title");
  assert.ok(h2);
  assert.equal(elementText(h2), "Hosted tools send it away. This one keeps it at home.");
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

test("compare section: six rows with this product first, and the equal core in one line", () => {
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
  assert.deepEqual(
    elements(tables[0].content, "th")
      .filter(({ attrs }) => attrs.scope === "col")
      .map(elementText),
    ["Cloud Engine Analytics", "Hosted analytics", "Self-hosted analytics"],
  );
  const rows = elements(tables[0].content, "tr").filter(({ content }) =>
    elements(content, "th").some(({ attrs }) => attrs.scope === "row"),
  );
  assert.deepEqual(
    rows.map((r) => elementText(elements(r.content, "th")[0])),
    ["Where the data lives", "What you operate", "Sign-in", "The bill", "Script domain in your policy", "Source code"],
  );
  for (const row of rows) assert.equal(elements(row.content, "td").length, 3);
  assert.equal(elementText(elements(rows[0].content, "td")[0]), "In a canister on your engine");
  assert.ok(links(rows[4].content).some(([href]) => href === "/docs/#csp-title"));
  assert.ok(!content.includes("land-cmp-grp") && !content.includes("land-st"));
  assert.ok(
    elements(content, "p")
      .map(elementText)
      .includes(
        "Most tools share this core: visitors, sessions, sources, pages, realtime, custom events and CSV export.",
      ),
  );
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
  assert.equal(find(".land .land-cmp-hint", null)?.display, "none");
  assert.equal(find(".land .land-cmp-hint", "(max-width: 759px)")?.display, "block");
  assert.equal(find(".land .land-route", "(max-width: 600px)")?.["grid-template-columns"], "1fr");
});

test("the built page names no cycle amount", async () => {
  const built = await builtIndex();
  for (const word of ["XDR", "million cycles", "trillion cycles"]) assert.ok(!built.includes(word), word);
});

test("faq section: four questions", () => {
  const section = labelledSection("faq-title");
  assert.equal(section.attrs.id, "faq");
  const eyebrow = elements(section.content, "p").find(({ attrs }) => classes(attrs).includes("land-eyebrow"));
  assert.ok(eyebrow);
  assert.equal(elementText(eyebrow), "07 Questions");
  assert.deepEqual(elements(section.content, "h2").map(elementText), ["Before you install."]);
  const details = elements(section.content, "details");
  assert.equal(details.length, 4);
  for (const d of details) assert.equal(elements(d.content, "summary").length, 1);
  assert.deepEqual(
    details.map((d) => elementText(elements(d.content, "summary")[0])),
    [
      "What is a cloud engine?",
      "Can I count a site that does not run on my engine?",
      "How do I upgrade?",
      "Can I build it from the source?",
    ],
  );
  assert.deepEqual(
    details.map((d) => d.attrs.open !== undefined),
    [true, false, false, false],
  );
  assert.deepEqual(links(section.content), [
    ["https://opencloud.org", "Open Cloud"],
    ["/docs/#origins-title", "allowed origins"],
    ["/docs/#upgrade", "upgrade"],
    ["/docs/#install-title", "The docs"],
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
  assert.deepEqual(ids, ["zero", "receipt", "features", "compare", "limits", "install", "faq"]);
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
    assert.ok(hrefs.includes("/") && !built.includes("/dashboard.html"));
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
    ["#zero", "Privacy"],
    ["#features", "Features"],
    ["#compare", "Compare"],
    ["#install", "Install"],
    ["/docs/", "Docs"],
    [GITHUB_URL, "GitHub"],
  ]);
  for (const id of ["zero", "compare", "features", "install"]) {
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
    "● Web analytics for ICP cloud engines",
    "Two canisters on your own cloud engine count the visits and keep the data. No tracking cookie, no extra bill.",
  ]);
  assert.deepEqual(links(hero.content), [
    ["https://opencloud.org", "cloud engine"],
    ["#install", "Install it"],
    [dashboardUrl, "Live dashboard"],
  ]);
  assert.ok(!hero.content.includes("land-cmd"));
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
  // The panel shows at once: the build fills its frame.
  assert.equal(attrs.hidden, undefined);
  assert.match(html, /<div class="land-panel" id="preview"[^>]*><!-- land:preview --><\/div>/);
  assert.equal(tags.filter(({ attrs }) => attrs.id === "install").length, 1);
});

test("the built hero panel has its frame, and one quiet link to the live dashboard under it", async () => {
  const built = await builtIndex();
  assert.ok(!built.includes("land:preview"));
  const panel = elements(built, "div").find(({ attrs }) => attrs.id === "preview");
  assert.ok(panel, "Panel");
  assert.equal(panel.content, renderPreviewFrame());
  assert.ok(panel.content.includes("Live. The real numbers of this page."));
  assert.deepEqual(elements(panel.content, "button").map(elementText), [
    "7 days",
    "30 days",
    "Visitors –",
    "Page views –",
    "Sessions –",
    "Views per session –",
    "Bounce rate –",
  ]);
  assert.doesNotMatch(panel.content, /This page had/);
  const more = elements(built, "p").find(({ attrs }) => classes(attrs).includes("land-panel-more"));
  assert.ok(more, "Link under the panel");
  assert.deepEqual(links(more.content), [["https://ccccc-cc.icp.net/site/?id=landing", "Open the live dashboard"]]);
  assert.ok(built.indexOf('id="preview"') < built.indexOf("land-panel-more"));
  assert.ok(built.indexOf("land-panel-more") < built.indexOf('<section id="zero"'));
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
    [dashboardUrl, "Live dashboard"],
  ]);
  assert.ok(!band.content.includes("land-cmd"));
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
    assert.equal(hrefCount(dashboardUrl), 5);
    assert.ok(!built.includes("?canister="));
    assert.ok(hrefs.includes("/"));
    assert.equal(hrefCount("/docs/"), 2);
    assert.equal(hrefCount("/docs/#csp-title"), 1);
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
  assert.equal(base(".land .land-h1")?.["font-size"], "clamp(52px, 8.4vw, 124px)");
  assert.equal(base(".land .land-h2")?.["font-size"], "clamp(34px, 4.6vw, 64px)");
  assert.equal(base(".land-home .dash-wrap")?.["max-width"], "1240px");
  const mobileNav = (selector: string) =>
    cssRules(readStyle("dash")).find((r) => r.media === "(max-width: 900px)" && r.selectors.includes(selector))?.decls;
  assert.equal(mobileNav(".dash .dash-nav")?.display, "none");
  assert.equal(mobileNav(".dash .dash-nav:popover-open")?.display, "flex");
});

test("landing.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("landing");
  // --h (bar height) and --i (line index) are set on the element, not in the tokens.
  const tokens = new Set([...tokenNames(), "--h", "--i"]);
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

test("build keeps the dashboard tracker URL in the snippet", async () => {
  const built = await builtIndex();
  assert.ok(
    visibleText(codeText(built, "install-snippet").replace(/<\/?em>/g, "")).includes(
      'src="https://<your-dashboard-id>.icp.net/tracker.js"',
    ),
  );
  assert.ok(!built.includes("https://bbbbb-bb.icp.net/tracker.js"));
});

test("index.html has no inline style", () => {
  assert.ok(!/<style/i.test(html));
  assert.deepEqual(
    tags.filter((t) => t.attrs.style !== undefined),
    [],
  );
});

test("landing.css hides the receipt lines only when motion is allowed", () => {
  const rules = cssRules(readStyle("landing"));
  const hiding = rules.filter((r) => r.decls.opacity === "0");
  assert.ok(hiding.length > 0);
  for (const r of hiding) {
    assert.equal(r.media, "(prefers-reduced-motion: no-preference)");
    assert.ok(
      r.selectors.every((s: string) => /\.land-print\b/.test(s)),
      r.selectors.join(","),
    );
  }
});
