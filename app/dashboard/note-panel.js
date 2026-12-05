import { html, raw } from "@cloud-engine-analytics/shared/ui/html.js";
import { NOTE_MAX_CHARS } from "./notes.js";

export const NOTES_LOCAL_TEXT =
  "Notes are stored in this browser only. Other devices and other viewers do not see them.";

const DAY_MS = 86400000;
const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function dayToDate(day) {
  if (!Number.isInteger(day) || day < 0) return "";
  const d = new Date(day * DAY_MS);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

export function dateToDay(value) {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(ms)) return null;
  const d = new Date(ms);
  if (d.toISOString().slice(0, 10) !== value) return null;
  const day = ms / DAY_MS;
  return day >= 0 ? day : null;
}

// The day the panel form starts with: the day of the note view, else today (UTC).
export function defaultNoteDay({ range, day } = {}, today) {
  return range === "note" && Number.isInteger(day) && day >= 0 ? day : today;
}

function longDate(day) {
  return DATE_FORMAT.format(new Date(day * DAY_MS));
}

function renderItem({ day, text }) {
  const date = longDate(day);
  return html`<li class="notes__item"><span class="notes__date">${date}</span> <span class="notes__text">${text}</span> <span class="notes__actions"><button type="button" class="button button--secondary" data-note-edit="${String(day)}" aria-label="${`Edit note of ${date}`}">Edit</button> <button type="button" class="button button--secondary" data-note-delete="${String(day)}" aria-label="${`Delete note of ${date}`}">Delete</button></span></li>`;
}

export function renderNotePanel({ notes = [], day, text = "", error = "", busy = false } = {}) {
  const sorted = [...notes].sort((a, b) => b.day - a.day);
  const list = sorted.length
    ? html`<ul class="notes__list">${sorted.map(renderItem)}</ul>`
    : html`<p class="notes__empty">No notes yet.</p>`;
  const alert = error ? html`<p class="notes__error" role="alert">${error}</p>` : "";
  return html`<section class="notes" data-notes>
<h2 class="notes__title">Notes</h2>
<form class="notes__form" data-form="note" novalidate>
<div class="field">
<label class="field__label" for="note-date">Date</label>
<input class="input" id="note-date" name="date" type="date" required value="${dayToDate(day)}">
</div>
<div class="field notes__text-field">
<label class="field__label" for="note-text">Note</label>
<input class="input" id="note-text" name="text" type="text" autocomplete="off" maxlength="${NOTE_MAX_CHARS}" placeholder="For example: v2 launch" aria-describedby="note-text-hint" value="${text}">
<span class="field__hint" id="note-text-hint">Saving an empty text deletes the note of that day.</span>
</div>
<button type="submit" class="button button--primary"${busy ? raw(" disabled") : ""}>Save note</button>
</form>
<p class="notes__local">${NOTES_LOCAL_TEXT}</p>
${alert}
${list}
</section>`;
}
