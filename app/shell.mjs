export const GITHUB_URL = "https://github.com/dfinity/cloud-engine-analytics";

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
  return html.replace(/<!-- shell:(header(?: +([^\s>]*))?|footer|theme) *-->/g, (marker, body, page) => {
    if (body === "footer") return renderFooter();
    if (body === "theme") return renderTheme();
    return renderHeader(page, links);
  });
}
