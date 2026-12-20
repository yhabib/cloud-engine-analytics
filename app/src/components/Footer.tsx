import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { pageCanisterId } from "../lib/canister-id.ts";
import { outsideLinkAttrs } from "../lib/outside-link.ts";
import type { FullClient } from "../lib/shared.ts";
import { footerVersions } from "../lib/versions.ts";

const GITHUB_URL = "https://github.com/yhabib/cloud-engine-analytics";

// The client of the page, so the footer shares its agent.
export function Footer({ client, credit }: { client: FullClient | null; credit?: ComponentChildren }) {
  const [canisterId] = useState(pageCanisterId);
  const [backendVersion, setBackendVersion] = useState<string | null>(null);

  useEffect(() => {
    if (!client) return;
    void client.version().then(setBackendVersion, () => setBackendVersion(null));
  }, [client]);

  return (
    <footer class="shell-footer">
      <div class="shell__inner shell-footer__inner">
        <span class="shell-footer__note">No cookies. The IP is never stored. The data lives on your engine.</span>
        <span data-versions>{footerVersions(__APP_VERSION__, canisterId ? backendVersion : undefined)}</span>
        {credit}
        <a class="shell-footer__link" href={GITHUB_URL} rel="noopener" {...outsideLinkAttrs(GITHUB_URL)}>
          GitHub
        </a>
      </div>
    </footer>
  );
}
