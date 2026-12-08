import { useId, useMemo, useState } from "preact/hooks";
import { errorText } from "../lib/errors.ts";
import type { FullClient } from "../lib/shared.ts";
import { browserZone, searchZones, zoneNames } from "../lib/zone-names.ts";
import { zoneOffsets } from "../lib/zone-offsets.ts";

type Props = {
  site: string;
  stored: string;
  client: FullClient;
  notify: (text: string) => void;
  reload: () => Promise<unknown>;
  onClose: () => void;
};

const MAX_SHOWN = 200;

export function TimeZoneDialog({ site, stored, client, notify, reload, onClose }: Props) {
  const names = useMemo(zoneNames, []);
  const browser = useMemo(browserZone, []);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(browser);
  const [active, setActive] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputId = useId();
  const listId = useId();

  const matches = useMemo(() => searchZones(names, query).slice(0, MAX_SHOWN), [names, query]);
  const at = Math.min(active, Math.max(matches.length - 1, 0));
  const optionId = (i: number) => `${listId}-${i}`;

  async function confirm() {
    setError("");
    setBusy(true);
    try {
      await client.setSiteTimeZone(site, selected, zoneOffsets(selected));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
      return;
    }
    notify(`Time zone of ${site} saved.`);
    onClose();
    await reload();
  }

  if (confirming) {
    return (
      <>
        <div class="dialog__body">
          <p>
            The days of this site are counted in the new time zone from the next midnight. The days before stay in UTC.
          </p>
          <p class="zones__selected">
            New time zone: <strong>{selected}</strong>
          </p>
          <p class="settings__error" role="alert">
            {error}
          </p>
        </div>
        <div class="dialog__footer settings__actions">
          <button type="button" class="button button--secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" class="button button--primary" disabled={busy} onClick={() => void confirm()}>
            Confirm
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <div class="dialog__body">
        <button
          type="button"
          class={`zones__browser${selected === browser ? " zones__browser--on" : ""}`}
          aria-pressed={selected === browser}
          onClick={() => setSelected(browser)}
        >
          Use this browser's zone: {browser}
        </button>
        <div class="field">
          <label class="field__label" for={inputId}>
            Search time zones
          </label>
          <input
            class="input"
            id={inputId}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={matches.length > 0 ? optionId(at) : undefined}
            autocomplete="off"
            spellcheck={false}
            value={query}
            onInput={(e) => {
              setQuery(e.currentTarget.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") setActive(Math.min(at + 1, matches.length - 1));
              else if (e.key === "ArrowUp") setActive(Math.max(at - 1, 0));
              else if (e.key === "Enter" && matches.length > 0) setSelected(matches[at] as string);
              else return;
              e.preventDefault();
            }}
          />
        </div>
        <div class="zones__list" id={listId} role="listbox" aria-label="Time zones">
          {matches.map((name, i) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard works through the search field
            <div
              key={name}
              id={optionId(i)}
              role="option"
              tabIndex={-1}
              aria-selected={name === selected}
              class={`zones__option${i === at ? " zones__option--active" : ""}`}
              onClick={() => {
                setSelected(name);
                setActive(i);
              }}
            >
              {name}
            </div>
          ))}
          {matches.length === 0 && <div class="zones__empty">No time zone matches.</div>}
        </div>
        <p class="zones__selected">
          Selected: <strong>{selected}</strong>
        </p>
      </div>
      <div class="dialog__footer settings__actions">
        <button type="button" class="button button--secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          class="button button--primary"
          disabled={selected === stored}
          onClick={() => setConfirming(true)}
        >
          Save
        </button>
      </div>
    </>
  );
}
