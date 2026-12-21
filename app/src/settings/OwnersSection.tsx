import { useState } from "preact/hooks";
import { errorText } from "../lib/errors.ts";
import type { FullClient } from "../lib/shared.ts";
import { AddForm } from "./AddForm.tsx";

// The form for a person who gave a principal: it makes the principal an owner.
export function AddOwner(props: { client: FullClient; onAdded: () => Promise<void> }) {
  const { client, onAdded } = props;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  async function add(event: Event) {
    event.preventDefault();
    if (busy) return;
    const text = input.trim();
    setError("");
    if (!text) {
      setError("Enter a principal.");
      return;
    }
    setBusy(true);
    try {
      await client.addOwner(text);
      setInput("");
      setOpen(false);
      await onAdded();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  return (
    <AddForm
      label="Add an owner"
      open={open}
      onOpen={() => {
        setError("");
        setOpen(true);
      }}
    >
      <form class="settings__form" data-form="add-owner" onSubmit={add}>
        <div class="field">
          <label class="field__label" for="owner-input">
            Principal of the new owner
          </label>
          <input
            class="input"
            id="owner-input"
            type="text"
            autocomplete="off"
            spellcheck={false}
            value={input}
            readOnly={busy}
            onInput={(e) => setInput(e.currentTarget.value)}
          />
          <p class="field__hint">An owner can do all that you can do. An owner can also remove you.</p>
        </div>
        <p class="settings__error" role="alert">
          {error}
        </p>
        <div class="settings__actions">
          <button type="submit" class="button button--secondary" disabled={busy}>
            Add owner
          </button>
          <button type="button" class="button button--ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      </form>
    </AddForm>
  );
}
