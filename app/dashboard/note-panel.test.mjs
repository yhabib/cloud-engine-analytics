import test from "node:test";
import assert from "node:assert/strict";
import { NOTES_LOCAL_TEXT, dayToDate, dateToDay, defaultNoteDay, renderNotePanel } from "./note-panel.js";
import { NOTE_MAX_CHARS } from "./notes.js";
import { isHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.mjs";

const XSS = "<img src=x onerror=alert(1)>";
const DAY = 20516; // 2026-03-04

test("notice text is visible in a paragraph next to the form", () => {
  assert.equal(
    NOTES_LOCAL_TEXT,
    "Notes are stored in this browser only. Other devices and other viewers do not see them.",
  );
  const html = String(renderNotePanel({}));
  assert.match(
    html,
    /<p class="notes__local">Notes are stored in this browser only\. Other devices and other viewers do not see them\.<\/p>/,
  );
});

test("form fields and data attributes", () => {
  const html = String(renderNotePanel({ day: DAY, text: "v2" }));
  assert.match(html, /<section class="notes" data-notes>/);
  assert.match(html, />Notes<\/h2>/);
  assert.match(html, /data-form="note"/);
  assert.match(html, /name="date" type="date" required value="2026-03-04"/);
  assert.match(html, /name="text"[^>]*maxlength="200"[^>]*placeholder="For example: v2 launch"[^>]*value="v2"/);
  assert.match(html, /<label [^>]*for="note-date">/);
  assert.match(html, /<label [^>]*for="note-text">/);
  assert.match(html, />Save note<\/button>/);
  assert.match(html, /deletes the note of that day/);
  assert.equal(NOTE_MAX_CHARS, 200);
});

test("escapes note texts and attribute values", () => {
  const html = String(renderNotePanel({ notes: [{ day: DAY, text: XSS }], text: `"><b x="`, error: XSS }));
  assert.ok(!html.includes(XSS));
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.match(html, /value="&quot;&gt;&lt;b x=&quot;"/);
  assert.ok(!html.includes("<b x"));
});

test("lists newest day first with dates and accessible buttons", () => {
  const html = String(
    renderNotePanel({
      notes: [
        { day: 20000, text: "old" },
        { day: DAY, text: "new" },
      ],
    }),
  );
  assert.ok(html.indexOf(">new<") < html.indexOf(">old<"));
  assert.match(html, /Mar 4, 2026/);
  assert.match(html, /data-note-edit="20516" aria-label="Edit note of Mar 4, 2026">Edit</);
  assert.match(html, /data-note-delete="20516" aria-label="Delete note of Mar 4, 2026">Delete</);
  assert.ok(!html.includes("No notes yet."));
});

test("renderNotePanel returns Html", () => {
  assert.ok(isHtml(renderNotePanel({})));
});

test("empty list text", () => {
  assert.match(String(renderNotePanel({})), /No notes yet\./);
});

test("error has role alert only when not empty", () => {
  assert.match(String(renderNotePanel({ error: "Bad." })), /role="alert">Bad\.</);
  assert.ok(!String(renderNotePanel({})).includes("role="));
});

test("busy disables the button", () => {
  assert.match(String(renderNotePanel({ busy: true })), /<button type="submit"[^>]* disabled>Save note/);
  assert.ok(!/ disabled>/.test(String(renderNotePanel({}))));
});

test("dayToDate and dateToDay round trip", () => {
  assert.equal(dayToDate(0), "1970-01-01");
  assert.equal(dayToDate(DAY), "2026-03-04");
  for (const d of [0, 1, 365, 19782, DAY]) assert.equal(dateToDay(dayToDate(d)), d);
});

test("dateToDay rejects invalid values", () => {
  const bad = ["", "2026-02-30", "abc", "2026-3-4", "2026-13-01", "1969-12-31", null, undefined, 5];
  for (const v of bad) assert.equal(dateToDay(v), null, String(v));
});

test("notes.css uses only tokens", () => {
  const css = readStyle("notes");
  assert.ok(!hasRawColor(css));
  for (const v of usedVars(css)) assert.ok(tokenNames().has(v), v);
});

test("defaultNoteDay is the note day on the note view and today otherwise", () => {
  assert.equal(defaultNoteDay({ range: "note", day: 5 }, 9), 5);
  assert.equal(defaultNoteDay({ range: "30d", day: null }, 9), 9);
  assert.equal(defaultNoteDay({ range: "note", day: null }, 9), 9);
  assert.equal(defaultNoteDay({}, 9), 9);
});
