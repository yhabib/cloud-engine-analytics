import type { TargetedKeyboardEvent, TargetedSubmitEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { newestNotes, NOTE_MAX_CHARS } from "../lib/notes.ts";
import { isoOfDay, noteHref } from "../lib/shared.ts";
import { siteToday } from "../lib/site-zone.ts";
import type { SiteActions, SiteState } from "./types.ts";

export type NoteRequest = { day: number; seq: number };

const DAY_MS = 86400000;
const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function formatDay(day: number) {
  const date = new Date(day * DAY_MS);
  const short = shortDate.format(date);
  return { short, full: `${short}, ${date.getUTCFullYear()}` };
}

export function Notes({
  state,
  actions,
  request,
  shown = true,
}: {
  state: SiteState;
  actions: SiteActions;
  request?: NoteRequest | null;
  // False while the tab of the notes is hidden: a hidden field cannot take the focus.
  shown?: boolean;
}) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<{
    day: number;
    from: HTMLElement | null;
  } | null>(null);
  const [dayText, setDayText] = useState("");
  const [error, setError] = useState("");
  const dayField = useRef<HTMLInputElement>(null);

  const notes = newestNotes(state.notes);
  const canister = state.canister ?? undefined;

  function openDay(day: number, from: Element | null) {
    setError("");
    setDayText(state.notes.find((n) => n.day === day)?.text ?? "");
    setEditing({ day, from: from as HTMLElement | null });
  }

  useEffect(() => {
    if (request) openDay(request.day, document.activeElement);
  }, [request]);

  useEffect(() => {
    dayField.current?.scrollIntoView({ block: "nearest" });
    dayField.current?.focus({ preventScroll: true });
  }, [editing, shown]);

  async function save(day: number, value: string) {
    setError("");
    const { error: failed } = await actions.saveNote(day, value);
    setError(failed ?? "");
    return !failed;
  }

  function closeDay() {
    editing?.from?.focus();
    setEditing(null);
    setError("");
  }

  async function submitToday(event: TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (text.trim() && (await save(siteToday(state.siteZone), text))) setText("");
  }

  async function submitDay(event: TargetedSubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editing && (await save(editing.day, dayText))) closeDay();
  }

  function onDayKeyDown(event: TargetedKeyboardEvent<HTMLFormElement>) {
    if (event.key === "Escape") closeDay();
  }

  const alert = error || state.noteError;

  return (
    <div id="notes" class="notes">
      {notes.length ? (
        <ul class="notes-list">
          {notes.map((note) => {
            const { short, full } = formatDay(note.day);
            return (
              <li class="notes-row" key={note.day}>
                <time dateTime={isoOfDay(note.day)}>{short}</time>
                <span class="notes-text">
                  <i aria-hidden="true" />
                  <span>{note.text}</span>
                </span>
                <span class="notes-actions">
                  <a
                    class="notes-link"
                    href={noteHref(state.site, note.day, { canister })}
                    aria-label={`Show 7 days around ${full}`}
                  >
                    7 days around
                  </a>
                  <button
                    type="button"
                    class="notes-link"
                    aria-label={`Edit note of ${full}`}
                    onClick={(event) => openDay(note.day, event.currentTarget)}
                  >
                    Edit
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p class="notes-empty">No notes yet.</p>
      )}
      {editing && (
        <form class="notes-day" onSubmit={submitDay} onKeyDown={onDayKeyDown}>
          <div class="notes-day-head">
            <label class="notes-day-label" for="note-day-text">
              Note for {formatDay(editing.day).short}
            </label>
            <button type="button" class="notes-link" onClick={closeDay}>
              Cancel
            </button>
          </div>
          <div class="notes-add">
            <input
              ref={dayField}
              class="input"
              id="note-day-text"
              autoComplete="off"
              maxLength={NOTE_MAX_CHARS}
              aria-describedby="note-day-hint"
              value={dayText}
              onInput={(event) => setDayText(event.currentTarget.value)}
            />
            <button type="submit" class="button button--secondary">
              Save
            </button>
          </div>
          <p class="notes-hint" id="note-day-hint">
            Leave it empty to delete the note.
          </p>
        </form>
      )}
      <form class="notes-add" onSubmit={submitToday}>
        <label class="visually-hidden" for="note-today">
          New note for today
        </label>
        <input
          class="input"
          id="note-today"
          autoComplete="off"
          maxLength={NOTE_MAX_CHARS}
          placeholder="Add a note for today, for example: v2 launch"
          value={text}
          onInput={(event) => setText(event.currentTarget.value)}
        />
        <button type="submit" class="button button--secondary">
          Add
        </button>
      </form>
      {alert && (
        <p class="notes-error" role="alert">
          {alert}
        </p>
      )}
      <p class="notes-foot">
        The notes are kept in this browser only. Tip: click a day in the chart, then press N to write its note.
      </p>
    </div>
  );
}
