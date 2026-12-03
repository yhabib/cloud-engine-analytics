import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { build, formatKb, renderHtml, trackerFile, trackerKb } from "./build.mjs";

const A = "aaaaa-bbbbb-ccccc-ddddd-cai";
const L = "rrkah-fqaaa-aaaaa-aaaaq-cai";

test("replaces every occurrence of both placeholders", () => {
  const out = renderHtml("%ANALYTICS_URL% %LANDING_URL% %ANALYTICS_URL% %LANDING_URL%", {
    ANALYTICS_CANISTER_ID: A,
    LANDING_CANISTER_ID: ` ${L}\n`,
  });
  assert.equal(out, `https://${A}.icp.net https://${L}.icp.net https://${A}.icp.net https://${L}.icp.net`);
});

test("%ANALYTICS_ID% becomes the bare trimmed ID", () => {
  assert.equal(renderHtml("%ANALYTICS_ID%|%ANALYTICS_ID%", { ANALYTICS_CANISTER_ID: `  ${A}\n` }), `${A}|${A}`);
  assert.equal(
    renderHtml("?canister=%ANALYTICS_ID% %ANALYTICS_URL%", { ANALYTICS_CANISTER_ID: A }),
    `?canister=${A} https://${A}.icp.net`,
  );
});

test("missing, empty or invalid values become the empty string", () => {
  const bad = ["", "   ", "ABCDE-FGHIJ", "https://evil.example", '"><script>', "aaaaa", "aaaaa-bbbbbb", "aaaaa-1bbbb"];
  assert.equal(renderHtml("[%ANALYTICS_URL%][%LANDING_URL%]", {}), "[][]");
  assert.equal(renderHtml("[%ANALYTICS_ID%]", {}), "[]");
  for (const v of bad) assert.equal(renderHtml("[%ANALYTICS_ID%]", { ANALYTICS_CANISTER_ID: v }), "[]", v);
  for (const v of bad) {
    assert.equal(renderHtml("[%ANALYTICS_URL%][%LANDING_URL%]", { ANALYTICS_CANISTER_ID: v, LANDING_CANISTER_ID: v }), "[][]", v);
  }
});

test("text without placeholders is unchanged", () => {
  const t = "<html>%OTHER% $& $1</html>";
  assert.equal(renderHtml(t, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L }), t);
});

test("build writes index.html with no placeholders left", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L });
    const out = readFileSync(join(dir, "index.html"), "utf8");
    assert.ok(!out.includes("%ANALYTICS_URL%"));
    assert.ok(!out.includes("%LANDING_URL%"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("build writes docs/index.html with both URLs filled", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L });
    const out = readFileSync(join(dir, "docs", "index.html"), "utf8");
    assert.ok(out.includes(`data-canister-url="https://${A}.icp.net"`));
    assert.ok(out.includes(`https://${L}.icp.net/tracker.js`));
    assert.ok(!out.includes("%"));
    assert.ok(out.includes(`href="/index.html?canister=${A}"`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("with an empty env the docs tracker tag has an empty canister url", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, {});
    const out = readFileSync(join(dir, "docs", "index.html"), "utf8");
    assert.ok(out.includes('data-canister-url=""'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("build writes the dashboard bundle and page", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L });
    assert.ok(existsSync(join(dir, "dashboard.js")));
    assert.ok(existsSync(join(dir, "dashboard.html")));
    assert.ok(readFileSync(join(dir, "dashboard.html"), "utf8").includes('src="/dashboard.js"'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("build writes the settings bundle and page", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A, LANDING_CANISTER_ID: L });
    assert.ok(existsSync(join(dir, "settings.js")));
    assert.ok(existsSync(join(dir, "settings.html")));
    assert.ok(readFileSync(join(dir, "settings.html"), "utf8").includes('src="/settings.js"'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("build copies fonts and icon and emits Switzer @font-face rules", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-build-"));
  try {
    await build(dir, {});
    for (const w of [400, 500, 600]) {
      const bytes = readFileSync(join(dir, "fonts", `switzer-${w}.woff2`));
      assert.ok(bytes.length > 0);
      assert.equal(bytes.subarray(0, 4).toString("latin1"), "wOF2");
    }
    assert.deepEqual(
      readFileSync(join(dir, "icon.svg")),
      readFileSync(new URL("../design/icon.svg", import.meta.url)),
    );
    const css = readFileSync(join(dir, "styles.css"), "utf8");
    const rules = css.match(/@font-face\s*{[^}]*}/g).filter((r) => /font-family:\s*"Switzer"/.test(r));
    assert.equal(rules.length, 3);
    for (const r of rules) {
      assert.match(r, /font-display:\s*swap/);
      assert.match(r, /url\("\/fonts\/switzer-(400|500|600)\.woff2"\)/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("formatKb rounds up to one decimal with 1 kB = 1000 bytes", () => {
  assert.equal(formatKb(1400), "1.4");
  assert.equal(formatKb(1401), "1.5");
  assert.equal(formatKb(999), "1.0");
  assert.equal(formatKb(1), "0.1");
  assert.equal(formatKb(1000), "1.0");
});

test("renderHtml replaces every %TRACKER_KB% and defaults to empty", () => {
  assert.equal(renderHtml("%TRACKER_KB% kB, %TRACKER_KB%", {}, { trackerKb: "1.4" }), "1.4 kB, 1.4");
  assert.equal(renderHtml("[%TRACKER_KB%]", {}), "[]");
  assert.equal(renderHtml("[%TRACKER_KB%]", {}, { trackerKb: "$&" }), "[$&]");
});

test("build computes the tracker size from the built file and leaves no placeholder", async () => {
  const dir = mkdtempSync(join(tmpdir(), "landing-kb-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: A });
    const kb = formatKb(gzipSync(readFileSync(join(dir, "tracker.js"))).length);
    assert.equal(kb, trackerKb());
    assert.equal(trackerKb(trackerFile), kb);
    assert.equal(renderHtml("%TRACKER_KB%", {}, { trackerKb: trackerKb() }), kb);
    for (const f of ["index.html", "docs/index.html", "dashboard.html", "settings.html"]) {
      if (existsSync(join(dir, f))) assert.ok(!readFileSync(join(dir, f), "utf8").includes("%TRACKER_KB%"), f);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("renderHtml fills placeholders in the header", () => {
  const id = "aaaaa-bbbbb-ccccc-ddddd-cai";
  const out = renderHtml("<!-- shell:header docs -->", { ANALYTICS_CANISTER_ID: id });
  assert.ok(out.includes(`canister=${id}`));
  assert.ok(!out.includes("%"));
});
