import test from "node:test";
import assert from "node:assert/strict";
import {
  ownerCommand,
  renderNotOwner as renderNotOwnerHtml,
  renderCreateSite as renderCreateSiteHtml,
  installSnippet,
  canisterUrl,
  renderWaiting as renderWaitingHtml,
  renderNotice as renderNoticeHtml,
  hasData,
  RETENTION_DAYS,
  POLL_MS,
} from "./onboarding.js";
import { escape } from "@cloud-engine-analytics/shared/ui/html.js";
import { readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.mjs";

const renderNotOwner = (...a) => String(renderNotOwnerHtml(...a));
const renderCreateSite = (...a) => String(renderCreateSiteHtml(...a));
const renderWaiting = (...a) => String(renderWaitingHtml(...a));
const renderNotice = (...a) => String(renderNoticeHtml(...a));

const NASTY = `<"&`;
const ESCAPED = "&lt;&quot;&amp;";

test("ownerCommand returns the exact command", () => {
  assert.equal(
    ownerCommand("abc-cai", "aaaaa-aa"),
    `icp canister call -e ic abc-cai add_owner '(principal "aaaaa-aa")'`,
  );
});

test("renderNotOwner shows principal, command and retry, not an alert", () => {
  const html = renderNotOwner({ principal: "p-1", canisterId: "c-1" });
  assert.match(html, /<div class="dashboard__state onboarding">/);
  assert.match(html, /<code data-principal>p-1<\/code>/);
  assert.ok(
    html.includes(`<pre class="snippet"><code data-command>${escape(ownerCommand("c-1", "p-1"))}</code></pre>`),
  );
  assert.match(html, /<button type="button" class="button" data-action="retry">Check again<\/button>/);
  assert.ok(!html.includes('role="alert"'));
});

test("renderNotOwner escapes its inputs", () => {
  const html = renderNotOwner({ principal: NASTY, canisterId: NASTY });
  assert.ok(!html.includes(NASTY));
  assert.ok(html.includes(ESCAPED));
});

test("renderCreateSite renders the form", () => {
  const html = renderCreateSite({ error: "Bad id" });
  assert.match(html, /Create your first site/);
  assert.match(html, /<form class="settings__form" data-form="create-site" novalidate>/);
  assert.match(html, /name="id"/);
  assert.match(html, /name="origins"/);
  assert.match(html, /<p class="settings__error" data-form-error role="alert">Bad id<\/p>/);
  assert.match(html, /<input[^>]*id="create-site-id"[^>]*aria-describedby="create-site-id-hint"/);
  assert.match(html, /<textarea[^>]*id="create-site-origins"[^>]*aria-describedby="create-site-origins-hint"/);
  assert.ok(
    html.includes(
      `<span class="field__hint" id="create-site-id-hint">A short name for this site, used in the tracking snippet. Lowercase letters, digits and hyphens, up to 64 characters.</span>`,
    ),
  );
  assert.ok(
    html.includes(
      `<span class="field__hint" id="create-site-origins-hint">The addresses your site is served from, one per line, like https://example.com. Visits from other addresses are not counted.</span>`,
    ),
  );
  assert.ok(!/<button[^>]*disabled/.test(html));
  assert.match(renderCreateSite(), /Create site/);
});

test("renderCreateSite disables submit when busy and escapes values", () => {
  const busy = renderCreateSite({ busy: true });
  assert.match(busy, /<button type="submit"[^>]* disabled>Create site/);
  const html = renderCreateSite({ id: NASTY, origins: NASTY, error: NASTY });
  assert.ok(!html.includes(NASTY));
  assert.ok(html.includes(`value="${ESCAPED}"`));
  assert.ok(html.includes(`>${ESCAPED}</textarea>`));
});

test("installSnippet returns the exact string", () => {
  assert.equal(
    installSnippet({ site: "s", canisterId: "c-1", trackerUrl: "https://x.test/tracker.js" }),
    `<script defer src="https://x.test/tracker.js" data-site-id="s" data-canister-url="https://c-1.icp.net"></script>`,
  );
});

test("renderWaiting shows snippet, site and status", () => {
  const args = { site: "my-site", canisterId: "c-1", trackerUrl: "/tracker.js" };
  const html = renderWaiting(args);
  assert.match(html, /<div class="dashboard__state onboarding" data-waiting>/);
  assert.match(html, /my-site/);
  assert.ok(html.includes(`<pre class="snippet"><code data-snippet>${escape(installSnippet(args))}</code></pre>`));
  assert.match(html, /<p role="status">Waiting for the first visit…<\/p>/);
  assert.ok(!html.includes("<button"));
});

test("renderWaiting escapes its inputs", () => {
  const html = renderWaiting({ site: NASTY, canisterId: NASTY, trackerUrl: NASTY });
  assert.ok(!html.includes(NASTY));
  assert.ok(html.includes(ESCAPED));
});

test("hasData", () => {
  assert.equal(hasData({ total: { views: 0 }, days: [], events: [] }), false);
  assert.equal(hasData({}), false);
  assert.equal(hasData({ total: { views: 3 }, days: [], events: [] }), true);
  assert.equal(hasData({ total: { views: 0 }, days: [{}], events: [] }), true);
  assert.equal(hasData({ total: { views: 0 }, days: [], events: [{}] }), true);
});

test("constants", () => {
  assert.equal(RETENTION_DAYS, 396);
  assert.equal(POLL_MS, 5000);
});

test("onboarding.css uses only tokens", () => {
  const css = readStyle("onboarding");
  assert.ok(!hasRawColor(css));
  for (const v of usedVars(css)) assert.ok(tokenNames().has(v), v);
});

test("renderNotice renders a link action and a button action, escaped, neutral", () => {
  const link = renderNotice({ text: NASTY, action: { label: NASTY, href: `/x?a="b"&c=<` } });
  assert.match(link, /^<div class="dashboard__state" data-notice>/);
  assert.ok(link.includes(`<p>${ESCAPED}</p>`));
  assert.ok(link.includes(`<a class="button button--primary" href="/x?a=&quot;b&quot;&amp;c=&lt;">${ESCAPED}</a>`));
  const btn = renderNotice({ text: "t", action: { label: "Go", action: `a"b` } });
  assert.ok(btn.includes(`<button type="button" class="button button--primary" data-action="a&quot;b">Go</button>`));
  for (const html of [link, btn]) {
    assert.doesNotMatch(html, /role="alert"|dashboard__state--error|data-action="retry"/);
  }
});

const AN = "ryjl3-tyaaa-aaaaa-aaaba-cai";
const DASH = "rrkah-fqaaa-aaaaa-aaaaq-cai";
const canisterAttr = (s) => s.match(/data-canister-url="([^"]*)"/)[1];

test("custom domains keep the icp.net canister url and the dashboard tracker src", () => {
  for (const host of ["example.com", "stats.example.com"]) {
    const location = { protocol: "https:", host };
    const s = installSnippet({ site: "a", canisterId: AN, trackerUrl: `https://${host}/tracker.js`, location });
    assert.ok(s.includes(`src="https://${host}/tracker.js"`));
    assert.equal(canisterAttr(s), `https://${AN}.icp.net`);
    assert.ok(!canisterAttr(s).includes("example.com"));
  }
});

test("canisterUrl follows a canister-subdomain gateway", () => {
  assert.equal(canisterUrl({ protocol: "http:", host: `${DASH}.localhost:8000` }, AN), `http://${AN}.localhost:8000`);
  assert.equal(canisterUrl({ protocol: "https:", host: `${DASH}.icp0.io` }, AN), `https://${AN}.icp0.io`);
  const args = { site: "a", canisterId: AN, trackerUrl: "/tracker.js" };
  assert.equal(
    installSnippet({ ...args, location: { protocol: "https:", host: `${DASH}.icp.net` } }),
    installSnippet(args),
  );
});

test("canisterUrl falls back to icp.net without a usable location", () => {
  const want = `https://${AN}.icp.net`;
  assert.equal(canisterUrl(undefined, AN), want);
  assert.equal(canisterUrl(null, AN), want);
  assert.equal(canisterUrl({ protocol: "http:", host: "localhost:8000" }, AN), want);
  assert.equal(
    installSnippet({ site: "a", canisterId: AN, trackerUrl: "/t.js" }).includes(`data-canister-url="${want}"`),
    true,
  );
});
