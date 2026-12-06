import { useEffect, useState } from "preact/hooks";
import type { FullClient } from "../lib/shared.ts";
import { errorText } from "../lib/errors.ts";

type List = { loading: boolean; error: string; viewers: string[] };

export function ViewersSection(props: { client: FullClient; sites: { id: string }[] }) {
  const { client, sites } = props;
  const [selected, setSelected] = useState<string | null>(null);
  const [list, setList] = useState<List>({ loading: true, error: "", viewers: [] });
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const [formError, setFormError] = useState("");

  // The chosen site stays while it exists, else the first one.
  const site = sites.find((s) => s.id === selected)?.id ?? sites[0]?.id ?? null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only triggers the load
  useEffect(() => {
    if (site === null) return;
    let live = true;
    setList({ loading: true, error: "", viewers: [] });
    client.listViewers(site).then(
      (viewers) => live && setList({ loading: false, error: "", viewers }),
      (e) => live && setList({ loading: false, error: errorText(e), viewers: [] }),
    );
    return () => {
      live = false;
    };
  }, [client, site, reload]);

  async function change(action: "addViewer" | "removeViewer", principal: string) {
    if (site === null) return;
    setBusy(true);
    setFormError("");
    try {
      await client[action](site, principal);
    } catch (e) {
      setFormError(errorText(e));
      setBusy(false);
      return;
    }
    setBusy(false);
    if (action === "addViewer") setInput("");
    setReload((n) => n + 1);
  }

  function submit(event: Event) {
    event.preventDefault();
    if (busy || list.loading) return;
    const principal = input.trim();
    if (!principal) setFormError("Enter a principal.");
    else void change("addViewer", principal);
  }

  const disabled = busy || list.loading;
  return (
    <section id="viewers-section" class="settings__section">
      <h2 class="settings__heading">Viewers</h2>
      <div class="card">
        <div class="card__body">
          <p>
            Viewers can read a site's stats but cannot change settings. They open the site's dashboard at
            /site/?id=&lt;site-id&gt;.
          </p>
          {site === null ? (
            <p>No sites yet.</p>
          ) : (
            <>
              <div class="field">
                <div class="field">
                  <label class="field__label" for="viewer-site">
                    Site
                  </label>
                  <select
                    class="select"
                    id="viewer-site"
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
                    <p role="status">Loading viewers...</p>
                  ) : list.error ? (
                    <>
                      <p class="settings__error" role="alert">
                        {list.error}
                      </p>
                      <button
                        type="button"
                        class="button button--secondary"
                        disabled={disabled}
                        onClick={() => setReload((n) => n + 1)}
                      >
                        Retry
                      </button>
                    </>
                  ) : list.viewers.length === 0 ? (
                    <p>No viewers yet.</p>
                  ) : (
                    <div class="table-wrap">
                      <table class="table">
                        <tbody>
                          {list.viewers.map((principal) => (
                            <tr key={principal}>
                              <td>
                                <code>{principal}</code>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  class="button button--danger button--sm"
                                  aria-label={`Remove viewer ${principal}`}
                                  disabled={busy}
                                  onClick={() => void change("removeViewer", principal)}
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
              <form class="settings__form" onSubmit={submit}>
                <div class="field">
                  <label class="field__label" for="viewer-input">
                    Principal
                  </label>
                  <input
                    class="input"
                    id="viewer-input"
                    type="text"
                    autocomplete="off"
                    spellcheck={false}
                    value={input}
                    readOnly={busy}
                    onInput={(e) => setInput(e.currentTarget.value)}
                  />
                </div>
                <div class="settings__actions">
                  <button type="submit" class="button button--primary" disabled={disabled}>
                    Add
                  </button>
                </div>
              </form>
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
