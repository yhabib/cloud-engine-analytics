import { useEffect, useState } from "preact/hooks";
import { errorText } from "../lib/errors.ts";
import { cleanCode, isCode } from "../lib/invite.ts";
import { canisterParam } from "../lib/links.ts";
import {
  isOwnerNow,
  loadHasOwner,
  noAccessHint,
  ownerCheck,
  setHasOwner,
  setNoAccessHint,
  watchOwnerCheck,
} from "../lib/owner-check.ts";
import { ownerCommand } from "../lib/onboarding.ts";
import { type FullClient, sitePath } from "../lib/shared.ts";
import { CommandBlock } from "./CopyButton.tsx";

const CLI_URL = "https://cli.internetcomputer.org/";
const WRONG_CODE = "This code is not correct. Copy the newest line that starts with “Setup code:” and try again.";

function CheckAgain(props: { client: FullClient | null; onRetry: () => void; checking?: boolean; still: string }) {
  const { client, onRetry, checking, still } = props;
  return (
    <div class="owner-check">
      <button
        type="button"
        class="button"
        aria-disabled={checking || undefined}
        onClick={() => {
          if (checking) return;
          ownerCheck.asked = true;
          // Another person can be the owner now. Not each page asks this in its own load.
          if (client) void loadHasOwner(client);
          onRetry();
        }}
      >
        {checking ? "Checking…" : "Check again"}
      </button>
      <span role="status" data-owner-status>
        {checking ? "" : ownerCheck.asked ? still : ""}
      </span>
    </div>
  );
}

// The canister has no owner: the person who enters the setup code from the canister log becomes the owner.
function FirstOwner(props: {
  client: FullClient | null;
  canisterId: string | null | undefined;
  principal: string | null;
  onRetry: () => void;
  checking?: boolean;
}) {
  const { client, canisterId, principal, onRetry, checking } = props;
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [printed, setPrinted] = useState("");

  async function claim(event: Event) {
    event.preventDefault();
    if (busy || !client) return;
    const clean = cleanCode(code);
    if (!isCode(clean)) {
      setError(code.trim() ? WRONG_CODE : "Enter the setup code.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await client.claimOwner(clean);
    } catch (e) {
      // The canister gives one text for each failure. Another person can be the owner now, and then the parent shows
      // the other block. A call whose reply was lost can also have made this identity the owner.
      await loadHasOwner(client);
      if (!ownerCheck.hasOwner || !(await isOwnerNow(client))) {
        setBusy(false);
        setError(/invalid setup code/i.test(errorText(e)) ? WRONG_CODE : errorText(e));
        return;
      }
    }
    setNoAccessHint(null);
    // The owner block must not stay during the load of the sites.
    ownerCheck.asked = false;
    ownerCheck.claimed = true;
    setHasOwner(true);
    onRetry();
  }

  async function print() {
    if (!client) return;
    setPrinted("");
    try {
      await client.printSetupCode();
      setPrinted("Done. Load the Logs tab again and look at the last lines.");
    } catch (e) {
      await loadHasOwner(client);
      setPrinted(ownerCheck.hasOwner ? "This dashboard has an owner now." : errorText(e));
    }
  }

  return (
    <div class="dashboard__state onboarding owner-setup" data-owner-setup="code">
      <p class="state-lead">This dashboard has no owner yet.</p>
      <p>Enter the setup code to become the owner. The backend wrote the code to its log.</p>
      <ol class="owner-steps">
        <li>
          Open the engine console. Open the app <b>Analytics</b>, then the canister <b>Backend</b>, then its <b>Logs</b>{" "}
          tab. If you installed with the icp CLI, run <code>icp canister logs analytics -e ic</code> in the{" "}
          <code>analytics</code> folder.
        </li>
        <li>
          Copy the line that starts with <code>Setup code:</code>.
        </li>
        <li>
          <form class="owner-code" noValidate onSubmit={claim}>
            <label for="setup-code">Paste the code here.</label>
            <div class="owner-code__row">
              {/* Two lines on a phone, so that the whole code shows. */}
              <textarea
                class="input"
                id="setup-code"
                name="setup-code"
                rows={1}
                autocomplete="off"
                autocapitalize="off"
                spellcheck={false}
                placeholder="0000-0000-0000-0000-0000-0000-0000-0000"
                aria-describedby="setup-code-error"
                aria-invalid={error ? true : undefined}
                value={code}
                readOnly={busy}
                // A pasted line can end with a line break. The field would then show its empty last line.
                onInput={(e) => setCode(e.currentTarget.value.replace(/[\r\n]+/g, " "))}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }}
              />
              <button type="submit" class="button button--primary" aria-disabled={busy || undefined}>
                {busy ? "Checking…" : "Become the owner"}
              </button>
            </div>
            <p class="owner-error" id="setup-code-error" role="alert">
              {error}
            </p>
          </form>
        </li>
      </ol>
      <p class="owner-note">
        The code works one time. Each member of your engine can read this log, so each member can become the first
        owner. After that, the code does not work, and owners give access with invite links.
      </p>
      <details class="owner-more">
        <summary>The log has no setup code</summary>
        <p>The log keeps only its newest lines. The backend can write the same code again.</p>
        <div class="owner-check">
          <button type="button" class="button" onClick={() => void print()}>
            Write the code again
          </button>
          <span role="status">{printed}</span>
        </div>
      </details>
      <details class="owner-more">
        <summary>Use the icp CLI</summary>
        <p>
          A controller of the Backend canister can also add the first owner with the{" "}
          <a href={CLI_URL} target="_blank" rel="noopener">
            icp CLI
          </a>
          . Link the identity that you use in the engine console (
          <code>icp identity link web &lt;name&gt; --app &lt;engine-console-host&gt;</code>, then{" "}
          <code>icp identity default &lt;name&gt;</code>). Then run this command.
        </p>
        <p>
          Your principal: <code data-principal>{principal}</code>
        </p>
        <CommandBlock name="command" text={ownerCommand(canisterId, principal)} />
        <CheckAgain
          client={client}
          onRetry={onRetry}
          checking={checking}
          still="This identity is still not an owner. Run the command, then check again."
        />
      </details>
    </div>
  );
}

const LEADS = {
  dashboard: "This Internet Identity has no access.",
  settings: "Settings is for owners.",
  site: "This Internet Identity cannot read this site.",
};

// A signed-in identity that has no access. With no owner on the canister, it can become the first owner with the
// setup code. With an owner, it needs an invite link.
// `checking`: the page asks the canister again.
export function OwnerSetup(props: {
  client: FullClient | null;
  canisterId: string | null | undefined;
  principal: string | null;
  onRetry: () => void;
  checking?: boolean;
  // "settings": the identity can read sites, but Settings is for owners. "site": a site that the identity cannot read.
  place?: "settings" | "site";
}) {
  const { client, onRetry, checking, place = "dashboard" } = props;
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [, draw] = useState(0);
  useEffect(() => watchOwnerCheck(() => draw((n) => n + 1)), []);
  // The answer of the canister, or before it what this tab saw at the last load.
  const hasOwner = ownerCheck.hasOwner ?? noAccessHint();

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt asks again
  useEffect(() => {
    if (ownerCheck.hasOwner !== null || !client) return;
    let live = true;
    setFailed(false);
    loadHasOwner(client).then(() => {
      if (live) setFailed(ownerCheck.hasOwner === null);
    });
    return () => {
      live = false;
    };
  }, [client, attempt]);

  if (hasOwner === null) {
    return (
      <div class="dashboard__state onboarding owner-setup" data-owner-setup="wait">
        <p class="state-lead">{LEADS[place]}</p>
        {failed && (
          <>
            <p>The app could not ask the backend if it has an owner.</p>
            <button type="button" class="button" onClick={() => setAttempt((n) => n + 1)}>
              Retry
            </button>
          </>
        )}
      </div>
    );
  }
  if (!hasOwner) return <FirstOwner {...props} />;
  return (
    <div class="dashboard__state onboarding owner-setup" data-owner-setup="invite">
      <p class="state-lead">{LEADS[place]}</p>
      <p>
        Ask an owner of this dashboard for an invite link. Open the link in this browser, and accept the invite with
        this Internet Identity.
      </p>
      <p class="owner-note">An owner makes the link in Settings, under Access. A link works one time.</p>
      <CheckAgain client={client} onRetry={onRetry} checking={checking} still="This identity still has no access." />
      {place !== "dashboard" && (
        <p>
          <a class="owner-sites" href={sitePath(null, { canister: canisterParam(location.search) ?? undefined })}>
            Show the sites that you can read
          </a>
        </p>
      )}
    </div>
  );
}
