import type { ComponentChildren } from "preact";
import { canisterParam } from "../lib/links.ts";
import { outsideLinkAttrs } from "../lib/outside-link.ts";
import { sitePath } from "../lib/shared.ts";
import type { AuthState } from "./useAuth.ts";

export const SignIn = ({ auth, class: cls }: { auth: AuthState; class: string }) => (
  <button type="button" class={cls} disabled={!auth.ready || auth.busy} onClick={() => void auth.signIn()}>
    Sign in
  </button>
);

// A message in the place of the content. `auth`: the next step is to sign in.
export function Notice(props: {
  lead?: string;
  text: ComponentChildren;
  action?: { label: string; href: string };
  auth?: AuthState;
}) {
  const { lead, text, action, auth } = props;
  return (
    <div class="dashboard__state" data-notice>
      {lead && <p class="state-lead">{lead}</p>}
      <p>{text}</p>
      {auth && <SignIn auth={auth} class="button button--primary" />}
      {action && (
        <a class="button button--primary" href={action.href} {...outsideLinkAttrs(action.href)}>
          {action.label}
        </a>
      )}
    </div>
  );
}

export const AllSites = (props: { lead?: string; text: string }) => (
  <Notice
    {...props}
    action={{
      label: "Show all sites",
      href: sitePath(null, { canister: canisterParam(location.search) ?? undefined }),
    }}
  />
);

export const NoPage = () => <AllSites lead="This page does not exist." text="Check the address." />;
