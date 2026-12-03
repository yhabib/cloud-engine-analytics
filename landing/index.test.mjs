import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build, trackerFile } from "./build.mjs";

const here = dirname(fileURLToPath(import.meta.url));

test("index.html has exactly one script tag loading /tracker.js", () => {
  const html = readFileSync(join(here, "index.html"), "utf8");
  const tags = html.match(/<script\b[^>]*>/gi) ?? [];
  assert.equal(tags.length, 1);
  assert.equal(tags[0].match(/\ssrc="([^"]*)"/)?.[1], "/tracker.js");
});

test("build writes index.html and a byte-identical tracker.js", () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    build(out);
    assert.ok(existsSync(join(out, "index.html")));
    assert.ok(readFileSync(join(out, "tracker.js")).equals(readFileSync(trackerFile)));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("index.html links /styles.css", () => {
  const html = readFileSync(join(here, "index.html"), "utf8");
  assert.match(html, /<link rel="stylesheet" href="\/styles\.css">/);
});

test("build writes styles.css starting with tokens.css and containing base.css", () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    build(out);
    const css = readFileSync(join(out, "styles.css"), "utf8");
    assert.ok(css.startsWith(readFileSync(join(here, "styles/tokens.css"), "utf8")));
    assert.ok(css.includes(readFileSync(join(here, "styles/base.css"), "utf8")));
    assert.ok(css.indexOf("box-sizing") > css.indexOf("--control-height"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("build works while landing/ui does not exist", () => {
  const out = mkdtempSync(join(tmpdir(), "landing-"));
  try {
    build(out);
    if (!existsSync(join(here, "ui"))) assert.ok(!existsSync(join(out, "ui")));
    assert.ok(existsSync(join(out, "styles.css")));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
