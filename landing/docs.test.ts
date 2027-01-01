import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.ts";
import { readStyle, tokenNames, usedVars, hasRawColor, cssRules } from "./css-helpers.ts";
import { GITHUB_URL } from "@cloud-engine-analytics/shared/shell.mjs";
import { startTags as rawStartTags, visibleText as rawVisibleText } from "./html-helpers.mjs";

// startTags comes from an untyped .mjs file, so its attrs are inferred as {}; give them their real shape.
type Tag = { name: string; attrs: Record<string, string | true | undefined> };
const startTags = (html: string): Tag[] => rawStartTags(html) as Tag[];
// The placeholders in code blocks are wrapped in <em>; the text checks read them without it.
const visibleText = (html: string): string => rawVisibleText(html.replace(/<\/?em>/g, ""));

const file = join(dirname(fileURLToPath(import.meta.url)), "docs", "index.html");

test("docs page exists", () => assert.ok(existsSync(file)));

const html = existsSync(file) ? readFileSync(file, "utf8") : "";
const tags = startTags(html);
const text = visibleText(html);
const sectionOf = (id: string): string =>
  html.match(new RegExp(`<section\\b[^>]*\\baria-labelledby="${id}"[^>]*>[\\s\\S]*?</section>`))?.[0] ?? "";

test("links the stylesheet and has the landing markers once", () => {
  assert.ok(tags.some((t) => t.name === "link" && t.attrs.rel === "stylesheet" && t.attrs.href === "/styles.css"));
  const count = (re: RegExp): number => html.match(re)?.length ?? 0;
  assert.equal(count(/<!--\s*land:header docs\s*-->/g), 1);
  assert.equal(count(/<!--\s*land:footer\s*-->/g), 1);
  assert.equal(count(/<!--\s*shell:(header|footer)\b/g), 0);
  assert.equal(count(/<!--\s*shell:theme\s*-->/g), 1);
});

test("the built docs page has the shared header and footer", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-docs-"));
  try {
    await build(dir, {
      ANALYTICS_CANISTER_ID: "aaaaa-bbbbb-ccccc-ddddd-cai",
      APP_CANISTER_ID: "rrkah-fqaaa-aaaaa-aaaaq-cai",
    });
    const out = readFileSync(join(dir, "docs", "index.html"), "utf8");
    const built = startTags(out);
    const hasClass = (t: Tag, c: string): boolean =>
      String(t.attrs.class ?? "")
        .split(/\s+/)
        .includes(c);
    assert.equal(built.filter((t) => t.name === "header" && hasClass(t, "dash-top")).length, 1);
    assert.equal(built.filter((t) => t.name === "footer" && hasClass(t, "land-footer")).length, 1);
    const body = built.find((t) => t.name === "body");
    assert.ok(body && hasClass(body, "dash") && hasClass(body, "land"));
    const hrefs = built.filter((t) => t.name === "a").map((t) => t.attrs.href);
    assert.ok(hrefs.includes("/"));
    assert.ok(hrefs.includes("/#install"));
    assert.ok(hrefs.includes("https://rrkah-fqaaa-aaaaa-aaaaq-cai.icp.net/site/?id=landing"));
    const current = built.filter((t) => t.attrs["aria-current"] === "page");
    assert.equal(current.length, 1);
    assert.equal(current[0].name, "a");
    assert.equal(current[0].attrs.href, "/docs/");
    assert.ok(visibleText(out).includes("Docs"));
    assert.ok(!built.some((t) => t.attrs.id === "auth-button"));
    assert.ok(!out.includes("shell:") && !out.includes("land:"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the built docs page links to Open Cloud before the table of contents", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-docs-"));
  try {
    await build(dir, {});
    const built = readFileSync(join(dir, "docs", "index.html"), "utf8");
    const note = built.match(/<\/h1>\s*<p class="land-note">([\s\S]*?)<\/p>\s*<div class="docs-layout">/)?.[1];
    assert.ok(note);
    const link = note.match(/<a\b[^>]*>([\s\S]*?)<\/a>/);
    assert.ok(link);
    assert.equal(startTags(link[0])[0].attrs.href, "https://opencloud.org");
    assert.equal(visibleText(link[1]), "Open Cloud");
    assert.equal(
      visibleText(note.replace(link[0], link[1])),
      "You need a cloud engine to install the app. Get one at Open Cloud.",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("has the tracker tag for the landing site", () => {
  const tag = tags.find((t) => t.name === "script" && t.attrs.src === "/tracker.auto.js");
  assert.ok(tag);
  assert.ok("defer" in tag.attrs);
  assert.equal(tag.attrs["data-site-id"], "landing");
  assert.equal(tag.attrs["data-canister-url"], "%ANALYTICS_URL%");
});

test("has the eleven sections in order", () => {
  assert.deepEqual(
    tags.filter((t) => t.name === "section").map((t) => t.attrs["aria-labelledby"]),
    [
      "install-title",
      "script-title",
      "recipes-title",
      "goals-title",
      "funnels-title",
      "csp-title",
      "origins-title",
      "stores-title",
      "countries-from-ip",
      "memory",
      "limits-title",
    ],
  );
});

test("the recipes section has both calls and the privacy rule", () => {
  const section = visibleText(sectionOf("recipes-title"));
  assert.ok(section);
  for (const t of [
    'window.cea?.track("wallet_connect", "plug")',
    'window.cea?.track("canister_call_ok", "transfer")',
    "Never send a principal",
    "name:value",
    "1000",
    "64",
  ]) {
    assert.ok(section.includes(t), t);
  }
});

test("the limits section names the limits and the abuse paths", () => {
  const section = visibleText(sectionOf("limits-title"));
  assert.ok(section);
  for (const word of [
    "3000",
    "429",
    "X-Real-IP",
    "Origin",
    "http_request_update",
    "User-Agent",
    "navigator.webdriver",
  ]) {
    assert.ok(section.includes(word), word);
  }
  assert.doesNotMatch(section, /from one IP/);
});

test("snippets and key terms are present", () => {
  for (const t of [
    "https://<your-dashboard-id>.icp.net/tracker.js",
    "script-src",
    "connect-src",
    ".ic-assets.json5",
    "add_site",
    "403",
  ]) {
    assert.ok(text.includes(t), t);
  }
});

test("no bare cea.track calls and script section documents stub, classic script and replaceState", () => {
  assert.doesNotMatch(text, /cea\.track\(/);
  const scriptSection = visibleText(sectionOf("script-title"));
  for (const term of [
    "<script>window.cea=window.cea||{q:[],track:function(n,v){cea.q.push([n,v])}}</script>",
    "classic",
    'type="module"',
    "replaceState",
  ]) {
    assert.ok(scriptSection.includes(term), term);
  }
});

test("documents site settings and the dashboard route", () => {
  const origins = visibleText(sectionOf("origins-title"));
  for (const term of [
    "icp canister call -e ic analytics add_site",
    "set_site_public",
    "remove_viewer",
    "list_viewers",
    "/site/?id=<site-id>",
  ]) {
    assert.ok(origins.includes(term), term);
  }
  assert.doesNotMatch(text, /add_site\("my-app"/);
  assert.match(visibleText(sectionOf("script-title")), /set_path_patterns/);
  assert.doesNotMatch(text, /set_path_patterns[^.]*\btraps?\b/);
  assert.ok(html.includes("<code>/site/?id=&lt;site-id&gt;</code>"));
});

test("links to the script snippet and deletion instructions without repeating them", () => {
  // The default snippet once, plus the tracker.auto.js snippet in its own section.
  assert.equal(text.split('data-site-id="<your-site-id>"').length - 1, 2);
  assert.match(sectionOf("script-title"), /<a href="#docs-snippet">/);
  assert.match(sectionOf("stores-title"), /delete_site_data/);
  assert.equal(
    html.match(/<section\b[\s\S]*?<\/section>/g)?.filter((section) => section.includes("delete_site_data")).length,
    1,
  );
  assert.match(sectionOf("limits-title"), /<a href="#stores-title">/);
  assert.doesNotMatch(text, /older events keep their count|the month of the upgrade has partial event visitors/);
});

test("the stores section and docs/canister.md name the ic_env cookie", () => {
  const sentence =
    "The asset canister of the platform adds one technical cookie, ic_env, to the HTML pages of the dashboard and of the landing page. It holds the public key of the network and canister IDs, the same for each visitor. The dashboard reads it to find its backend canister. The script and the beacon set no cookie and read none, so your own pages get none from the analytics.";
  // visibleText puts a space after an inline element.
  assert.ok(visibleText(sectionOf("stores-title")).replaceAll(" ,", ",").includes(sentence));
  assert.ok(canisterDocs.replaceAll("`", "").includes(sentence));
});

test("docs.css wraps a long line of a code block", () => {
  const pre = cssRules(readStyle("docs")).find((r) => r.media === null && r.selectors.includes(".land .land-pre"));
  assert.equal(pre?.decls["white-space"], "pre-wrap");
  assert.equal(pre?.decls["overflow-wrap"], "anywhere");
});

test("the stores section names the country and says the IP is never stored", () => {
  const section = visibleText(sectionOf("stores-title"));
  assert.match(section, /country/);
  assert.match(section, /2-letter country from the IP/);
  assert.match(section, /never stores it|is never stored/);
});

test("the page does not contain the old name", () => {
  assert.ok(!html.includes("icp" + "board"));
});

test("every aria-controls target exists", () => {
  const ids = new Set(tags.map((t) => t.attrs.id));
  for (const t of tags)
    if (typeof t.attrs["aria-controls"] === "string")
      for (const id of t.attrs["aria-controls"].split(/\s+/)) assert.ok(ids.has(id), id);
});

test("no style element and no style attribute", () => {
  assert.ok(!tags.some((t) => t.name === "style"));
  assert.ok(!tags.some((t) => "style" in t.attrs));
});

const CHECKOUT = `git checkout "$(git tag --list 'v*' --sort=-v:refname | head -n 1)"`;

const BUNDLE_URL =
  "https://github.com/yhabib/cloud-engine-analytics/releases/latest/download/cloud-engine-analytics.icp";
const SUMS_URL = "https://github.com/yhabib/cloud-engine-analytics/releases/latest/download/SHA256SUMS";
const readme = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "README.md"), "utf8");
const canisterDocs = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "canister.md"), "utf8");
// A block inside a list item has the indent of the item on each line.
const readmeBlocks = [...readme.matchAll(/^( *)```sh\n([\s\S]*?)\n\1```/gm)].map((m) =>
  m[2]
    .split("\n")
    .map((line) => line.slice(m[1].length))
    .join("\n"),
);
const decode = (t: string): string =>
  t
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
const blockText = (id: string): string => {
  const m = html.match(new RegExp(`<code id="${id}">([\\s\\S]*?)</code>`));
  assert.ok(m, id);
  return decode(m[1].replace(/<\/?em>/g, ""));
};

test("the install section has the steps, commands and copy buttons", () => {
  const secHtml = sectionOf("install-title");
  assert.ok(secHtml.length > 0);
  const sec = visibleText(secHtml);
  for (const h of [
    "Install the app on your engine",
    "Add your site",
    "Add the script tag",
    "Upgrade",
    "Build from the source",
  ])
    assert.ok(sec.includes(h), h);
  for (const t of [
    `curl -fsSLO ${BUNDLE_URL}`,
    "mkdir analytics && tar -xzf cloud-engine-analytics.icp -C analytics",
    "icp deploy -e ic --engine <your-engine>",
    "git clone %GITHUB_URL%",
    "cd cloud-engine-analytics",
    "icp identity link web <name> --app <engine-console-host>",
    "icp identity default <name>",
    "bash scripts/install.sh <subnet-id>",
    "bash scripts/install.sh --engine <name>",
    "npm install --global @icp-sdk/icp-cli@1.8.0 @icp-sdk/ic-wasm@0.11.1 ic-mops",
    "git",
    "Node.js",
    "icp",
    "mops",
    "ic-wasm",
    "Dashboard: https://<your-dashboard-id>.icp.net",
    "Backend: https://<your-backend-id>.icp.net",
    "Next step:",
    CHECKOUT,
    "git fetch --tags",
    "add_owner",
    "icp deploy -e ic",
    "reinstall",
    "sha256sum --ignore-missing -c SHA256SUMS",
    "analytics/.icp/data/mappings/ic.ids.json",
  ])
    assert.ok(sec.includes(t), t);
  // --subnet appears once, in the sentence about the subnet.
  assert.equal(sec.split("--subnet").length - 1, 1);
  assert.match(sec, /--subnet <subnet-id> works too \(the subnet ID is on the Settings page of the engine\)/);
  const secTags = startTags(secHtml);
  const ids = secTags
    .filter((t) => t.name === "code")
    .map((t) => t.attrs.id)
    .filter((id): id is string => typeof id === "string");
  assert.ok(ids.length >= 5);
  for (const id of [
    "docs-identity",
    "docs-download",
    "docs-bundle",
    "docs-upgrade",
    "docs-upgrade-upload",
    "docs-upgrade-source",
    "docs-restore-ids",
  ])
    assert.ok(ids.includes(id), id);
  for (const id of ids) {
    assert.ok(
      secTags.some((t) => t.name === "button" && t.attrs.type === "button" && t.attrs["data-copy"] === id),
      id,
    );
  }
});

test("the README bundle blocks equal the docs bundle blocks", () => {
  for (const id of [
    "docs-identity",
    "docs-download",
    "docs-bundle",
    "docs-upgrade",
    "docs-upgrade-upload",
    "docs-restore-ids",
  ])
    assert.equal(readmeBlocks.filter((b) => b === blockText(id)).length, 1, id);
});

test("the upgrade removes the old bundle files and never the folder with the canister IDs", () => {
  const removed = blockText("docs-upgrade").match(/^rm .*$/gm);
  assert.deepEqual(removed, ["rm -rf analytics/canisters analytics/plugins"]);
  // A failed check of the download stops the commands that change the folder.
  assert.match(
    blockText("docs-upgrade"),
    /^sha256sum --ignore-missing -c SHA256SUMS && \{\nrm [\s\S]*\nicp deploy -e ic\n\}$/m,
  );
});

test("the drag and drop path links the bundle and the release page", () => {
  const step = html.match(/<li>Download [\s\S]*?<\/li>/)?.[0] ?? "";
  assert.deepEqual(
    startTags(step)
      .filter((t) => t.name === "a")
      .map((t) => String(t.attrs.href).replace("%GITHUB_URL%", "https://github.com/yhabib/cloud-engine-analytics")),
    [BUNDLE_URL, BUNDLE_URL.replace(/\/download\/.*/, "")],
  );
  assert.ok(readme.includes(`1. Download [the newest bundle](${BUNDLE_URL})`));
});

test("every release download URL is the bundle or its checksums", () => {
  for (const [name, content] of [
    ["README.md", readme],
    ["docs page", html],
  ] as const) {
    const urls = content.match(/\/releases\/(?:latest\/)?download\/[^\s"'`)<]*/g) ?? [];
    assert.ok(urls.length > 0, name);
    for (const u of urls)
      assert.ok(
        [BUNDLE_URL, SUMS_URL].includes(`https://github.com/yhabib/cloud-engine-analytics${u}`),
        `${name}: ${u}`,
      );
    assert.ok(!/releases\/(?:latest\/)?download(?![\/])/.test(content), name);
  }
});

test("the install section says the app costs no cycles on an engine", () => {
  const sec = visibleText(sectionOf("install-title"));
  assert.ok(
    sec.includes(
      "On a cloud engine the app costs no cycles. The engine includes computation and storage, the canisters hold 0 cycles, and there is nothing to top up.",
    ),
  );
  assert.ok(!/freezing|top-up/i.test(text));
});

test("the upgrade section restores the canister IDs file", () => {
  const sec = visibleText(sectionOf("install-title"));
  assert.ok(sec.includes(".icp/data/mappings/ic.ids.json"));
  assert.ok(sec.includes("mkdir -p .icp/data/mappings"));
  assert.ok(
    sec.includes(
      `printf '{"analytics":"%s","app":"%s"}\\n' '<analytics-id>' '<app-id>' > .icp/data/mappings/ic.ids.json`,
    ),
  );
});

test("the page has %LANDING_URL% only in the head and uses the dashboard tracker URL", () => {
  assert.ok(!html.slice(html.indexOf("</head>")).includes("%LANDING_URL%"));
  // The restore command for ic.ids.json and the dashboard URL after the deploy are the only places with these placeholders.
  assert.doesNotMatch(
    text.replace(/printf [^\n]*ic\.ids\.json/, "").replace("https://<app-id>.icp.net", ""),
    /<(?:app|analytics)-id>/,
  );
  assert.ok(text.includes("https://<your-dashboard-id>.icp.net/tracker.js"));
});

test("the head loads /ui/copy.js as a module", () => {
  const copy = tags.find((t) => t.name === "script" && t.attrs.src === "/ui/copy.js");
  assert.ok(copy);
  assert.equal(copy.attrs.type, "module");
  assert.ok(tags.findIndex((t) => t.name === "body") > tags.indexOf(copy));
});

test("built docs page has the repository URL in the clone line", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-docs-url-"));
  try {
    await build(out, {});
    const built = readFileSync(join(out, "docs", "index.html"), "utf8");
    assert.ok(visibleText(built).includes(`git clone ${GITHUB_URL}`));
    assert.ok(!built.includes("%GITHUB_URL%"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("built docs page links the releases page and has no placeholder", async () => {
  const out = mkdtempSync(join(tmpdir(), "landing-docs-rel-"));
  try {
    await build(out, {});
    const built = readFileSync(join(out, "docs", "index.html"), "utf8");
    assert.ok(
      startTags(built).some(
        (t) => t.name === "a" && t.attrs.href === "https://github.com/yhabib/cloud-engine-analytics/releases",
      ),
    );
    assert.ok(!built.includes("%GITHUB_URL%"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("the page uses the landing look: no old classes, land-h2, table of contents", () => {
  const classes = (t: Tag): string[] => String(t.attrs.class ?? "").split(/\s+/);
  for (const old of ["card", "card__body", "snippet", "copy__button", "page__heading"])
    assert.ok(!tags.some((t) => classes(t).includes(old)), old);
  const h2s = tags.filter((t) => t.name === "h2");
  assert.equal(h2s.length, 11);
  for (const t of h2s) assert.ok(classes(t).includes("land-h2"));
  const ids = h2s.map((t) => t.attrs.id);
  assert.deepEqual(ids, [
    "install-title",
    "script-title",
    "recipes-title",
    "goals-title",
    "funnels-title",
    "csp-title",
    "origins-title",
    "stores-title",
    "countries-from-ip",
    "memory",
    "limits-title",
  ]);
  const navHtml = html.match(/<nav\b[^>]*aria-label="On this page"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? "";
  assert.ok(navHtml);
  assert.deepEqual(
    startTags(navHtml)
      .filter((t) => t.name === "a")
      .map((t) => t.attrs.href),
    ids.map((id) => `#${id}`),
  );
});

test("code blocks: land-code markup, unique ids, copy buttons except the install output", () => {
  const blocks = html.match(/<div class="land-code">[\s\S]*?<\/div>/g) ?? [];
  assert.equal(tags.filter((t) => t.name === "pre").length, blocks.length);
  for (const t of tags.filter((t) => t.name === "pre")) assert.equal(t.attrs.class, "land-pre");
  assert.ok(blocks.length >= 10);
  const codeIds: string[] = [];
  let withoutButton = 0;
  for (const b of blocks) {
    assert.match(b, /^<div class="land-code">\s*<pre class="land-pre"><code\b/);
    const bt = startTags(b);
    const button = bt.find((t) => t.name === "button");
    const id = bt.find((t) => t.name === "code")?.attrs.id;
    if (button) {
      assert.equal(button.attrs.class, "land-copy");
      assert.equal(button.attrs.type, "button");
      assert.equal(button.attrs["data-copy"], id);
      assert.equal(typeof id, "string");
      codeIds.push(id as string);
    } else {
      withoutButton += 1;
      assert.ok(visibleText(b).startsWith("Installed Cloud Engine Analytics."));
    }
  }
  assert.equal(withoutButton, 1);
  assert.equal(new Set(codeIds).size, codeIds.length);
  const allCodeIds = tags.filter((t) => t.name === "code" && t.attrs.id).map((t) => t.attrs.id);
  assert.equal(new Set(allCodeIds).size, allCodeIds.length);
  for (const t of tags.filter((t) => typeof t.attrs["data-copy"] === "string"))
    assert.ok(allCodeIds.includes(t.attrs["data-copy"]), String(t.attrs["data-copy"]));
  for (const id of ["docs-tools", "docs-install", "docs-owner", "docs-snippet", "docs-upgrade", "docs-bundle"])
    assert.ok(allCodeIds.includes(id), id);
});

test("docs.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("docs");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
  const rules = cssRules(css);
  assert.ok(
    rules.some((r) => r.selectors.some((s: string) => s.includes(".docs-toc")) && r.decls.position === "sticky"),
  );
  assert.ok(rules.some((r) => r.media?.includes("900px") && r.decls.position === "static"));
});

test("has a memory section with the id memory", () => {
  assert.ok(tags.some((t) => t.name === "h2" && t.attrs.id === "memory"));
  assert.ok(visibleText(sectionOf("memory")).includes("wasm_memory_limit"));
});

test("documents the cea_ignore opt-out and the localhost test mode", () => {
  assert.ok(html.includes('localStorage.cea_ignore = "true"'));
  assert.ok(html.includes("data-allow-localhost"));
  assert.ok(html.includes('id="docs-opt-out"'));
});

test("documents the automatic outbound link and download events", () => {
  assert.ok(html.includes('data-auto-events="outbound,downloads"'));
  assert.ok(text.includes("https://<your-dashboard-id>.icp.net/tracker.auto.js"));
  assert.ok(tags.some((t) => t.name === "h3" && t.attrs.id === "docs-auto-events"));
  const ids = new Set(tags.map((t) => t.attrs.id));
  const copies = tags.filter((t) => typeof t.attrs["data-copy"] === "string");
  assert.ok(copies.length > 0);
  for (const t of copies) assert.ok(ids.has(t.attrs["data-copy"]), String(t.attrs["data-copy"]));
});

test("documents the Engagement tab of the Pages panel", () => {
  const lower = text.toLowerCase();
  assert.ok(text.includes("Engagement tab"));
  assert.ok(lower.includes("time on page"));
  assert.ok(lower.includes("scroll depth"));
  assert.ok(!html.includes('data-auto-events="engagement"'));
  assert.ok(text.includes("Only tracker.auto.js sends this data"));
  assert.ok(tags.some((t) => t.name === "h3" && t.attrs.id === "docs-engagement"));
  assert.ok(text.includes("The script sends one beacon at most for each page view."));
});

test("has a countries-from-ip section that names the gateway header", () => {
  assert.ok(tags.some((t) => t.name === "h2" && t.attrs.id === "countries-from-ip"));
  const secText = visibleText(sectionOf("countries-from-ip"));
  assert.ok(secText.includes("X-Country-Code"));
  assert.ok(!secText.includes("DB-IP"));
  assert.ok(!secText.includes("geo-update"));
});

test("the landing docs and the repository docs describe IP countries and time zone fallback", () => {
  assert.ok(text.includes("f.country=FR"));
  assert.ok(!text.includes("The dashboard still shows the approximate country from the time zone for now."));
  assert.ok(canisterDocs.split("\n").includes("## Countries from IP"));
  for (const md of [readme, canisterDocs])
    assert.ok(!md.includes("Countries are approximate: they come from the visitor's time zone"));
});
