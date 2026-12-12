import type { TargetedKeyboardEvent, TargetedSubmitEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { newestNotes, NOTE_MAX_CHARS } from "../lib/notes.ts";
import { isoOfDay, noteHref } from "../lib/shared.ts";
import { siteToday } from "../lib/site-zone.ts";
import type { SiteActions, SiteState } from "./types.ts";

export type NoteRequest = { day: number; seq: number };

const DAY_MS = 86400000;
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function formatDay(day: number) {
  const date = new Date(day * DAY_MS);
  const short = shortDate.format(date);
  return { short, full: `${short}, ${date.getUTCFullYear()}` };
}

export function Notes({
  state,
  actions,
  request,
}: {
  state: SiteState;
  actions: SiteActions;
  request?: NoteRequest | null;
}) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<{ day: number; seq: number; returnTo: HTMLElement | null } | null>(null);
  const [dayText, setDayText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const dayField = useRef<HTMLInputElement>(null);
  const seqRef = useRef({ req: -1, local: 0 });
  const notesRef = useRef(state.notes);
  notesRef.current = state.notes;

  const notes = newestNotes(state.notes);
  const canister = state.canister ?? undefined;

  function openDay(day: number, returnTo: HTMLElement | null) {
    seqRef.current.local += 1;
    setError("");
    setDayText(notesRef.current.find((n) => n.day === day)?.text ?? "");
    setEditing({ day, seq: seqRef.current.local, returnTo });
  }

  useEffect(() => {
    if (!request || request.seq === seqRef.current.req) return;
    seqRef.current.req = request.seq;
    openDay(request.day, document.activeElement instanceof HTMLElement ? document.activeElement : null);
  }, [request]);

  useEffect(() => {
    const input = dayField.current;
    if (!editing || !input) return;
    const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    input.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
    input.focus({ preventScroll: true });
  }, [editing?.seq]);

  async function save(day: number, value: string): Promise<boolean> {
    if (busy) return false;
    setError("");
    setBusy(true);
    try {
      const result = await actions.saveNote(day, value);
      if (result.error) {
        setError(result.error);
        return false;
      }
      return true;
    } finally {
      setBusy(false);
    }
  }

  function closeDay() {
    const target = editing?.returnTo;
    setEditing(null);
    setError("");
    if (target?.isConnected) target.focus();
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
    if (event.key === "Escape") {
      event.preventDefault();
      closeDay();
    }
  }

  const alert = error || state.noteError;

  return (
    <section id="notes" class="notes" data-notes>
      <div class="ledger-head">
        <h2 class="ledger-title">Notes</h2>
        <span class="ledger-of">kept in this browser only</span>
      </div>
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
                    disabled={busy}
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
            <button type="button" class="notes-link" disabled={busy} onClick={closeDay}>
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
              disabled={busy}
              onInput={(event) => setDayText(event.currentTarget.value)}
            />
            <button type="submit" class="button button--secondary" disabled={busy}>
              Save
            </button>
          </div>
          <p class="notes-hint" id="note-day-hint">
            Leave it empty to delete the note.
          </p>
        </form>
      )}
      <form class="notes-add" data-form="note" onSubmit={submitToday}>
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
          disabled={busy}
          onInput={(event) => setText(event.currentTarget.value)}
        />
        <button type="submit" class="button button--secondary" disabled={busy}>
          Add
        </button>
      </form>
      {alert && (
        <p class="notes-error" role="alert">
          {alert}
        </p>
      )}
      <p class="notes-foot">Tip: click a day in the chart, then press N to write its note.</p>
    </section>
  );
}
