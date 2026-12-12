import { installSnippet, ownerCommand } from "../lib/onboarding.ts";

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
      <pre class="snippet">
        <code data-snippet>{snippet}</code>
      </pre>
      <p>Add this snippet to every page of the app.</p>
      <p role="status">Waiting for the first visit…</p>
    </div>
  );
}

// An identity that is not an owner yet: the command that makes it one.
export function NotOwner(props: { canisterId: string; principal: string | null; onRetry: () => void }) {
  const { canisterId, principal, onRetry } = props;
  return (
    <div class="dashboard__state onboarding">
      <p>This Internet Identity is not an owner yet.</p>
      <p>
        Your principal: <code data-principal>{principal}</code>
      </p>
      <p>An owner or a controller of the canister can add it with this command:</p>
      <pre class="snippet">
        <code data-command>{ownerCommand(canisterId, principal)}</code>
      </pre>
      <button type="button" class="button" onClick={onRetry}>
        Check again
      </button>
    </div>
  );
}
