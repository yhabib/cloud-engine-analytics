import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { startTags as rawStartTags, visibleText } from "./html-helpers.mjs";

type Tag = { name: string; attrs: Record<string, string | true | undefined> };
const startTags = (html: string): Tag[] => rawStartTags(html) as Tag[];

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");

const titleOf = (html: string): string => {
  const m = html.match(/<title>([\s\S]*?)<\/title>/i);
  assert.ok(m, "missing <title>");
  return visibleText(m[1]);
};

const otherProducts = /\b(?:Plausible|Google Analytics|Fathom|Matomo|Umami|Simple Analytics)\b/i;

test("landing/canister.yaml has the console variables", () => {
  const vars: Record<string, string> = {};
  let inside = false;
  for (const line of read("./canister.yaml").split("\n")) {
    if (/^\s*environment_variables:\s*$/.test(line)) {
      inside = true;
      continue;
    }
    if (inside && /^\S/.test(line)) inside = false;
    const m = inside ? line.match(/^\s+(\w+):\s*"([^"]*)"\s*$/) : null;
    if (m) vars[m[1]] = m[2];
  }
  assert.deepEqual(vars, {
    __META_PROJECT: "Analytics Landing Page",
    __META_NAME: "Website",
    __META_MAIN_CANISTER: "true",
    __META_ICON_PATH: "/icon.svg",
  });
});

test("landing/icp.yaml lists only the landing canister", () => {
  const listed = read("./icp.yaml")
    .split("\n")
    .map((l) => l.match(/^\s+-\s+(\S+)\s*$/)?.[1])
    .filter(Boolean);
  assert.deepEqual(listed, ["."]);
});

test("landing/index.html has the title, description, Open Graph and Twitter card metadata", () => {
  const html = read("./index.html");
  const tags = startTags(html);
  const metaName = (name: string) => tags.find((t) => t.name === "meta" && t.attrs.name === name)?.attrs.content;
  const metaProp = (prop: string) => tags.find((t) => t.name === "meta" && t.attrs.property === prop)?.attrs.content;

  const description =
    "Privacy-first web analytics that runs on your own ICP cloud engine. No cookies, no consent banner, no third party. The data stays in a canister that you own.";
  const title = titleOf(html);

  assert.equal(title, "Cloud Engine Analytics: web analytics that never leaves your engine");
  assert.equal(metaName("description"), description);
  assert.equal(metaProp("og:type"), "website");
  assert.equal(metaProp("og:site_name"), "Cloud Engine Analytics");
  assert.equal(metaProp("og:title"), "Analytics that never leaves your engine.");
  assert.equal(metaProp("og:description"), description);
  assert.equal(metaProp("og:image:width"), "1200");
  assert.equal(metaProp("og:image:height"), "630");
  assert.equal(metaProp("og:image:alt"), "Cloud Engine Analytics: analytics that never leaves your engine.");
  assert.equal(metaName("twitter:card"), "summary_large_image");
  assert.equal(metaName("twitter:title"), metaProp("og:title"));
  assert.equal(metaName("twitter:description"), description);
  assert.equal(metaName("twitter:image"), "%LANDING_URL%/og.png");
  assert.equal(metaName("twitter:image"), metaProp("og:image"));
  assert.equal(metaName("twitter:image:alt"), metaProp("og:image:alt"));
  assert.equal(tags.find((t) => t.name === "link" && t.attrs.rel === "canonical")?.attrs.href, "%LANDING_URL%/");
  assert.equal(metaProp("og:url"), "%LANDING_URL%/");
  // The build writes the JSON-LD block here, with the host that it knows.
  assert.equal(html.match(/<!-- land:jsonld -->/g)?.length, 1);
  assert.ok(html.indexOf("<!-- land:jsonld -->") < html.indexOf("</head>"));

  assert.doesNotMatch(title, otherProducts);
  assert.doesNotMatch(description, otherProducts);
  for (const tag of tags) {
    const key = tag.name === "meta" ? (tag.attrs.property ?? tag.attrs.name) : undefined;
    if (typeof key === "string" && /^(?:og|twitter):/.test(key)) {
      assert.doesNotMatch(String(tag.attrs.content ?? ""), otherProducts, key);
    }
  }
});

test("landing/docs/index.html has the Docs title, a canonical link, Open Graph and Twitter card metadata", () => {
  const html = read("./docs/index.html");
  const tags = startTags(html);
  const metaName = (name: string) => tags.find((t) => t.name === "meta" && t.attrs.name === name)?.attrs.content;
  const metaProp = (prop: string) => tags.find((t) => t.name === "meta" && t.attrs.property === prop)?.attrs.content;
  const title = titleOf(html);
  const description = metaName("description");

  assert.equal(title, "Docs: Cloud Engine Analytics");
  assert.ok(typeof description === "string" && description.length > 50);
  assert.equal(tags.find((t) => t.name === "link" && t.attrs.rel === "canonical")?.attrs.href, "%LANDING_URL%/docs/");
  assert.equal(metaProp("og:type"), "article");
  assert.equal(metaProp("og:site_name"), "Cloud Engine Analytics");
  assert.equal(metaProp("og:title"), title);
  assert.equal(metaProp("og:description"), description);
  assert.equal(metaProp("og:url"), "%LANDING_URL%/docs/");
  assert.equal(metaProp("og:image"), "%LANDING_URL%/og.png");
  assert.equal(metaProp("og:image:width"), "1200");
  assert.equal(metaProp("og:image:height"), "630");
  assert.equal(metaName("twitter:card"), "summary_large_image");
  assert.equal(metaName("twitter:title"), title);
  assert.equal(metaName("twitter:description"), description);
  assert.equal(metaName("twitter:image"), "%LANDING_URL%/og.png");
  for (const page of ["./index.html", "./docs/index.html"]) {
    const names = startTags(read(page))
      .filter((t) => t.name === "meta")
      .map((t) => t.attrs.property ?? t.attrs.name);
    assert.equal(new Set(names).size, names.length, page);
  }
});
