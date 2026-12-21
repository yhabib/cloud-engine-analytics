import { useState } from "preact/hooks";
import { type AuthState, signedInHint } from "../components/useAuth.ts";
import { errorText } from "../lib/errors.ts";
import { dropInvite, INVITE_DAYS } from "../lib/invite.ts";
import { type FullClient, type InviteRole, sitePath } from "../lib/shared.ts";

type Step =
  | { name: "ask" | "busy" | "dead" }
  | { name: "error"; error: string }
  // The owner who made the link opened it: the link is not used.
  | { name: "kept"; role: InviteRole };

// A person opened an invite link: sign in, accept, and go to the site or to the sites.
// `onDone`: the invite is closed, and the page shows the sites.
export function InviteAccept(props: {
  secret: string;
  auth: AuthState;
  client: FullClient | null;
  canister?: string;
  onDone: () => void;
}) {
  const { secret, auth, client, canister, onDone } = props;
  const [step, setStep] = useState<Step>({ name: "ask" });
  const [hint] = useState(signedInHint);

  function close() {
    dropInvite();
    onDone();
  }

  async function accept() {
    if (!client || step.name === "busy") return;
    setStep({ name: "busy" });
    let result: Awaited<ReturnType<FullClient["acceptInvite"]>>;
    try {
      result = await client.acceptInvite(secret);
    } catch (e) {
      const text = errorText(e);
      if (/invalid invite/i.test(text)) {
        dropInvite();
        setStep({ name: "dead" });
      } else setStep({ name: "error", error: text });
      return;
    }
    if (!result.used) {
      dropInvite();
      setStep({ name: "kept", role: result.role });
      return;
    }
    dropInvite();
    if (result.role === "owner") onDone();
    else window.location.assign(sitePath(result.role.viewer, { canister }));
  }

  if (step.name === "dead") {
    return (
      <div class="dashboard__state onboarding invite" data-invite="dead" role="alert">
        <p class="state-lead">This invite link does not work.</p>
        <p>
          A link works one time, and it ends after {INVITE_DAYS} days. An owner can also revoke it. Ask an owner for a
          new link.
        </p>
        <div class="owner-check">
          <button type="button" class="button" onClick={close}>
            Go to the sites
          </button>
        </div>
      </div>
    );
  }
  if (step.name === "kept") {
    return (
      <div class="dashboard__state onboarding invite" data-invite="kept" role="status">
        <p class="state-lead">You made this invite link.</p>
        <p>
          It gives the role {step.role === "owner" ? "of an owner" : `of a viewer of ${step.role.viewer}`}. The link is
          not used: it still works for one other person.
        </p>
        <div class="owner-check">
          <button type="button" class="button button--primary" onClick={close}>
            Go to the sites
          </button>
        </div>
      </div>
    );
  }
  const busy = step.name === "busy";
  // Before the sign-in state is known, the block has the shape of the last visit, so it does not move.
  const signedIn = auth.ready ? auth.signedIn : hint;
  return (
    <div class="dashboard__state onboarding invite" data-invite="ask">
      <p class="state-lead">You have an invite to this dashboard.</p>
      <p data-invite-text>
        {signedIn
          ? "Accept the invite to give access to the Internet Identity that is signed in now."
          : "Sign in with Internet Identity. Then accept the invite."}
      </p>
      <div class="owner-check">
        {!signedIn ? (
          <button
            type="button"
            class="button button--primary"
            aria-disabled={auth.busy || !auth.ready || undefined}
            onClick={() => void (auth.busy || !auth.ready || auth.signIn())}
          >
            Sign in
          </button>
        ) : (
          <button
            type="button"
            class="button button--primary"
            aria-disabled={busy || !auth.ready || !client || undefined}
            onClick={() => void accept()}
          >
            {busy ? "Accepting…" : "Accept the invite"}
          </button>
        )}
        <button type="button" class="button" onClick={close}>
          Not now
        </button>
      </div>
      <p class="owner-error" role="alert">
        {step.name === "error" ? `The invite was not accepted: ${step.error}` : auth.error}
      </p>
    </div>
  );
}
