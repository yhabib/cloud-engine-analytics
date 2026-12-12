// Launch notes kept in the browser (localStorage). Pure module: the only side effects go
// through the storage object passed to createNoteStore.

export const NOTE_MAX_CHARS = 200;
export const NOTE_MAX_PER_SITE = 100;

export type Note = { day: number; text: string };
export type NoteStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type NoteStore = {
  list(site: string): Promise<Note[]>;
  save(site: string, day: number, text: string): Promise<Note[]>;
};
export type ApplyNoteResult = { notes: Note[]; error?: undefined } | { error: string; notes?: undefined };

const ERR_DATE = "The date is not valid.";
const ERR_LONG = `A note can have at most ${NOTE_MAX_CHARS} characters.`;
const ERR_FULL = `A site can have at most ${NOTE_MAX_PER_SITE} notes in this browser. Delete one first.`;
const ERR_STORAGE = "This browser does not allow notes to be saved.";

export function storageKey(site: string): string {
  return `analytics.notes.${site}`;
}

const validDay = (day: unknown): day is number => typeof day === "number" && Number.isInteger(day) && day >= 0;
const sortByDay = (notes: Iterable<Note>): Note[] => [...notes].sort((a, b) => a.day - b.day);

export function newestNotes(notes: readonly Note[]): Note[] {
  return [...notes].sort((a, b) => b.day - a.day);
}

export function parseNotes(raw: string | null | undefined): Note[] {
  if (typeof raw !== "string") return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const byDay = new Map<number, Note>();
  for (const entry of value) {
    if (entry === null || typeof entry !== "object") continue;
    const { day, text } = entry as { day?: unknown; text?: unknown };
    if (!validDay(day) || typeof text !== "string") continue;
    const trimmed = text.trim();
    if (trimmed === "" || Array.from(trimmed).length > NOTE_MAX_CHARS) continue;
    byDay.set(day, { day, text: trimmed });
  }
  return sortByDay(byDay.values()).slice(-NOTE_MAX_PER_SITE);
}

export function serializeNotes(notes: readonly Note[]): string {
  return JSON.stringify(sortByDay(notes).map((n) => ({ day: n.day, text: n.text })));
}

export function applyNote(notes: readonly Note[], day: unknown, text: unknown): ApplyNoteResult {
  if (!validDay(day)) return { error: ERR_DATE };
  const trimmed = String(text ?? "").trim();
  const others = notes.filter((n) => n.day !== day);
  if (trimmed === "") return { notes: sortByDay(others) };
  if (Array.from(trimmed).length > NOTE_MAX_CHARS) return { error: ERR_LONG };
  if (others.length === notes.length && notes.length >= NOTE_MAX_PER_SITE) {
    return { error: ERR_FULL };
  }
  return { notes: sortByDay([...others, { day, text: trimmed }]) };
}

export function createNoteStore(storage: NoteStorage | null | undefined): NoteStore {
  const read = (site: string): Note[] => {
    if (!storage) return [];
    try {
      return parseNotes(storage.getItem(storageKey(site)));
    } catch {
      return [];
    }
  };
  return {
    async list(site: string): Promise<Note[]> {
      if (!storage) return [];
      return read(site);
    },
    async save(site: string, day: number, text: string): Promise<Note[]> {
      if (!storage) throw new Error(ERR_STORAGE);
      let current: Note[];
      try {
        current = parseNotes(storage.getItem(storageKey(site)));
      } catch {
        throw new Error(ERR_STORAGE);
      }
      const result = applyNote(current, day, text);
      if (result.error !== undefined) throw new Error(result.error);
      try {
        if (result.notes.length === 0) storage.removeItem(storageKey(site));
        else storage.setItem(storageKey(site), serializeNotes(result.notes));
      } catch {
        throw new Error(ERR_STORAGE);
      }
      return result.notes;
    },
  };
}
