import test from "node:test";
import assert from "node:assert/strict";
import { isHtml } from "@cloud-engine-analytics/shared/ui/html.js";
import { browserIcon, systemIcon, screenIcon, sourceIcon } from "./icons.js";

const id = (svg) => /data-icon="([^"]+)"/.exec(String(svg))[1];

test("browser icons", () => {
  const ids = {
    Chrome: "chrome",
    Safari: "safari",
    Firefox: "firefox",
    Edge: "edge",
    Opera: "opera",
    "Samsung Internet": "samsung-internet",
    Other: "browser-other",
    Nope: "browser-other",
  };
  for (const [k, v] of Object.entries(ids)) assert.equal(id(browserIcon(k)), v);
});

test("system icons", () => {
  const ids = {
    Windows: "windows",
    macOS: "macos",
    iOS: "ios",
    Android: "android",
    Linux: "linux",
    ChromeOS: "chromeos",
    Other: "system-other",
    Nope: "system-other",
  };
  for (const [k, v] of Object.entries(ids)) assert.equal(id(systemIcon(k)), v);
});

test("screen icons", () => {
  const ids = {
    desktop: "desktop",
    mobile: "mobile",
    tablet: "tablet",
    unknown: "screen-unknown",
    x: "screen-unknown",
  };
  for (const [k, v] of Object.entries(ids)) assert.equal(id(screenIcon(k)), v);
});

test("source icons", () => {
  const ids = {
    "": "link",
    "(none)": "link",
    "google.com": "google",
    "www.google.com": "google",
    "google.de": "google",
    "google.co.uk": "google",
    "bing.com": "bing",
    "duckduckgo.com": "duckduckgo",
    "x.com": "x",
    "twitter.com": "x",
    "t.co": "x",
    "github.com": "github",
    "gist.github.com": "github",
    "GITHUB.COM": "github",
    "linkedin.com": "linkedin",
    "www.linkedin.com": "linkedin",
    "lnkd.in": "linkedin",
    "reddit.com": "reddit",
    "old.reddit.com": "reddit",
    "chatgpt.com": "chatgpt",
    "chat.openai.com": "chatgpt",
    "news.ycombinator.com": "hacker-news",
    "example.com": "globe",
    "notgoogle.com": "globe",
    "github.com.evil.io": "globe",
    "forum.dfinity.org": "globe",
  };
  for (const [k, v] of Object.entries(ids)) assert.equal(id(sourceIcon(k)), v, k);
});

test("every icon is a self-contained monochrome svg", () => {
  const all = [
    ...["Chrome", "Safari", "Firefox", "Edge", "Opera", "Samsung Internet", "Other"].map(browserIcon),
    ...["Windows", "macOS", "iOS", "Android", "Linux", "ChromeOS", "Other"].map(systemIcon),
    ...["desktop", "mobile", "tablet", "unknown"].map(screenIcon),
    ...[
      "",
      "google.com",
      "bing.com",
      "duckduckgo.com",
      "x.com",
      "github.com",
      "linkedin.com",
      "reddit.com",
      "chatgpt.com",
      "news.ycombinator.com",
      "example.com",
    ].map(sourceIcon),
  ];
  for (const h of all) {
    assert.ok(isHtml(h));
    const s = String(h);
    assert.match(s, /^<svg class="ledger-icon"/);
    for (const t of ['aria-hidden="true"', 'focusable="false"', 'width="16"', 'height="16"', "currentColor"])
      assert.ok(s.includes(t), t);
    for (const bad of ["#", "rgb(", "url(", "http", "<image"]) assert.ok(!s.includes(bad), bad);
  }
});

test("every icon function returns Html", () => {
  for (const h of [
    browserIcon("Chrome"),
    browserIcon("x"),
    systemIcon("Linux"),
    screenIcon("mobile"),
    sourceIcon("github.com"),
    sourceIcon(""),
  ]) {
    assert.ok(isHtml(h));
  }
});
