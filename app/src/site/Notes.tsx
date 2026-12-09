import type { TargetedSubmitEvent } from "preact";
import { useRef, useState } from "preact/hooks";
import { NOTE_MAX_CHARS } from "../lib/notes.ts";
import { siteToday } from "../lib/site-zone.ts";
import { dayOfIso, isoOfDay, NOTE_RANGE } from "../lib/shared.ts";
import type { SiteActions, SiteState } from "./types.ts";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function Notes({ state, actions }: { state: SiteState; actions: SiteActions }) {
  const [date, setDate] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const today = siteToday(state.siteZone);
  const defaultDay = state.range === NOTE_RANGE ? (state.day ?? today) : today;
  const shownDate = date ?? isoOfDay(defaultDay);
  const notes = [...state.notes].sort((a, b) => b.day - a.day);

  async function save(day: number, value: string, clear: boolean) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const result = await actions.saveNote(day, value);
      if (clear && !result.error) setText("");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const day = dayOfIso(shownDate);
    if (day === null || day < 0) {
      setError("The date is not valid.");
      return;
    }
    void save(day, text, true);
  }

  return (
    <section id="notes" class="dash-wrap">
      <section class="notes" data-notes>
        <h2 class="notes__title">Notes</h2>
        <form class="notes__form" data-form="note" noValidate onSubmit={submit}>
          <div class="field">
            <label class="field__label" for="note-date">
              Date
            </label>
            <input
              class="input"
              id="note-date"
              name="date"
              type="date"
              required
              value={shownDate}
              disabled={busy}
              onInput={(event) => setDate(event.currentTarget.value)}
            />
          </div>
          <div class="field notes__text-field">
            <label class="field__label" for="note-text">
              Note
            </label>
            <input
              ref={field}
              class="input"
              id="note-text"
              name="text"
              type="text"
              autoComplete="off"
              maxLength={NOTE_MAX_CHARS}
              placeholder="For example: v2 launch"
              aria-describedby="note-text-hint"
              value={text}
              disabled={busy}
              onInput={(event) => setText(event.currentTarget.value)}
            />
            <span class="field__hint" id="note-text-hint">
              Saving an empty text deletes the note of that day.
            </span>
          </div>
          <button type="submit" class="button button--primary" disabled={busy}>
            Save note
          </button>
        </form>
        <p class="notes__local">
          Notes are stored in this browser only. Other devices and other viewers do not see them.
        </p>
        {(error || state.noteError) && (
          <p class="notes__error" role="alert">
            {error || state.noteError}
          </p>
        )}
        {notes.length ? (
          <ul class="notes__list">
            {notes.map((note) => {
              const label = dateFormat.format(new Date(note.day * 86400000));
              return (
                <li class="notes__item" key={note.day}>
                  <span class="notes__date">{label}</span>
                  <span class="notes__text">{note.text}</span>
                  <span class="notes__actions">
                    <button
                      type="button"
                      class="button button--secondary"
                      aria-label={`Edit note of ${label}`}
                      disabled={busy}
                      onClick={() => {
                        setDate(isoOfDay(note.day));
                        setText(note.text);
                        field.current?.focus();
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      class="button button--secondary"
                      aria-label={`Delete note of ${label}`}
                      disabled={busy}
                      onClick={() => void save(note.day, "", false)}
                    >
                      Delete
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p class="notes__empty">No notes yet.</p>
        )}
      </section>
    </section>
  );
}
