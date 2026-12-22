import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { CopyButton } from "../components/CopyButton.tsx";
import { Dialog } from "../components/Dialog.tsx";
import { errorText } from "../lib/errors.ts";
import type { FullClient } from "../lib/shared.ts";
import { Invites } from "./InvitesSection.tsx";
import { AddOwner } from "./OwnersSection.tsx";
import { AddViewer } from "./ViewersSection.tsx";

// list_viewers takes one site. Up to this number of sites, the panel asks for the viewers of each site at once.
export const ALL_VIEWERS_MAX = 10;
const LAST_OWNER = "You cannot remove the last owner. Invite another owner first.";

// site: null for an owner, else the site that the viewer can read.
type Person = { principal: string; site: string | null };
type Viewers = { list?: string[]; error?: string };

// The short form of the header.
const short = (p: string) => (p.length > 9 ? `${p.slice(0, 5)}…${p.slice(-3)}` : p);
const roleOf = (person: Person) => (person.site === null ? "Owner" : `Viewer of ${person.site}`);

// Who has access: the invite links, and one list of the owners and the viewers.
export function AccessSection(props: {
  client: FullClient;
  sites: { id: string }[];
  canister: string | null;
  principal: string | null;
  notify: (text: string) => void;
  restart: () => void;
  // The panel has its final height: the first load of each list ended.
  onReady: () => void;
}) {
  const { client, sites, canister, principal, notify, restart, onReady } = props;
  const [owners, setOwners] = useState<string[] | null>(null);
  const [ownersError, setOwnersError] = useState("");
  const [viewers, setViewers] = useState<Record<string, Viewers>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [invitesSettled, setInvitesSettled] = useState(false);
  const [ownersVersion, setOwnersVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState<Person | null>(null);
  const asked = useRef(new Set<string>());
  const people = useRef<HTMLDivElement>(null);

  const loadOwners = useCallback(async () => {
    setOwnersError("");
    try {
      setOwners(await client.getOwners());
    } catch (e) {
      setOwnersError(errorText(e));
    }
  }, [client]);

  const loadViewers = useCallback(
    async (site: string) => {
      asked.current.add(site);
      let next: Viewers;
      try {
        next = { list: await client.listViewers(site) };
      } catch (e) {
        next = { error: errorText(e) };
      }
      setViewers((all) => ({ ...all, [site]: next }));
    },
    [client],
  );

  useEffect(() => {
    void loadOwners();
  }, [loadOwners]);

  const ids = sites.map((s) => s.id);
  const all = ids.length <= ALL_VIEWERS_MAX;
  const shown = all ? ids : ids.filter((id) => picked.includes(id));
  const key = all ? ids.join("\n") : "";
  // remove_site deletes the viewers of the site. A site that comes back with the same ID loads its viewers again.
  const known = ids.join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: known holds the sites
  useEffect(() => {
    const live = new Set(known ? known.split("\n") : []);
    for (const id of asked.current) if (!live.has(id)) asked.current.delete(id);
    setViewers((old) => Object.fromEntries(Object.entries(old).filter(([id]) => live.has(id))));
    setPicked((old) => old.filter((id) => live.has(id)));
  }, [known]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: key holds the sites
  useEffect(() => {
    for (const id of key ? key.split("\n") : []) if (!asked.current.has(id)) void loadViewers(id);
  }, [key, loadViewers]);

  // The first load of each list ended. A later load (a new site, a picked site) does not hide the lists again.
  const [ready, setReady] = useState(false);
  const loaded = invitesSettled && (owners !== null || ownersError !== "") && shown.every((id) => viewers[id]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: onReady only reports
  useEffect(() => {
    if (!loaded || ready) return;
    setReady(true);
    onReady();
  }, [loaded]);

  function ask(person: Person) {
    setError("");
    if (person.site === null && (owners?.length ?? 0) <= 1) setError(LAST_OWNER);
    else setConfirming(person);
  }

  async function remove(person: Person) {
    const { principal: target, site } = person;
    setBusy(true);
    setError("");
    try {
      if (site === null) await client.removeOwner(target);
      else await client.removeViewer(site, target);
    } catch (e) {
      const text = errorText(e);
      setError(/last owner/i.test(text) ? LAST_OWNER : text);
      setBusy(false);
      setConfirming(null);
      // The list on the page can be old.
      if (site === null) void loadOwners();
      return;
    }
    setBusy(false);
    setConfirming(null);
    if (site === null && target === principal) {
      notify("You are no longer an owner.");
      restart();
      return;
    }
    if (site === null) {
      await loadOwners();
      // The open invites of the removed owner stopped.
      setOwnersVersion((n) => n + 1);
      notify("Owner removed.");
    } else {
      await loadViewers(site);
      notify("Viewer removed.");
    }
    // The button that had the focus is gone. The dialog is closed after the next frame.
    requestAnimationFrame(() => people.current?.focus());
  }

  const rows: Person[] = [
    ...(owners ?? []).map((p) => ({ principal: p, site: null })),
    ...shown.flatMap((site) => (viewers[site]?.list ?? []).map((p) => ({ principal: p, site }))),
  ];
  const failed = shown.filter((site) => viewers[site]?.error);
  const you = confirming?.site === null && confirming.principal === principal;

  return (
    <section id="access-section" class="settings__section">
      <h2 class="settings__heading">Access</h2>
      <div class="card">
        <div class="card__body" aria-busy={!ready}>
          <p>Owners can change everything. A viewer can read one site.</p>
          <Invites
            client={client}
            sites={sites}
            canister={canister}
            version={ownersVersion}
            onSettled={() => setInvitesSettled(true)}
          />
          {/* The lists arrive one by one. The part under the invites shows when each list is here, so nothing moves. */}
          {ready && (
            <>
              <h3 class="access__head" id="people-head">
                People
              </h3>
              {ownersError && (
                <div class="access__note">
                  <p class="settings__error" role="alert">
                    {ownersError}
                  </p>
                  <button type="button" class="button button--secondary button--sm" onClick={() => void loadOwners()}>
                    Retry
                  </button>
                </div>
              )}
              <div class="table-wrap" ref={people} tabIndex={-1}>
                <table class="table people" aria-labelledby="people-head">
                  <tbody>
                    {rows.map((person) => {
                      const { principal: p, site } = person;
                      const self = site === null && p === principal;
                      return (
                        <tr key={`${site ?? ""}\n${p}`} data-person={site === null ? "owner" : `viewer:${site}`}>
                          <td>
                            <code title={p}>{short(p)}</code>
                            {self && <span class="people__you"> (you)</span>}
                            <CopyButton text={p} class="button--ghost" label={`Copy the principal ${p}`} />
                          </td>
                          <td title={roleOf(person)}>{roleOf(person)}</td>
                          <td>
                            {self ? (
                              <button
                                type="button"
                                class="button button--ghost button--sm"
                                aria-label="Leave: remove yourself as an owner"
                                disabled={busy}
                                onClick={() => ask(person)}
                              >
                                Leave
                              </button>
                            ) : (
                              <button
                                type="button"
                                class="button button--danger button--sm"
                                aria-label={site === null ? `Remove owner ${p}` : `Remove viewer ${p} of ${site}`}
                                disabled={busy}
                                onClick={() => ask(person)}
                              >
                                Remove
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {failed.map((site) => (
                <div class="access__note" key={site}>
                  <p class="settings__error" role="alert">
                    The viewers of {site} did not load: {viewers[site]?.error}
                  </p>
                  <button
                    type="button"
                    class="button button--secondary button--sm"
                    aria-label={`Retry: load the viewers of ${site}`}
                    onClick={() => void loadViewers(site)}
                  >
                    Retry
                  </button>
                </div>
              ))}
              <p class="settings__error" role="alert" data-access-error>
                {error}
              </p>
              {!all && (
                <div class="field access__pick">
                  <label class="field__label" for="people-site">
                    Show the viewers of a site
                  </label>
                  <select
                    class="select"
                    id="people-site"
                    value=""
                    onChange={(e) => {
                      const site = e.currentTarget.value;
                      if (!site) return;
                      setPicked((list) => (list.includes(site) ? list : [...list, site]));
                      void loadViewers(site);
                    }}
                  >
                    <option value="">Pick a site</option>
                    {ids.map((id) => (
                      <option key={id} value={id}>
                        {id}
                        {picked.includes(id) ? " (shown)" : ""}
                      </option>
                    ))}
                  </select>
                  <p class="field__hint">
                    With more than {ALL_VIEWERS_MAX} sites, the list shows the viewers of the sites that you pick.
                  </p>
                </div>
              )}
              <details class="owner-more access__more">
                <summary>Add by principal</summary>
                <p class="field__hint">
                  For a person who sent you a principal. An invite link is the simple way: nobody sends a principal.
                </p>
                <AddOwner
                  client={client}
                  onAdded={async () => {
                    await loadOwners();
                    notify("Owner added.");
                  }}
                />
                <AddViewer
                  client={client}
                  sites={sites}
                  onAdded={async (site) => {
                    if (!all) setPicked((list) => (list.includes(site) ? list : [...list, site]));
                    await loadViewers(site);
                    notify("Viewer added.");
                  }}
                />
              </details>
            </>
          )}
        </div>
      </div>
      <Dialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title={
          you
            ? "Remove yourself as an owner?"
            : confirming?.site === null
              ? "Remove this owner?"
              : "Remove this viewer?"
        }
      >
        <div class="dialog__body">
          <p>
            {you
              ? "You lose access to these settings until another owner adds you again. The open invite links that this owner made stop."
              : confirming?.site === null
                ? "This principal can no longer manage the sites. The open invite links that this owner made stop."
                : `This principal can no longer read the site ${confirming?.site}, unless the site is public.`}
          </p>
          <p>
            <code>{confirming?.principal}</code>
          </p>
        </div>
        <div class="dialog__footer settings__actions">
          <button type="button" class="button button--secondary" onClick={() => setConfirming(null)}>
            Cancel
          </button>
          <button
            type="button"
            class="button button--danger"
            disabled={busy}
            onClick={() => confirming && void remove(confirming)}
          >
            {you ? "Remove yourself" : "Confirm remove"}
          </button>
        </div>
      </Dialog>
    </section>
  );
}
