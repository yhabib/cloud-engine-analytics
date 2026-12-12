import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyNote,
  createNoteStore,
  newestNotes,
  NOTE_MAX_CHARS,
  NOTE_MAX_PER_SITE,
  type Note,
  type NoteStorage,
  parseNotes,
  serializeNotes,
  storageKey,
} from "./notes.ts";
import { noteDays, noteHref, parseDay, parseParams, parseRoute } from "./shared.ts";

type NotesFixtureCase = {
  notes: Note[];
  stored: string | null;
  parseOnly?: boolean;
};

type NoteLinksFixtureCase =
  | { parseOnly: true; path: string; range: string }
  | {
      parseOnly?: false;
      site: string;
      day: number;
      canister: string | null;
      path: string;
      from: number;
      to: number;
    };

const cases: NotesFixtureCase[] = JSON.parse(readFileSync(new URL("./fixtures/notes.json", import.meta.url), "utf8"));
const linkCases: NoteLinksFixtureCase[] = JSON.parse(
  readFileSync(new URL("./fixtures/note-links.json", import.meta.url), "utf8"),
);
const NO_SAVE = "This browser does not allow notes to be saved.";

const fakeStorage = () => {
  const data = new Map<string, string>();
  const calls: Array<[string, string]> = [];
  const storage: NoteStorage & { data: Map<string, string>; calls: Array<[string, string]> } = {
    data,
    calls,
    getItem: (k) => (data.has(k) ? (data.get(k) ?? null) : null),
    setItem: (k, v) => {
      calls.push(["set", k]);
      data.set(k, v);
    },
    removeItem: (k) => {
      calls.push(["remove", k]);
      data.delete(k);
    },
  };
  return storage;
};

describe("notes", () => {
  it("fixture: serializeNotes writes the stored strings", () => {
    for (const c of cases.filter((entry) => !entry.parseOnly)) {
      expect(serializeNotes(c.notes)).toBe(c.stored);
    }
  });

  it("fixture: parseNotes reads every case", () => {
    for (const c of cases) {
      expect(parseNotes(c.stored), String(c.stored)).toEqual(c.notes);
    }
  });

  it("constants and key", () => {
    expect(NOTE_MAX_CHARS).toBe(200);
    expect(NOTE_MAX_PER_SITE).toBe(100);
    expect(storageKey("my-site")).toBe("analytics.notes.my-site");
  });

  it("parseNotes keeps the 100 highest days", () => {
    const raw = JSON.stringify(Array.from({ length: 105 }, (_, i) => ({ day: i, text: "n" })));
    const notes = parseNotes(raw);
    expect(notes).toHaveLength(100);
    expect(notes[0]?.day).toBe(5);
    expect(notes[99]?.day).toBe(104);
  });

  it("applyNote adds, replaces and sorts", () => {
    const r1 = applyNote([{ day: 5, text: "b" }], 2, " a ");
    expect(r1).toEqual({
      notes: [
        { day: 2, text: "a" },
        { day: 5, text: "b" },
      ],
    });
    const r2 = applyNote(r1.notes ?? [], 2, "new");
    expect(r2.notes).toEqual([
      { day: 2, text: "new" },
      { day: 5, text: "b" },
    ]);
  });

  it("applyNote deletes on empty text", () => {
    const notes = [
      { day: 1, text: "a" },
      { day: 2, text: "b" },
    ];
    expect(applyNote(notes, 1, "").notes).toEqual([{ day: 2, text: "b" }]);
    expect(applyNote(notes, 2, "  \n ").notes).toEqual([{ day: 1, text: "a" }]);
    expect(applyNote(notes, 9, "").notes).toEqual(notes);
  });

  it("applyNote length limit", () => {
    expect(applyNote([], 1, "x".repeat(200)).notes).toBeDefined();
    expect(applyNote([], 1, "🚀".repeat(200)).notes).toBeDefined();
    expect(applyNote([], 1, "x".repeat(201))).toEqual({
      error: "A note can have at most 200 characters.",
    });
  });

  it("applyNote 100 note limit", () => {
    const full = Array.from({ length: 100 }, (_, i) => ({ day: i, text: "n" }));
    expect(applyNote(full, 100, "x")).toEqual({
      error: "A site can have at most 100 notes in this browser. Delete one first.",
    });
    expect(applyNote(full, 50, "changed").notes?.[50]?.text).toBe("changed");
    expect(applyNote(full, 50, "").notes).toHaveLength(99);
  });

  it("applyNote rejects invalid days", () => {
    for (const d of [-1, 1.5, Number.NaN, "3", null, undefined]) {
      expect(applyNote([], d, "x")).toEqual({ error: "The date is not valid." });
    }
  });

  it("newestNotes orders notes newest first without mutating the input", () => {
    const input: Note[] = [
      { day: 10, text: "a" },
      { day: 30, text: "c" },
      { day: 20, text: "b" },
    ];
    expect(newestNotes(input)).toEqual([
      { day: 30, text: "c" },
      { day: 20, text: "b" },
      { day: 10, text: "a" },
    ]);
    expect(input.map((n) => n.day)).toEqual([10, 30, 20]);
  });

  it("store: list and save per site", async () => {
    const s = fakeStorage();
    const store = createNoteStore(s);
    expect(await store.list("a")).toEqual([]);
    expect(await store.save("a", 3, "x")).toEqual([{ day: 3, text: "x" }]);
    await store.save("b", 1, "y");
    expect(s.data.get("analytics.notes.a")).toBe('[{"day":3,"text":"x"}]');
    expect(await store.list("a")).toEqual([{ day: 3, text: "x" }]);
    expect(await store.list("b")).toEqual([{ day: 1, text: "y" }]);
  });

  it("store: removeItem when the last note is deleted", async () => {
    const s = fakeStorage();
    const store = createNoteStore(s);
    await store.save("a", 3, "x");
    expect(await store.save("a", 3, "")).toEqual([]);
    expect(s.data.has("analytics.notes.a")).toBe(false);
    expect(s.calls.at(-1)).toEqual(["remove", "analytics.notes.a"]);
  });

  it("store: rule errors reject with their text", async () => {
    const store = createNoteStore(fakeStorage());
    await expect(store.save("a", -1, "x")).rejects.toThrow("The date is not valid.");
  });

  it("store: null and throwing storage", async () => {
    const nul = createNoteStore(null);
    expect(await nul.list("a")).toEqual([]);
    await expect(nul.save("a", 1, "x")).rejects.toThrow(NO_SAVE);

    const boom = () => {
      throw new Error("quota");
    };
    const bad = createNoteStore({ getItem: boom, setItem: boom, removeItem: boom });
    expect(await bad.list("a")).toEqual([]);
    await expect(bad.save("a", 1, "x")).rejects.toThrow(NO_SAVE);

    const noWrite = createNoteStore({ getItem: () => null, setItem: boom, removeItem: boom });
    await expect(noWrite.save("a", 1, "x")).rejects.toThrow(NO_SAVE);

    const noRemove = createNoteStore({
      getItem: () => '[{"day":1,"text":"x"}]',
      setItem: boom,
      removeItem: boom,
    });
    await expect(noRemove.save("a", 1, "")).rejects.toThrow(NO_SAVE);
  });
});

describe("note-links fixture contract", () => {
  for (const c of linkCases) {
    const url = new URL(c.path, "https://app.example");
    if (c.parseOnly) {
      it(`reads ${c.path} as ${c.range}`, () => {
        expect(parseParams(url.search).range).toBe(c.range);
        expect(parseDay(url.search)).toBeNull();
        expect(parseRoute(url.pathname, url.search).name).toBe("site");
      });
      continue;
    }
    it(`writes ${c.path}`, () => {
      expect(noteHref(c.site, c.day, c.canister ? { canister: c.canister } : {})).toBe(c.path);
    });
    it(`reads ${c.path}`, () => {
      expect(parseRoute(url.pathname, url.search)).toEqual({ name: "site", site: c.site });
      expect(parseParams(url.search).range).toBe("note");
      expect(parseDay(url.search)).toBe(c.day);
      expect(noteDays(c.day)).toEqual({ from: c.from, to: c.to });
    });
    it(`${c.path} is a local link of the app`, () => {
      expect(url.pathname).toMatch(/^\/site\/$/);
      expect(url.search.startsWith("?id=")).toBe(true);
    });
  }
});
