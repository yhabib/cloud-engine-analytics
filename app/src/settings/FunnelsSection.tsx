import type { Funnel } from "@cloud-engine-analytics/shared/api-types.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { errorText } from "../lib/errors.ts";
import { funnelsSiteOfHash } from "../lib/links.ts";
import type { FullClient } from "../lib/shared.ts";
import { checkFunnel } from "../lib/validate.ts";
import { AddForm } from "./AddForm.tsx";

type List = { loading: boolean; error: string; funnels: Funnel[] };
type Draft = { id: number; kind: "event" | "path"; value: string };

const MIN_STEPS = 2;
const MAX_STEPS = 8;

let nextId = 1;
const emptyStep = (): Draft => ({ id: nextId++, kind: "event", value: "" });
const emptySteps = (): Draft[] => [emptyStep(), emptyStep()];

export function FunnelsSection(props: { client: FullClient; sites: { id: string }[] }) {
  const { client, sites } = props;
  const [selected, setSelected] = useState<string | null>(() => {
    const target = funnelsSiteOfHash(location.hash);
    return target && sites.some((s) => s.id === target) ? target : null;
  });
  const [list, setList] = useState<List>({ loading: true, error: "", funnels: [] });
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [steps, setSteps] = useState<Draft[]>(emptySteps);
  const [formError, setFormError] = useState("");
  const sectionRef = useRef<HTMLElement>(null);
  const sitesRef = useRef(sites);
  sitesRef.current = sites;

  // The #funnels-<site-id> address selects that site and scrolls the section into view.
  useEffect(() => {
    const applyHash = () => {
      const target = funnelsSiteOfHash(location.hash);
      if (!target || !sitesRef.current.some((s) => s.id === target)) return;
      setSelected(target);
      sectionRef.current?.scrollIntoView({ block: "start" });
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, []);

  const site = sites.find((s) => s.id === selected)?.id ?? sites[0]?.id ?? null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only triggers the load
  useEffect(() => {
    if (site === null) return;
    let live = true;
    setList({ loading: true, error: "", funnels: [] });
    setFormError("");
    client.listFunnels(site).then(
      (funnels) => live && setList({ loading: false, error: "", funnels }),
      (e) => live && setList({ loading: false, error: errorText(e), funnels: [] }),
    );
    return () => {
      live = false;
    };
  }, [client, site, reload]);

  async function save(next: Funnel[], clearForm: boolean) {
    if (site === null) return;
    setBusy(true);
    setFormError("");
    try {
      await client.setFunnels(site, next);
    } catch (e) {
      setFormError(errorText(e));
      setBusy(false);
      return;
    }
    setBusy(false);
    if (clearForm) {
      setName("");
      setSteps(emptySteps());
      setAdding(false);
    }
    setReload((n) => n + 1);
  }

  function submit(event: Event) {
    event.preventDefault();
    if (busy || list.loading || list.error !== "") return;
    const checked = checkFunnel({ name, steps: steps.map(({ kind, value }) => ({ kind, value })) }, list.funnels);
    if ("error" in checked) {
      setFormError(checked.error);
      return;
    }
    void save([...list.funnels, checked.funnel], true);
  }

  function remove(funnelName: string) {
    if (busy || list.loading) return;
    void save(
      list.funnels.filter((f) => f.name !== funnelName),
      false,
    );
  }

  function patchStep(id: number, patch: Partial<Draft>) {
    setSteps((all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  function moveStep(index: number, by: -1 | 1) {
    setSteps((all) => {
      const to = index + by;
      if (to < 0 || to >= all.length) return all;
      const copy = all.slice();
      [copy[index], copy[to]] = [copy[to], copy[index]];
      return copy;
    });
  }

  const loading = busy || list.loading;
  const formDisabled = loading || list.error !== "";
  return (
    <section id="funnels-section" class="settings__section" ref={sectionRef}>
      <h2 class="settings__heading">Funnels</h2>
      <div class="card">
        <div class="card__body">
          <p>
            A funnel counts the visitors who go through 2 to 8 steps in order, on the same day. The site page shows it.
          </p>
          {site === null ? (
            <p>No sites yet.</p>
          ) : (
            <>
              <div class="field">
                <div class="field">
                  <label class="field__label" for="funnels-site">
                    Site
                  </label>
                  <select
                    class="select"
                    id="funnels-site"
                    value={site}
                    onChange={(e) => setSelected(e.currentTarget.value)}
                  >
                    {sites.map(({ id }) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  {list.loading ? (
                    <p role="status">Loading funnels...</p>
                  ) : list.error ? (
                    <>
                      <p class="settings__error" role="alert">
                        {list.error}
                      </p>
                      <button
                        type="button"
                        class="button button--secondary"
                        disabled={loading}
                        onClick={() => setReload((n) => n + 1)}
                      >
                        Retry
                      </button>
                    </>
                  ) : list.funnels.length === 0 ? (
                    <p>No funnels yet.</p>
                  ) : (
                    <div class="table-wrap">
                      <table class="table">
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Steps</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {list.funnels.map((f) => (
                            <tr key={f.name}>
                              <td>{f.name}</td>
                              <td>
                                <ol>
                                  {f.steps.map((s, i) => (
                                    // biome-ignore lint/suspicious/noArrayIndexKey: steps have no id and keep their order
                                    <li key={i}>
                                      {"event" in s ? "Custom event" : "Page path"}:{" "}
                                      <code>{"event" in s ? s.event : s.path}</code>
                                    </li>
                                  ))}
                                </ol>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  class="button button--danger button--sm"
                                  aria-label={`Remove funnel ${f.name}`}
                                  disabled={busy}
                                  onClick={() => remove(f.name)}
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
              <AddForm label="Add a funnel" open={adding} onOpen={() => setAdding(true)}>
                <form class="settings__form" noValidate onSubmit={submit}>
                  <h3 class="card__title">Add a funnel</h3>
                  <div class="field">
                    <label class="field__label" for="funnel-name">
                      Name
                    </label>
                    <input
                      class="input"
                      id="funnel-name"
                      type="text"
                      autocomplete="off"
                      value={name}
                      readOnly={busy}
                      onInput={(e) => setName(e.currentTarget.value)}
                    />
                  </div>
                  {steps.map((s, i) => {
                    const n = i + 1;
                    const valueLabel = s.kind === "event" ? `Step ${n} event name` : `Step ${n} path`;
                    return (
                      <div class="field" key={s.id}>
                        <label class="field__label" for={`funnel-step-${s.id}-kind`}>
                          {`Step ${n} kind`}
                        </label>
                        <select
                          class="select"
                          id={`funnel-step-${s.id}-kind`}
                          value={s.kind}
                          disabled={busy}
                          onChange={(e) =>
                            patchStep(s.id, { kind: e.currentTarget.value === "path" ? "path" : "event" })
                          }
                        >
                          <option value="event">Custom event</option>
                          <option value="path">Page path</option>
                        </select>
                        <label class="field__label" for={`funnel-step-${s.id}-value`}>
                          {valueLabel}
                        </label>
                        <input
                          class="input"
                          id={`funnel-step-${s.id}-value`}
                          type="text"
                          autocomplete="off"
                          spellcheck={false}
                          value={s.value}
                          readOnly={busy}
                          aria-describedby={s.kind === "path" ? `funnel-step-${s.id}-hint` : undefined}
                          onInput={(e) => patchStep(s.id, { value: e.currentTarget.value })}
                        />
                        {s.kind === "path" && (
                          <span class="field__hint" id={`funnel-step-${s.id}-hint`}>
                            A path ending in * matches every page that starts with the text before it (for example
                            /docs/*).
                          </span>
                        )}
                        <div class="settings__actions">
                          <button
                            type="button"
                            aria-label={`Move step ${n} up`}
                            title={`Move step ${n} up`}
                            class="button button--secondary button--sm"
                            disabled={busy || i === 0}
                            onClick={() => moveStep(i, -1)}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            aria-label={`Move step ${n} down`}
                            title={`Move step ${n} down`}
                            class="button button--secondary button--sm"
                            disabled={busy || i === steps.length - 1}
                            onClick={() => moveStep(i, 1)}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove step ${n}`}
                            title={`Remove step ${n}`}
                            class="button button--danger button--sm"
                            disabled={busy || steps.length <= MIN_STEPS}
                            onClick={() => setSteps((all) => all.filter((x) => x.id !== s.id))}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <div class="settings__actions">
                    <button
                      type="button"
                      class="button button--secondary"
                      disabled={busy || steps.length >= MAX_STEPS}
                      onClick={() => setSteps((all) => [...all, emptyStep()])}
                    >
                      Add step
                    </button>
                    <button type="submit" class="button button--primary" disabled={formDisabled}>
                      Add funnel
                    </button>
                    <button type="button" class="button button--ghost" onClick={() => setAdding(false)}>
                      Cancel
                    </button>
                  </div>
                </form>
              </AddForm>
              <p class="settings__error" role="alert">
                {formError}
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
