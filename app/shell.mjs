export const GITHUB_URL = "https://github.com/yhabib/cloud-engine-analytics";

const PAGES = ["landing", "docs", "dashboard", "settings"];

const escapeAttr = (v) => String(v).replaceAll("&", "&amp;").replaceAll('"', "&quot;");

// Internal links (those that start with "/") carry ?canister= on the pages that load ui/shell.js.
const carry = (href) => (href.startsWith("/") ? " data-canister-link" : "");

export function renderHeader(page, links) {
  if (!PAGES.includes(page)) {
    throw new Error(`Unknown shell page: ${String(page)}`);
  }
  if (!links || ["home", "docs", "dashboard"].some((k) => typeof links[k] !== "string")) {
    throw new Error("Shell links need home, docs and dashboard");
  }
  const href = (k) => escapeAttr(links[k]);
  const current = (name) => (page === name ? ' aria-current="page"' : "");
  const auth =
    page === "dashboard" || page === "settings"
      ? '<button type="button" class="button shell-header__auth" id="auth-button" disabled>Sign in</button>'
      : "";
  const theme = '<button type="button" class="shell-header__theme" data-theme-toggle></button>';
  return (
    '<header class="shell-header"><div class="shell__inner shell-header__inner">' +
    `<a class="shell-header__brand" href="${href("home")}"${carry(links.home)}>cloud-engine-analytics</a>` +
    '<nav class="shell-header__nav" aria-label="Main">' +
    `<a class="shell-header__link" href="${href("docs")}"${carry(links.docs)}${current("docs")}>Docs</a>` +
    `<a class="shell-header__link" href="${href("dashboard")}"${carry(links.dashboard)}${current("dashboard")}>Dashboard</a>` +
    "</nav>" +
    theme +
    auth +
    "</div></header>"
  );
}

const APP_PAGES = ["dashboard", "settings"];

const NAV_TOGGLE =
  '<button type="button" class="dash-nav-toggle" id="nav-toggle" aria-controls="dash-nav" aria-expanded="false" aria-label="Menu">' +
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16" /></svg>' +
  "</button>";

export function renderAppHeader(page, links) {
  if (!APP_PAGES.includes(page)) {
    throw new Error(`Unknown app header page: ${String(page)}`);
  }
  if (!links || ["home", "docs", "dashboard", "settings"].some((k) => typeof links[k] !== "string")) {
    throw new Error("App header links need home, docs, dashboard and settings");
  }
  const href = (k) => escapeAttr(links[k]);
  const current = (name) => (page === name ? ' aria-current="page"' : "");
  const dash = page === "dashboard";
  return (
    '<header class="dash-top">' +
    `<a class="dash-brand" href="${href("home")}" data-canister-link><img src="/icon.svg" width="28" height="28" alt="" />Analytics</a>` +
    (dash ? NAV_TOGGLE : "") +
    `<nav class="dash-nav"${dash ? ' id="dash-nav"' : ""} aria-label="Main">` +
    `<a href="${href("dashboard")}" data-canister-link${current("dashboard")}>Dashboard</a>` +
    `<a id="settings-link" href="${href("settings")}" data-canister-link${current("settings")}>Settings</a>` +
    `<a href="${href("docs")}">Docs</a>` +
    "</nav>" +
    '<span class="dash-spacer"></span>' +
    '<button type="button" class="keys-btn" data-theme-toggle></button>' +
    (dash ? '<button type="button" id="help-button" aria-label="Keyboard shortcuts">?</button>' : "") +
    '<button type="button" class="dash-pill" id="auth-button" disabled>Sign in</button>' +
    (dash ? '<div id="help-panel" hidden></div>' : "") +
    "</header>"
  );
}

export function renderFooter() {
  return `<footer class="shell-footer"><div class="shell__inner shell-footer__inner"><span class="shell-footer__note">No cookies. The IP is never stored. The data lives on your engine.</span><a class="shell-footer__link" href="${GITHUB_URL}" rel="noopener">GitHub</a></div></footer>`;
}

const THEME_SCRIPT =
  'try{var t=localStorage.theme;if(t!=="dark"&&t!=="system")t="light";' +
  'if(t==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";' +
  'document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}';

export function renderTheme() {
  return `<script>${THEME_SCRIPT}</script><script type="module" src="/ui/theme.js"></script>`;
}

export function applyShell(html, links) {
  return html.replace(/<!-- shell:(app-header +[^\s>]*|header(?: +([^\s>]*))?|footer|theme) *-->/g, (marker, body, page) => {
    if (body.startsWith("app-header")) return renderAppHeader(body.split(/ +/)[1], links);
    if (body === "footer") return renderFooter();
    if (body === "theme") return renderTheme();
    return renderHeader(page, links);
  });
}
