import type { Goal } from "@cloud-engine-analytics/shared/api-types.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { LoadError } from "../components/LoadError.tsx";
import { errorDetails, errorText } from "../lib/errors.ts";
import { goalsSiteOfHash } from "../lib/links.ts";
import type { FullClient } from "../lib/shared.ts";
import { checkGoal } from "../lib/validate.ts";
import { AddForm } from "./AddForm.tsx";

type List = { loading: boolean; error: string; goals: Goal[] };

export function GoalsSection(props: { client: FullClient; sites: { id: string }[] }) {
  const { client, sites } = props;
  const [selected, setSelected] = useState<string | null>(() => {
    const target = goalsSiteOfHash(location.hash);
    return target && sites.some((s) => s.id === target) ? target : null;
  });
  const [list, setList] = useState<List>({ loading: true, error: "", goals: [] });
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"event" | "path">("event");
  const [value, setValue] = useState("");
  const [currency, setCurrency] = useState("");
  const [formError, setFormError] = useState("");
  const sectionRef = useRef<HTMLElement>(null);
  const sitesRef = useRef(sites);
  sitesRef.current = sites;

  // The #goals-<site-id> address selects that site and scrolls the section into view.
  useEffect(() => {
    const applyHash = () => {
      const target = goalsSiteOfHash(location.hash);
      if (!target || !sitesRef.current.some((s) => s.id === target)) return;
      setSelected(target);
      sectionRef.current?.scrollIntoView({ block: "start" });
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, []);

  // The chosen site stays while it exists, else the first one.
  const site = sites.find((s) => s.id === selected)?.id ?? sites[0]?.id ?? null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only triggers the load
  useEffect(() => {
    if (site === null) return;
    let live = true;
    setList({ loading: true, error: "", goals: [] });
    setFormError("");
    client.listGoals(site).then(
      (goals) => live && setList({ loading: false, error: "", goals }),
      (e) => live && setList({ loading: false, error: errorDetails(e), goals: [] }),
    );
    return () => {
      live = false;
    };
  }, [client, site, reload]);

  async function save(next: Goal[], clearForm: boolean) {
    if (site === null) return;
    setBusy(true);
    setFormError("");
    try {
      await client.setGoals(site, next);
    } catch (e) {
      setFormError(errorText(e));
      setBusy(false);
      return;
    }
    setBusy(false);
    if (clearForm) {
      setName("");
      setKind("event");
      setValue("");
      setCurrency("");
      setAdding(false);
    }
    setReload((n) => n + 1);
  }

  function submit(event: Event) {
    event.preventDefault();
    if (busy || list.loading || list.error !== "") return;
    const checked = checkGoal({ name, kind, value, currency }, list.goals);
    if ("error" in checked) {
      setFormError(checked.error);
      return;
    }
    void save([...list.goals, checked.goal], true);
  }

  function remove(goalName: string) {
    if (busy || list.loading) return;
    void save(
      list.goals.filter((g) => g.name !== goalName),
      false,
    );
  }

  const loading = busy || list.loading;
  const formDisabled = loading || list.error !== "";
  return (
    <section id="goals-section" class="settings__section" ref={sectionRef}>
      <h2 class="settings__heading">Goals</h2>
      <div class="card">
        <div class="card__body">
          <p class="field__hint">
            A goal counts the visitors who send a custom event or open a page. The site page shows its conversions.
          </p>
          {site === null ? (
            <p>No sites yet.</p>
          ) : (
            <>
              <div class="settings__pick">
                <div class="field">
                  <label class="field__label" for="goals-site">
                    Site
                  </label>
                  <select
                    class="select"
                    id="goals-site"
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
                    <p role="status">Loading goals...</p>
                  ) : list.error ? (
                    <LoadError
                      text="The goals did not load."
                      error={list.error}
                      onRetry={() => setReload((n) => n + 1)}
                    />
                  ) : list.goals.length === 0 ? (
                    <p>No goals yet.</p>
                  ) : (
                    <div class="table-wrap">
                      <table class="table table--stack">
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Kind</th>
                            <th>Event or path</th>
                            <th>Currency</th>
                            <th>
                              <span class="visually-hidden">Actions</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.goals.map((g) => (
                            <tr key={g.name}>
                              <td>{g.name}</td>
                              <td data-label="Kind">{"event" in g.kind ? "Custom event" : "Page path"}</td>
                              <td data-label="Event or path">
                                <code>{"event" in g.kind ? g.kind.event : g.kind.path}</code>
                              </td>
                              <td data-label="Currency">{g.currency ?? ""}</td>
                              <td>
                                <button
                                  type="button"
                                  class="button button--danger button--sm"
                                  aria-label={`Remove goal ${g.name}`}
                                  disabled={busy}
                                  onClick={() => remove(g.name)}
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
              <AddForm label="Add a goal" open={adding} onOpen={() => setAdding(true)}>
                <form class="settings__form" noValidate onSubmit={submit}>
                  <h3 class="card__title">Add a goal</h3>
                  <div class="field">
                    <label class="field__label" for="goal-name">
                      Name
                    </label>
                    <input
                      class="input"
                      id="goal-name"
                      type="text"
                      autocomplete="off"
                      value={name}
                      readOnly={busy}
                      onInput={(e) => setName(e.currentTarget.value)}
                    />
                  </div>
                  <div class="field">
                    <label class="field__label" for="goal-kind">
                      Kind
                    </label>
                    <select
                      class="select"
                      id="goal-kind"
                      value={kind}
                      disabled={busy}
                      onChange={(e) => setKind(e.currentTarget.value === "path" ? "path" : "event")}
                    >
                      <option value="event">Custom event</option>
                      <option value="path">Page path</option>
                    </select>
                  </div>
                  <div class="field">
                    <label class="field__label" for="goal-value">
                      {kind === "event" ? "Event name" : "Path"}
                    </label>
                    <input
                      class="input"
                      id="goal-value"
                      type="text"
                      autocomplete="off"
                      spellcheck={false}
                      value={value}
                      readOnly={busy}
                      onInput={(e) => setValue(e.currentTarget.value)}
                    />
                    {kind === "path" && (
                      <span class="field__hint">
                        A path ending in * matches every page that starts with the text before it (for example /docs/*).
                      </span>
                    )}
                  </div>
                  {kind === "event" && (
                    <div class="field">
                      <label class="field__label" for="goal-currency">
                        Currency (optional)
                      </label>
                      <input
                        class="input"
                        id="goal-currency"
                        type="text"
                        autocomplete="off"
                        spellcheck={false}
                        maxLength={3}
                        value={currency}
                        readOnly={busy}
                        onInput={(e) => setCurrency(e.currentTarget.value)}
                      />
                      <span class="field__hint">
                        Three letters, for example USD. The Goals panel then shows the revenue of this goal.
                      </span>
                    </div>
                  )}
                  <div class="settings__actions">
                    <button type="submit" class="button button--primary" disabled={formDisabled}>
                      Add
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
