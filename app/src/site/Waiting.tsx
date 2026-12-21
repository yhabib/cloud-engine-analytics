import { CommandBlock } from "../components/CopyButton.tsx";
import { installSnippet } from "../lib/onboarding.ts";

// The install snippet, while the site has no data yet. The page polls for the first visit.
export function Waiting(props: { site: string; canisterId: string | null }) {
  const { site, canisterId } = props;
  const snippet = installSnippet({
    site,
    canisterId,
    trackerUrl: `${window.location.origin}/tracker.js`,
    location: { protocol: window.location.protocol, host: window.location.host },
  });
  return (
    <div class="dashboard__state onboarding" data-waiting>
      <p>
        Site <strong>{site}</strong> has no data yet.
      </p>
      <CommandBlock name="snippet" text={snippet} />
      <p>Add this snippet to every page of the app.</p>
      <p role="status">Waiting for the first visit…</p>
    </div>
  );
}
