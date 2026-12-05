import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  NOTE_MAX_CHARS,
  NOTE_MAX_PER_SITE,
  applyNote,
  createNoteStore,
  parseNotes,
  serializeNotes,
  storageKey,
} from "./notes.js";

const cases = JSON.parse(readFileSync(new URL("./fixtures/notes.json", import.meta.url), "utf8"));
const NO_SAVE = "This browser does not allow notes to be saved.";

test("fixture: serializeNotes writes the stored strings", () => {
  for (const c of cases.filter((c) => !c.parseOnly)) {
    assert.equal(serializeNotes(c.notes), c.stored);
  }
});

test("fixture: parseNotes reads every case", () => {
  for (const c of cases) assert.deepEqual(parseNotes(c.stored), c.notes, String(c.stored));
});

test("constants and key", () => {
  assert.equal(NOTE_MAX_CHARS, 200);
  assert.equal(NOTE_MAX_PER_SITE, 100);
  assert.equal(storageKey("my-site"), "analytics.notes.my-site");
});

test("parseNotes keeps the 100 highest days", () => {
  const raw = JSON.stringify(Array.from({ length: 105 }, (_, i) => ({ day: i, text: "n" })));
  const notes = parseNotes(raw);
  assert.equal(notes.length, 100);
  assert.equal(notes[0].day, 5);
  assert.equal(notes[99].day, 104);
});

test("applyNote adds, replaces and sorts", () => {
  let r = applyNote([{ day: 5, text: "b" }], 2, " a ");
  assert.deepEqual(r, {
    notes: [
      { day: 2, text: "a" },
      { day: 5, text: "b" },
    ],
  });
  r = applyNote(r.notes, 2, "new");
  assert.deepEqual(r.notes, [
    { day: 2, text: "new" },
    { day: 5, text: "b" },
  ]);
});

test("applyNote deletes on empty text", () => {
  const notes = [
    { day: 1, text: "a" },
    { day: 2, text: "b" },
  ];
  assert.deepEqual(applyNote(notes, 1, "").notes, [{ day: 2, text: "b" }]);
  assert.deepEqual(applyNote(notes, 2, "  \n ").notes, [{ day: 1, text: "a" }]);
  assert.deepEqual(applyNote(notes, 9, "").notes, notes);
});

test("applyNote length limit", () => {
  assert.ok(applyNote([], 1, "x".repeat(200)).notes);
  assert.ok(applyNote([], 1, "🚀".repeat(200)).notes);
  assert.deepEqual(applyNote([], 1, "x".repeat(201)), {
    error: "A note can have at most 200 characters.",
  });
});

test("applyNote 100 note limit", () => {
  const full = Array.from({ length: 100 }, (_, i) => ({ day: i, text: "n" }));
  assert.deepEqual(applyNote(full, 100, "x"), {
    error: "A site can have at most 100 notes in this browser. Delete one first.",
  });
  assert.equal(applyNote(full, 50, "changed").notes[50].text, "changed");
  assert.equal(applyNote(full, 50, "").notes.length, 99);
});

test("applyNote rejects invalid days", () => {
  for (const d of [-1, 1.5, NaN, "3", null, undefined]) {
    assert.deepEqual(applyNote([], d, "x"), { error: "The date is not valid." });
  }
});

const fake = () => {
  const data = new Map();
  const calls = [];
  return {
    data,
    calls,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => (calls.push(["set", k]), data.set(k, v)),
    removeItem: (k) => (calls.push(["remove", k]), data.delete(k)),
  };
};

test("store: list and save per site", async () => {
  const s = fake();
  const store = createNoteStore(s);
  assert.deepEqual(await store.list("a"), []);
  assert.deepEqual(await store.save("a", 3, "x"), [{ day: 3, text: "x" }]);
  await store.save("b", 1, "y");
  assert.equal(s.data.get("analytics.notes.a"), '[{"day":3,"text":"x"}]');
  assert.deepEqual(await store.list("a"), [{ day: 3, text: "x" }]);
  assert.deepEqual(await store.list("b"), [{ day: 1, text: "y" }]);
});

test("store: removeItem when the last note is deleted", async () => {
  const s = fake();
  const store = createNoteStore(s);
  await store.save("a", 3, "x");
  assert.deepEqual(await store.save("a", 3, ""), []);
  assert.equal(s.data.has("analytics.notes.a"), false);
  assert.deepEqual(s.calls.at(-1), ["remove", "analytics.notes.a"]);
});

test("store: rule errors reject with their text", async () => {
  const store = createNoteStore(fake());
  await assert.rejects(store.save("a", -1, "x"), { message: "The date is not valid." });
});

test("store: null and throwing storage", async () => {
  const nul = createNoteStore(null);
  assert.deepEqual(await nul.list("a"), []);
  await assert.rejects(nul.save("a", 1, "x"), { message: NO_SAVE });
  const boom = () => {
    throw new Error("quota");
  };
  const bad = createNoteStore({ getItem: boom, setItem: boom, removeItem: boom });
  assert.deepEqual(await bad.list("a"), []);
  await assert.rejects(bad.save("a", 1, "x"), { message: NO_SAVE });
  const noWrite = createNoteStore({ getItem: () => null, setItem: boom, removeItem: boom });
  await assert.rejects(noWrite.save("a", 1, "x"), { message: NO_SAVE });
  const noRemove = createNoteStore({
    getItem: () => '[{"day":1,"text":"x"}]',
    setItem: boom,
    removeItem: boom,
  });
  await assert.rejects(noRemove.save("a", 1, ""), { message: NO_SAVE });
});
