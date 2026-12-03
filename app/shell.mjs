export const GITHUB_URL = "https://github.com/dfinity/cloud-engine-analytics";

const PAGES = ["landing", "docs", "dashboard", "settings"];

export function renderHeader(page) {
  if (!PAGES.includes(page)) {
    throw new Error(`Unknown shell page: ${String(page)}`);
  }
  const current = (name) => (page === name ? ' aria-current="page"' : "");
  const auth =
    page === "dashboard" || page === "settings"
      ? '<button type="button" class="button shell-header__auth" id="auth-button" disabled>Sign in</button>'
      : "";
  const theme = '<button type="button" class="shell-header__theme" data-theme-toggle></button>';
  return (
    '<header class="shell-header"><div class="shell__inner shell-header__inner">' +
    '<a class="shell-header__brand" href="/index.html?canister=%ANALYTICS_ID%">cloud-engine-analytics</a>' +
    '<nav class="shell-header__nav" aria-label="Main">' +
    `<a class="shell-header__link" href="/docs/index.html?canister=%ANALYTICS_ID%" data-canister-link${current("docs")}>Docs</a>` +
    `<a class="shell-header__link" href="/dashboard.html?canister=%ANALYTICS_ID%" data-canister-link${current("dashboard")}>Dashboard</a>` +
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

export function applyShell(html) {
  return html.replace(/<!-- shell:(header(?: +([^\s>]*))?|footer|theme) *-->/g, (marker, body, page) => {
    if (body === "footer") return renderFooter();
    if (body === "theme") return renderTheme();
    return renderHeader(page);
  });
}
