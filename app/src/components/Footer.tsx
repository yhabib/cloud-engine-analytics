const GITHUB_URL = "https://github.com/yhabib/cloud-engine-analytics";

export function Footer() {
  return (
    <footer class="shell-footer">
      <div class="shell__inner shell-footer__inner">
        <span class="shell-footer__note">No cookies. The IP is never stored. The data lives on your engine.</span>
        <a class="shell-footer__link" href={GITHUB_URL} rel="noopener">
          GitHub
        </a>
      </div>
    </footer>
  );
}
