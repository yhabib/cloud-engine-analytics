import { useCallback, useEffect, useState } from "preact/hooks";
import { CommandBlock } from "../components/CopyButton.tsx";
import { LoadError } from "../components/LoadError.tsx";
import { errorDetails, errorText } from "../lib/errors.ts";
import { endText, INVITE_DAYS, inviteLink, roleText } from "../lib/invite.ts";
import type { FullClient, Invite } from "../lib/shared.ts";
import { AddForm } from "./AddForm.tsx";

const OWNER = "owner";

const revokeName = (invite: Invite) =>
  `Revoke the invite for ${invite.role === "owner" ? "an owner" : `a viewer of ${invite.role.viewer}`}, ends ${endText(invite.expiresAt)}`;

// Invite links: an owner makes a link for one person. The link shows one time, because the canister keeps only a hash.
export function Invites(props: {
  client: FullClient;
  sites: { id: string }[];
  canister: string | null;
  // A change of the owners can end invites: a new number loads the list again.
  version?: number;
  // The first load of the list ended.
  onSettled?: () => void;
}) {
  const { client, sites, canister, version, onSettled } = props;
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState(OWNER);
  const [site, setSite] = useState("");
  const [formError, setFormError] = useState("");
  const [link, setLink] = useState<{ id: number; url: string; text: string } | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      setInvites(await client.listInvites());
    } catch (e) {
      setError(errorDetails(e));
    }
  }, [client]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: version only triggers the load, and onSettled only reports it
  useEffect(() => {
    void load().then(onSettled);
  }, [load, version]);
  const viewerSite = sites.find((s) => s.id === site)?.id ?? sites[0]?.id ?? "";

  async function create(event: Event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError("");
    try {
      const wanted = role === OWNER ? ("owner" as const) : { viewer: viewerSite };
      const made = await client.createInvite(wanted);
      setLink({
        id: made.id,
        url: inviteLink(location.origin, made.secret, canister),
        text: `${roleText(wanted)}. It ends on ${endText(made.expiresAt)}.`,
      });
      setOpen(false);
      await load();
    } catch (e) {
      setFormError(
        /too many open invites/i.test(errorText(e)) ? "20 invites are open. Revoke one first." : errorText(e),
      );
    }
    setBusy(false);
  }

  async function revoke(id: number) {
    setBusy(true);
    setFormError("");
    try {
      await client.revokeInvite(id);
      // The link that is still on screen does not work now.
      setLink((l) => (l?.id === id ? null : l));
      await load();
    } catch (e) {
      setFormError(errorText(e));
    }
    setBusy(false);
  }

  return (
    <>
      <AddForm
        label="Invite a person"
        primary
        open={open}
        onOpen={() => {
          setLink(null);
          setFormError("");
          setOpen(true);
        }}
      >
        <form class="settings__form" data-form="invite" onSubmit={create}>
          <p class="field__hint">
            An invite link gives access to the first person who accepts it. It works one time, and it ends after{" "}
            {INVITE_DAYS} days.
          </p>
          <div class="field">
            <label class="field__label" for="invite-role">
              Role
            </label>
            <select class="select" id="invite-role" value={role} onChange={(e) => setRole(e.currentTarget.value)}>
              <option value={OWNER}>Owner: all sites and these settings</option>
              <option value="viewer" disabled={sites.length === 0}>
                Viewer: reads one site
              </option>
            </select>
          </div>
          {role !== OWNER && (
            <div class="field">
              <label class="field__label" for="invite-site">
                Site
              </label>
              <select
                class="select"
                id="invite-site"
                value={viewerSite}
                onChange={(e) => setSite(e.currentTarget.value)}
              >
                {sites.map(({ id }) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>
          )}
          {role === OWNER && (
            <p class="field__hint">An owner can do all that you can do. An owner can also remove you.</p>
          )}
          <div class="settings__actions">
            <button type="submit" class="button button--primary" disabled={busy}>
              Create link
            </button>
            <button type="button" class="button button--secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      </AddForm>
      <p class="settings__error" role="alert">
        {formError}
      </p>
      {link && (
        <div class="invite-new" data-invite-new>
          <p>
            <b>Copy this link now and send it to one person.</b> It does not show again. {link.text}
          </p>
          <CommandBlock name="snippet" text={link.url} />
          <p class="field__hint">
            Send it in a private message. A person who has the link can accept it. If the wrong person gets it, revoke
            it.
          </p>
          <div class="settings__actions">
            <button type="button" class="button button--secondary" onClick={() => setLink(null)}>
              Done
            </button>
          </div>
        </div>
      )}
      {error ? (
        <LoadError text="The open invites did not load." error={error} onRetry={() => void load()} />
      ) : (
        invites !== null &&
        invites.length > 0 && (
          <>
            <h3 class="access__head">Open invites</h3>
            <div class="table-wrap">
              <table class="table" data-invites>
                <thead>
                  <tr>
                    <th>Role</th>
                    <th>Ends</th>
                    <th>
                      <span class="visually-hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {invites.map((invite) => (
                    <tr key={invite.id}>
                      <td>{roleText(invite.role)}</td>
                      <td>{endText(invite.expiresAt)}</td>
                      <td>
                        <button
                          type="button"
                          class="button button--danger button--sm"
                          aria-label={revokeName(invite)}
                          disabled={busy}
                          onClick={() => void revoke(invite.id)}
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      )}
    </>
  );
}
