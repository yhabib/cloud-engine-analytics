import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { CommandBlock } from "../components/CopyButton.tsx";
import { docsPart } from "../lib/docs-url.ts";
import { installSnippet } from "../lib/onboarding.ts";
import { outsideLinkAttrs } from "../lib/outside-link.ts";
import type { FullClient } from "../lib/shared.ts";

// A reason why no visit shows, with its part of the docs.
function Reason(props: { part?: string; label?: string; children: ComponentChildren }) {
  const href = props.part ? docsPart(props.part) : null;
  return (
    <li>
      {props.children}
      {href && (
        <>
          {" "}
          <a href={href} {...outsideLinkAttrs(href)}>
            {props.label}
          </a>
        </>
      )}
    </li>
  );
}

// The install guide of a site with no data yet. The page polls for the first visit.
export function Waiting(props: { site: string; canisterId: string | null; client: FullClient | null }) {
  const { site, canisterId, client } = props;
  const snippet = installSnippet({
    site,
    canisterId,
    trackerUrl: `${window.location.origin}/tracker.js`,
    location: { protocol: window.location.protocol, host: window.location.host },
  });
  // The first origin of the site. Until it is known, and for a viewer, step 3 has no link.
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => {
    if (!client) return;
    let live = true;
    client.listSites().then(
      (list) => {
        const first = list.find((s) => s.id === site)?.origins[0];
        if (live && first && /^https?:\/\//.test(first)) setOrigin(first);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [client, site]);

  return (
    <div class="dashboard__state onboarding" data-waiting>
      <p class="state-lead">
        Site <strong>{site}</strong> has no data yet.
      </p>
      <ol class="owner-steps">
        <li>
          Copy the tag.
          <CommandBlock name="snippet" text={snippet} />
        </li>
        <li>
          Put it in the <code>&lt;head&gt;</code> of each page of your site, and publish your site.
        </li>
        <li>
          Open{" "}
          {origin ? (
            <a href={origin} target="_blank" rel="noopener" data-open-site>
              your site
            </a>
          ) : (
            "your site"
          )}
          . This page shows the first visit by itself.
        </li>
      </ol>
      <p class="waiting-status" role="status">
        <span class="waiting-mark" aria-hidden="true" />
        Waiting for the first visit…
      </p>
      <details class="owner-more" data-no-visit>
        <summary>No visit shows</summary>
        <ul class="waiting-reasons">
          <Reason part="origins-title" label="Allowed origins">
            The address of your site is not in the origins of this site.
          </Reason>
          <Reason part="csp-title" label="Content Security Policy">
            The Content Security Policy of your site blocks the tag or its requests.
          </Reason>
          <Reason part="optout-title" label="Your own visits">
            Your browser has <code>cea_ignore</code> set, so the tag sends nothing.
          </Reason>
          <Reason part="docs-localhost" label="Test on localhost">
            The page runs on localhost, where the tag sends nothing.
          </Reason>
          {/* The docs have no part for this one. */}
          <Reason>An ad blocker stops the tag. Turn it off for your site, and load the page again.</Reason>
        </ul>
      </details>
    </div>
  );
}
