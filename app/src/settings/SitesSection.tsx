import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { CopyButton } from "../components/CopyButton.tsx";
import { Dialog } from "../components/Dialog.tsx";
import { InstallTag } from "../components/InstallTag.tsx";
import { pageCanisterId } from "../lib/canister-id.ts";
import { LoadError } from "../components/LoadError.tsx";
import { errorDetails, errorText } from "../lib/errors.ts";
import { opensAddSite, shareLink } from "../lib/links.ts";
import type { FullClient, SiteInfo } from "../lib/shared.ts";
import { needsRefresh, offsetAt, offsetLabel, zoneOffsets } from "../lib/zone-offsets.ts";
import { AddForm } from "./AddForm.tsx";
import { TimeZoneDialog } from "./TimeZoneDialog.tsx";
import { invalidField, keptError, parseOrigins, parsePathPatterns, validateCreate } from "../lib/validate.ts";

export type Site = SiteInfo & { pathPatterns?: string[] };
type Result = { error: string } | { id: string };
type Props = {
  client: FullClient;
  sites: Site[];
  canister: string | null;
  refreshSites: () => Promise<unknown>;
  notify: (text: string) => void;
};
type Dialogs = {
  kind: "tag" | "origins" | "patterns" | "delete-data" | "remove" | "time-zone";
  site: Site;
};
type SiteTimeZone = Awaited<ReturnType<FullClient["siteTimeZone"]>>;
type ZoneState = SiteTimeZone | { error: string };

function zoneText(z: SiteTimeZone): string {
  if (z.zone === "UTC") return "UTC";
  try {
    return `${z.zone} (${offsetLabel(offsetAt(z.zone, Date.now()))})`;
  } catch {
    return z.zone;
  }
}

// An actions menu on the Popover API: the browser handles open, close, Escape and a click outside.
function RowMenu(props: { label: string; items: { text: string; danger?: boolean; onSelect: () => void }[] }) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  // A fixed menu would drift from its button, so it closes on scroll and resize.
  useEffect(() => {
    if (!open) return;
    const close = () => list.current?.hidePopover();
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <div class="menu">
      <button
        type="button"
        ref={trigger}
        class="button button--ghost button--sm menu__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={props.label}
        popovertarget={id}
      >
        …
      </button>
      <div
        ref={list}
        id={id}
        popover="auto"
        class="menu__list"
        role="menu"
        style={{ position: "fixed", inset: "auto", margin: 0 }}
        onToggle={(event) => {
          const isOpen = (event as ToggleEvent).newState === "open";
          setOpen(isOpen);
          const box = list.current;
          const rect = trigger.current?.getBoundingClientRect();
          if (!isOpen || !box || !rect) return;
          box.style.top = `${rect.bottom + 4}px`;
          box.style.right = `${document.documentElement.clientWidth - rect.right}px`;
          box.querySelector<HTMLElement>("[role=menuitem]")?.focus();
        }}
        onKeyDown={(event) => {
          const items = [...(list.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
          const at = items.indexOf(document.activeElement as HTMLElement);
          const next: Record<string, number> = {
            ArrowDown: (at + 1) % items.length,
            ArrowUp: (at - 1 + items.length) % items.length,
            Home: 0,
            End: items.length - 1,
          };
          if (!(event.key in next)) return;
          event.preventDefault();
          items[next[event.key]]?.focus();
        }}
      >
        {props.items.map((item) => (
          <button
            key={item.text}
            type="button"
            role="menuitem"
            class={`menu__item${item.danger ? " menu__item--danger" : ""}`}
            onClick={() => {
              list.current?.hidePopover();
              item.onSelect();
            }}
          >
            {item.text}
          </button>
        ))}
      </div>
    </div>
  );
}

function ConfirmFooter(props: {
  onCancel: () => void;
  onConfirm: () => void;
  label: string;
  disabled: boolean;
  danger?: boolean;
}) {
  return (
    <div class="dialog__footer settings__actions">
      <button type="button" class="button button--secondary" onClick={props.onCancel}>
        Cancel
      </button>
      <button
        type="button"
        class={`button ${props.danger ? "button--danger" : "button--primary"}`}
        disabled={props.disabled}
        onClick={props.onConfirm}
      >
        {props.label}
      </button>
    </div>
  );
}

// Origins or path patterns, one per line.
function TextDialog(props: {
  label: string;
  hint: string;
  initial: string;
  run: (text: string) => Promise<Result>;
  onClose: () => void;
}) {
  const [text, setText] = useState(props.initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  async function save() {
    setError("");
    setBusy(true);
    const result = await props.run(text);
    setBusy(false);
    if ("error" in result) setError(result.error);
    else props.onClose();
  }
  return (
    <>
      <div class="dialog__body">
        <div class="field">
          <label class="field__label" for={inputId}>
            {props.label}
          </label>
          <textarea class="input" id={inputId} rows={4} value={text} onInput={(e) => setText(e.currentTarget.value)} />
          <span class="field__hint">{props.hint}</span>
        </div>
        <p class="settings__error" role="alert">
          {error}
        </p>
      </div>
      <ConfirmFooter onCancel={props.onClose} onConfirm={save} label="Save" disabled={busy} />
    </>
  );
}

// The delete button is enabled only for an exact, untrimmed match.
function TypedDialog(props: {
  id: string;
  text: ComponentChildren;
  label: string;
  run: () => Promise<Result>;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  async function confirm() {
    setError("");
    setBusy(true);
    const result = await props.run();
    if ("error" in result) {
      setError(result.error);
      setBusy(false);
    } else props.onClose();
  }
  return (
    <>
      <div class="dialog__body">
        <p>{props.text}</p>
        <div class="field">
          <label class="field__label" for={inputId}>
            Type <strong>{props.id}</strong> to confirm
          </label>
          <input
            class="input"
            id={inputId}
            type="text"
            autocomplete="off"
            spellcheck={false}
            value={typed}
            onInput={(e) => setTyped(e.currentTarget.value)}
          />
        </div>
        <p class="settings__error" role="alert">
          {error}
        </p>
      </div>
      <ConfirmFooter
        onCancel={props.onClose}
        onConfirm={confirm}
        label={props.label}
        disabled={busy || typed !== props.id}
        danger
      />
    </>
  );
}

export function SitesSection({ client, sites, canister, refreshSites, notify }: Props) {
  const [listError, setListError] = useState("");
  const [busy, setBusy] = useState<string[]>([]);
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);
  const [id, setId] = useState("");
  const [origins, setOrigins] = useState("");
  const [dialog, setDialog] = useState<Dialogs | null>(null);
  const [zones, setZones] = useState<Record<string, ZoneState>>({});
  const [adding, setAdding] = useState(() => opensAddSite(location.hash));

  // The #add-site address opens the add-site form, on load and when the hash changes later.
  useEffect(() => {
    const open = () => {
      if (!opensAddSite(location.hash)) return;
      setAdding(true);
      const card = document.getElementById("add-site");
      card?.scrollIntoView({ block: "start" });
      card?.querySelector("input")?.focus();
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);

  async function loadZone(site: string): Promise<void> {
    try {
      const z = await client.siteTimeZone(site);
      setZones((m) => ({ ...m, [site]: z }));
      return;
    } catch (e) {
      setZones((m) => ({ ...m, [site]: { error: errorDetails(e) } }));
    }
  }

  // Load the zone of each site, again when the list changes. A table with less than five years left is sent again,
  // once per site, silently; a failure is ignored.
  const refreshed = useRef(new Set<string>());
  const siteKey = sites.map((s) => s.id).join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list of IDs is the trigger
  useEffect(() => {
    let live = true;
    for (const { id: site } of sites) {
      client
        .siteTimeZone(site)
        .then(async (z) => {
          if (!live) return;
          setZones((m) => ({ ...m, [site]: z }));
          if (!needsRefresh(z.setAt, Date.now()) || refreshed.current.has(site)) return;
          refreshed.current.add(site);
          try {
            await client.setSiteTimeZone(site, z.zone, zoneOffsets(z.zone));
          } catch {
            // ignored on purpose
          }
        })
        .catch((e) => {
          if (live) setZones((m) => ({ ...m, [site]: { error: errorDetails(e) } }));
        });
    }
    return () => {
      live = false;
    };
  }, [client, siteKey]);

  // Runs a request that resolves to a result and never rejects.
  async function attempt(call: () => Promise<unknown>, done: string, refresh = true): Promise<string | null> {
    try {
      await call();
      if (refresh) await refreshSites();
      notify(done);
      return null;
    } catch (e) {
      return errorText(e);
    }
  }
  const toResult = (siteId: string, error: string | null): Result => (error === null ? { id: siteId } : { error });

  function edit(nextId: string, nextOrigins: string) {
    setId(nextId);
    setOrigins(nextOrigins);
    if (formError) setFormError(keptError(formError, validateCreate(nextId, nextOrigins, sites)));
  }

  const check = validateCreate(id, origins, sites);
  async function create(event: Event) {
    event.preventDefault();
    setFormError("");
    if ("error" in check) {
      setFormError(check.error);
      return;
    }
    setCreating(true);
    const error = await attempt(() => client.addSite(check.id, check.origins), `Site ${check.id} created.`);
    setCreating(false);
    if (error === null) {
      setId("");
      setOrigins("");
      setAdding(false);
    } else setFormError(error);
  }

  async function setPublic(site: string, isPublic: boolean) {
    setListError("");
    setBusy((b) => [...b, site]);
    const error = await attempt(
      () => client.setSitePublic(site, isPublic),
      `${site} is now ${isPublic ? "public" : "private"}.`,
    );
    setBusy((b) => b.filter((x) => x !== site));
    if (error !== null) setListError(error);
  }

  async function saveOrigins(site: string, text: string): Promise<Result> {
    const parsed = parseOrigins(text);
    if (parsed.invalid.length > 0) return { error: `Invalid origins: ${parsed.invalid.join(", ")}` };
    if (parsed.origins.length === 0) return { error: "A site needs at least one origin." };
    return toResult(site, await attempt(() => client.addSite(site, parsed.origins), `Origins of ${site} saved.`));
  }

  async function savePatterns(site: string, text: string): Promise<Result> {
    const parsed = parsePathPatterns(text);
    if (parsed.invalid.length > 0) return { error: `Invalid path patterns: ${parsed.invalid.join(", ")}` };
    if (parsed.patterns.length > 50) return { error: "At most 50 path patterns." };
    return toResult(
      site,
      await attempt(() => client.setPathPatterns(site, parsed.patterns), `Path patterns of ${site} saved.`),
    );
  }

  const close = () => setDialog(null);
  const d = dialog;
  const origin = location.origin;
  let title = "";
  let content: ComponentChildren = null;
  if (d?.kind === "tag") {
    title = `Script tag of ${d.site.id}`;
    content = (
      <>
        <div class="dialog__body">
          <InstallTag site={d.site.id} canisterId={pageCanisterId()} />
          <p class="install-tag__where">
            Put it in the <code>&lt;head&gt;</code> of each page of your site.
          </p>
        </div>
        <div class="dialog__footer">
          <button type="button" class="button button--secondary" onClick={close}>
            Close
          </button>
        </div>
      </>
    );
  } else if (d?.kind === "origins") {
    title = `Edit origins of ${d.site.id}`;
    content = (
      <TextDialog
        label="Origins"
        hint="One origin per line, like https://example.com"
        initial={d.site.origins.join("\n")}
        run={(text) => saveOrigins(d.site.id, text)}
        onClose={close}
      />
    );
  } else if (d?.kind === "patterns") {
    title = `Path patterns of ${d.site.id}`;
    content = (
      <TextDialog
        label="Path patterns"
        hint="One pattern per line, like /proposal/:id. A segment that starts with : matches any one segment, and matching paths are stored as the pattern. Applies to new page views only."
        initial={(d.site.pathPatterns ?? []).join("\n")}
        run={(text) => savePatterns(d.site.id, text)}
        onClose={close}
      />
    );
  } else if (d?.kind === "time-zone") {
    const stored = zones[d.site.id];
    title = `Time zone of ${d.site.id}`;
    content = (
      <TimeZoneDialog
        site={d.site.id}
        stored={stored && !("error" in stored) ? stored.zone : "UTC"}
        client={client}
        notify={notify}
        reload={() => loadZone(d.site.id)}
        onClose={close}
      />
    );
  } else if (d?.kind === "delete-data") {
    title = `Delete all data of ${d.site.id}?`;
    content = (
      <TypedDialog
        id={d.site.id}
        text="This deletes every stored day of the site's stats and cannot be undone. The site, its origins and its public setting stay."
        label="Delete all data"
        run={async () =>
          toResult(
            d.site.id,
            await attempt(() => client.deleteSiteData(d.site.id), `All data of ${d.site.id} deleted.`, false),
          )
        }
        onClose={close}
      />
    );
  } else if (d?.kind === "remove") {
    title = `Remove site ${d.site.id}?`;
    content = (
      <TypedDialog
        id={d.site.id}
        text="This also deletes all data of this site. This cannot be undone."
        label="Remove"
        run={async () =>
          toResult(d.site.id, await attempt(() => client.removeSite(d.site.id), `Site ${d.site.id} removed.`))
        }
        onClose={close}
      />
    );
  }

  return (
    <section id="sites-section" class="settings__section">
      <h2 class="settings__heading">Sites</h2>
      <div class="card">
        <div class="card__body">
          <p class="settings__error" role="alert">
            {listError}
          </p>
          {sites.length === 0 ? (
            <p class="field__hint">No sites yet.</p>
          ) : (
            <>
              <p class="field__hint" id="public-hint">
                Anyone with the link can read the stats, goals, funnels, event properties and revenue of a public site.
              </p>
              <div class="table-wrap">
                <table class="table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Origins</th>
                      <th>Path patterns</th>
                      <th>Time zone</th>
                      <th>Public</th>
                      <th>
                        <span class="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sites.map((s) => (
                      <tr key={s.id} data-site={s.id}>
                        <td>
                          <code>{s.id}</code>
                        </td>
                        <td data-label="Origins">
                          {s.origins.map((o, i) => (
                            <>
                              {i > 0 && <br />}
                              {o}
                            </>
                          ))}
                        </td>
                        <td class="sites__patterns" data-label="Path patterns">
                          {s.pathPatterns?.length ? (
                            s.pathPatterns.map((p, i) => (
                              <>
                                {i > 0 && <br />}
                                <code>{p}</code>
                              </>
                            ))
                          ) : (
                            <span class="sites__none">None</span>
                          )}
                        </td>
                        <td data-label="Time zone">
                          <div class="sites__zone">
                            {(() => {
                              const z = zones[s.id];
                              if (!z)
                                return (
                                  <>
                                    <span class="sites__none">…</span>
                                    {/* Keeps the room of the button while the zone loads. */}
                                    <span class="button button--ghost button--sm is-waiting" aria-hidden="true">
                                      Change
                                    </span>
                                  </>
                                );
                              if ("error" in z)
                                return (
                                  <LoadError
                                    text="The time zone did not load."
                                    error={z.error}
                                    retryLabel={`Retry: load the time zone of ${s.id}`}
                                    onRetry={() => void loadZone(s.id)}
                                  />
                                );
                              return (
                                <>
                                  <span>{zoneText(z)}</span>
                                  <button
                                    type="button"
                                    class="button button--ghost button--sm"
                                    aria-label={`Change time zone of ${s.id}`}
                                    onClick={() => setDialog({ kind: "time-zone", site: s })}
                                  >
                                    Change
                                  </button>
                                </>
                              );
                            })()}
                          </div>
                        </td>
                        <td data-label="Public">
                          <div class="sites__public">
                            <input
                              type="checkbox"
                              role="switch"
                              class="switch"
                              aria-label={`Public: ${s.id}`}
                              aria-describedby="public-hint"
                              checked={s.isPublic}
                              aria-checked={s.isPublic}
                              disabled={busy.includes(s.id)}
                              onChange={(e) => void setPublic(s.id, e.currentTarget.checked)}
                            />
                            {s.isPublic && (
                              <>
                                <code class="sites__link" id={`share-link-${s.id}`}>
                                  {shareLink(s.id, { origin, canister })}
                                </code>
                                <CopyButton
                                  class="button--ghost"
                                  text={shareLink(s.id, { origin, canister })}
                                  describedBy={`share-link-${s.id}`}
                                />
                              </>
                            )}
                          </div>
                        </td>
                        <td>
                          <div class="sites__actions">
                            <button
                              type="button"
                              class="button button--ghost button--sm"
                              onClick={() => setDialog({ kind: "origins", site: s })}
                            >
                              Edit origins
                            </button>
                            <button
                              type="button"
                              class="button button--ghost button--sm"
                              onClick={() => setDialog({ kind: "patterns", site: s })}
                            >
                              Edit path patterns
                            </button>
                            <RowMenu
                              label={`Actions for ${s.id}`}
                              items={[
                                {
                                  text: "Script tag",
                                  onSelect: () => setDialog({ kind: "tag", site: s }),
                                },
                                {
                                  text: "Delete all data",
                                  danger: true,
                                  onSelect: () => setDialog({ kind: "delete-data", site: s }),
                                },
                                {
                                  text: "Remove site",
                                  danger: true,
                                  onSelect: () => setDialog({ kind: "remove", site: s }),
                                },
                              ]}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <AddForm id="add-site" label="Add a site" open={adding} onOpen={() => setAdding(true)}>
            <form class="settings__form" noValidate onSubmit={create}>
              <h3 class="card__title">Add a site</h3>
              <div class="field">
                <label class="field__label" for="site-id-input">
                  Site ID
                </label>
                <input
                  class="input"
                  id="site-id-input"
                  name="id"
                  autocomplete="off"
                  required
                  aria-invalid={invalidField(formError, check, "id")}
                  value={id}
                  onInput={(e) => edit(e.currentTarget.value, origins)}
                />
              </div>
              <div class="field">
                <label class="field__label" for="site-origins-input">
                  Origins
                </label>
                <textarea
                  class="input"
                  id="site-origins-input"
                  name="origins"
                  rows={3}
                  aria-invalid={invalidField(formError, check, "origins")}
                  value={origins}
                  onInput={(e) => edit(id, e.currentTarget.value)}
                />
                <span class="field__hint">One origin per line, like https://example.com</span>
              </div>
              <p class="settings__error" role="alert">
                {formError}
              </p>
              <div class="settings__actions">
                <button type="submit" class="button button--primary" disabled={creating}>
                  Create site
                </button>
                <button type="button" class="button button--ghost" onClick={() => setAdding(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </AddForm>
        </div>
      </div>
      <Dialog open={dialog !== null} onClose={close} title={title}>
        {content}
      </Dialog>
    </section>
  );
}
