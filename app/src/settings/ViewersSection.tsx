import { useState } from "preact/hooks";
import { errorText } from "../lib/errors.ts";
import type { FullClient } from "../lib/shared.ts";
import { AddForm } from "./AddForm.tsx";

// The form for a person who gave a principal: it makes the principal a viewer of one site.
export function AddViewer(props: {
  client: FullClient;
  sites: { id: string }[];
  onAdded: (site: string) => Promise<void>;
}) {
  const { client, sites, onAdded } = props;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("");
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  // The chosen site stays while it exists, else the first one.
  const site = sites.find((s) => s.id === selected)?.id ?? sites[0]?.id ?? null;

  async function add(event: Event) {
    event.preventDefault();
    if (busy || site === null) return;
    const text = input.trim();
    setError("");
    if (!text) {
      setError("Enter a principal.");
      return;
    }
    setBusy(true);
    try {
      await client.addViewer(site, text);
      setInput("");
      setOpen(false);
      await onAdded(site);
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  return (
    <AddForm
      label="Add a viewer"
      open={open && site !== null}
      disabled={site === null}
      onOpen={() => {
        setError("");
        setOpen(true);
      }}
    >
      <form class="settings__form" data-form="add-viewer" onSubmit={add}>
        <div class="field">
          <label class="field__label" for="viewer-site">
            Site of the new viewer
          </label>
          <select
            class="select"
            id="viewer-site"
            value={site ?? ""}
            onChange={(e) => setSelected(e.currentTarget.value)}
          >
            {sites.map(({ id }) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="viewer-input">
            Principal of the new viewer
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
          <p class="field__hint">A viewer can read the stats of this site, and cannot change settings.</p>
        </div>
        <p class="settings__error" role="alert">
          {error}
        </p>
        <div class="settings__actions">
          <button type="submit" class="button button--secondary" disabled={busy}>
            Add viewer
          </button>
          <button type="button" class="button button--ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      </form>
    </AddForm>
  );
}
