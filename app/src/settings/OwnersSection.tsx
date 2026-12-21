import { useCallback, useEffect, useState } from "preact/hooks";
import { Dialog } from "../components/Dialog.tsx";
import type { FullClient } from "../lib/shared.ts";
import { errorText } from "../lib/errors.ts";

export function OwnersSection(props: {
  client: FullClient;
  principal: string | null;
  notify: (text: string) => void;
  restart: () => void;
  // The list of owners changed.
  onChange?: () => void;
}) {
  const { client, principal, notify, restart, onChange } = props;
  const [owners, setOwners] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const [formError, setFormError] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      setOwners(await client.getOwners());
    } catch (e) {
      setError(errorText(e));
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add(event: Event) {
    event.preventDefault();
    if (busy) return;
    const text = input.trim();
    setFormError("");
    if (!text) {
      setFormError("Enter a principal.");
      return;
    }
    setBusy(true);
    try {
      await client.addOwner(text);
    } catch (e) {
      setBusy(false);
      setFormError(errorText(e));
      return;
    }
    setBusy(false);
    setInput("");
    await load();
    notify("Owner added.");
  }

  async function remove(target: string) {
    setBusy(true);
    setFormError("");
    try {
      await client.removeOwner(target);
    } catch (e) {
      setBusy(false);
      setConfirming(null);
      setFormError(errorText(e));
      return;
    }
    setBusy(false);
    setConfirming(null);
    if (target === principal) {
      notify("You are no longer an owner.");
      restart();
      return;
    }
    await load();
    onChange?.();
    notify("Owner removed.");
  }

  const only = (owners?.length ?? 0) <= 1;
  const yourself = confirming !== null && confirming === principal;
  return (
    <section id="owners-section" class="settings__section">
      <div>
        <h2 class="settings__heading">Owners</h2>
        <div class="card">
          <div class="card__body">
            {error ? (
              <>
                <p class="settings__error">{error}</p>
                <button type="button" class="button button--secondary" onClick={() => void load()}>
                  Retry
                </button>
              </>
            ) : owners === null ? (
              // The signed-in owner is in the list: one row waits in its place.
              <div class="table-wrap" role="status" aria-label="Loading owners">
                <table class="table">
                  <tbody>
                    <tr>
                      <td>
                        <code>{principal}</code>
                        {principal ? " (you)" : ""}
                      </td>
                      <td>
                        <span class="button button--danger button--sm is-waiting">Remove</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div class="table-wrap">
                <table class="table">
                  <tbody>
                    {owners.map((p) => (
                      <tr key={p}>
                        <td>
                          <code>{p}</code>
                          {p === principal ? " (you)" : ""}
                        </td>
                        <td>
                          <button
                            type="button"
                            class="button button--danger button--sm"
                            aria-label={`Remove owner ${p}`}
                            disabled={only || busy}
                            onClick={() => setConfirming(p)}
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
            <form class="settings__form" onSubmit={add}>
              <div class="field">
                <label class="field__label" for="owner-input">
                  Principal
                </label>
                <input
                  class="input"
                  id="owner-input"
                  type="text"
                  autocomplete="off"
                  value={input}
                  onInput={(e) => setInput(e.currentTarget.value)}
                />
              </div>
              {formError && <p class="settings__error">{formError}</p>}
              <div class="settings__actions">
                <button type="submit" class="button button--primary" disabled={busy}>
                  Add
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
      <Dialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title={yourself ? "Remove yourself as an owner?" : "Remove this owner?"}
      >
        <div class="dialog__body">
          <p>
            {yourself
              ? "You lose access to these settings until another owner adds you again."
              : "This principal can no longer manage the sites."}{" "}
            The open invite links that this owner made stop.
          </p>
          <p>
            <code>{confirming}</code>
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
            {yourself ? "Remove yourself" : "Confirm remove"}
          </button>
        </div>
      </Dialog>
    </section>
  );
}
