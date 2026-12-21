import { useCallback, useEffect, useState } from "preact/hooks";
import { CommandBlock } from "../components/CopyButton.tsx";
import { errorText } from "../lib/errors.ts";
import { endText, INVITE_DAYS, inviteLink, roleText } from "../lib/invite.ts";
import type { FullClient, Invite } from "../lib/shared.ts";
import { AddForm } from "./AddForm.tsx";

const OWNER = "owner";

// Invite links: an owner makes a link for one person. The link shows one time, because the canister keeps only a hash.
export function InvitesSection(props: {
  client: FullClient;
  sites: { id: string }[];
  canister: string | null;
  // A change of the owners can end invites: a new number loads the list again.
  version?: number;
}) {
  const { client, sites, canister, version } = props;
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
      setError(errorText(e));
    }
  }, [client]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: version only triggers the load
  useEffect(() => {
    void load();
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
    <section id="invites-section" class="settings__section">
      <h2 class="settings__heading">Invites</h2>
      <div class="card">
        <div class="card__body">
          <p>
            An invite link gives access to the first person who accepts it. It works one time, and it ends after{" "}
            {INVITE_DAYS} days. Nobody sends a principal.
          </p>
          {error ? (
            <>
              <p class="settings__error" role="alert">
                {error}
              </p>
              <button type="button" class="button button--secondary" onClick={() => void load()}>
                Retry
              </button>
            </>
          ) : invites === null ? (
            <p role="status">Loading invites...</p>
          ) : invites.length === 0 ? (
            <p data-invites-none>No open invites.</p>
          ) : (
            <div class="table-wrap">
              <table class="table" data-invites>
                <thead>
                  <tr>
                    <th>Role</th>
                    <th>Ends</th>
                    <th />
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
                          aria-label={`Revoke the invite: ${roleText(invite.role)}, ends ${endText(invite.expiresAt)}`}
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
          )}
          {link && (
            <div class="invite-new" data-invite-new>
              <p>
                <b>Copy this link now and send it to one person.</b> It does not show again. {link.text}
              </p>
              <CommandBlock name="snippet" text={link.url} />
              <p class="field__hint">
                Send it in a private message. A person who has the link can accept it. If the wrong person gets it,
                revoke it.
              </p>
              <div class="settings__actions">
                <button type="button" class="button button--secondary" onClick={() => setLink(null)}>
                  Done
                </button>
              </div>
            </div>
          )}
          <AddForm
            label="Invite a person"
            open={open}
            onOpen={() => {
              setLink(null);
              setFormError("");
              setOpen(true);
            }}
          >
            <form class="settings__form" data-form="invite" onSubmit={create}>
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
        </div>
      </div>
    </section>
  );
}
