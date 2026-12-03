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
  return (
    '<header class="shell-header"><div class="shell__inner shell-header__inner">' +
    '<a class="shell-header__brand" href="/index.html?canister=%ANALYTICS_ID%">cloud-engine-analytics</a>' +
    '<nav class="shell-header__nav" aria-label="Main">' +
    `<a class="shell-header__link" href="/docs/index.html?canister=%ANALYTICS_ID%" data-canister-link${current("docs")}>Docs</a>` +
    `<a class="shell-header__link" href="/dashboard.html?canister=%ANALYTICS_ID%" data-canister-link${current("dashboard")}>Dashboard</a>` +
    "</nav>" +
    auth +
    "</div></header>"
  );
}

export function renderFooter() {
  return `<footer class="shell-footer"><div class="shell__inner shell-footer__inner"><span class="shell-footer__note">No cookies. The IP is never stored. The data lives on your engine.</span><a class="shell-footer__link" href="${GITHUB_URL}" rel="noopener">GitHub</a></div></footer>`;
}

export function applyShell(html) {
  return html.replace(/<!-- shell:(header(?: +([^\s>]*))?|footer) *-->/g, (marker, body, page) => {
    if (body === "footer") return renderFooter();
    return renderHeader(page);
  });
}
