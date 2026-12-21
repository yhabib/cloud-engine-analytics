import { ownerCheck } from "../lib/owner-check.ts";
import { ownerCommand } from "../lib/onboarding.ts";
import { CommandBlock } from "./CopyButton.tsx";

const CLI_URL = "https://cli.internetcomputer.org/";

// An identity that is not an owner yet: the steps and the command that make it one.
// `checking`: the page asks the canister again.
export function OwnerSetup(props: {
  canisterId: string | null | undefined;
  principal: string | null;
  onRetry: () => void;
  checking?: boolean;
}) {
  const { canisterId, principal, onRetry, checking } = props;
  return (
    <div class="dashboard__state onboarding owner-setup">
      <p class="state-lead">This Internet Identity is not an owner yet.</p>
      <p>
        Your principal: <code data-principal>{principal}</code>
      </p>
      <p>
        A new install has no owner. The identity that installed the app is normally a controller of the canister, and a
        controller can add the first owner:
      </p>
      <ol class="owner-steps">
        <li>
          Install the{" "}
          <a href={CLI_URL} target="_blank" rel="noopener">
            icp CLI
          </a>
          .
        </li>
        <li>
          Link the identity that you use in the engine console, and make it the default. On Open Cloud the host is{" "}
          <code>opencloud.org</code>.
          <CommandBlock
            text={"icp identity link web <name> --app <engine-console-host>\nicp identity default <name>"}
          />
        </li>
        <li>
          Run this command.
          <CommandBlock name="command" text={ownerCommand(canisterId, principal)} />
        </li>
        <li>
          Click Check again.
          <div class="owner-check">
            <button
              type="button"
              class="button button--primary"
              aria-disabled={checking || undefined}
              onClick={() => {
                if (checking) return;
                ownerCheck.asked = true;
                onRetry();
              }}
            >
              {checking ? "Checking…" : "Check again"}
            </button>
            <span role="status" data-owner-status>
              {checking
                ? ""
                : ownerCheck.asked
                  ? "This identity is still not an owner. Run the command, then check again."
                  : ""}
            </span>
          </div>
        </li>
      </ol>
      <p class="owner-note">
        If the command answers "not an owner", use a controller of the Backend canister: the engine console lists them.
        If the CLI says that the delegation has expired, run <code>icp identity reauth &lt;name&gt;</code>.
      </p>
    </div>
  );
}
