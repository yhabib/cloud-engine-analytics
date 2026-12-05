// Launch notes kept in the browser (localStorage). Pure module: the only side effects go
// through the storage object passed to createNoteStore.

export const NOTE_MAX_CHARS = 200;
export const NOTE_MAX_PER_SITE = 100;

const ERR_DATE = "The date is not valid.";
const ERR_LONG = `A note can have at most ${NOTE_MAX_CHARS} characters.`;
const ERR_FULL = `A site can have at most ${NOTE_MAX_PER_SITE} notes in this browser. Delete one first.`;
const ERR_STORAGE = "This browser does not allow notes to be saved.";

export function storageKey(site) {
  return `analytics.notes.${site}`;
}

const validDay = (day) => Number.isInteger(day) && day >= 0;
const sortByDay = (notes) => [...notes].sort((a, b) => a.day - b.day);

export function parseNotes(raw) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const byDay = new Map();
  for (const entry of value) {
    if (entry === null || typeof entry !== "object") continue;
    const { day, text } = entry;
    if (!validDay(day) || typeof text !== "string") continue;
    const trimmed = text.trim();
    if (trimmed === "" || Array.from(trimmed).length > NOTE_MAX_CHARS) continue;
    byDay.set(day, { day, text: trimmed });
  }
  return sortByDay(byDay.values()).slice(-NOTE_MAX_PER_SITE);
}

export function serializeNotes(notes) {
  return JSON.stringify(sortByDay(notes).map((n) => ({ day: n.day, text: n.text })));
}

export function applyNote(notes, day, text) {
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

export function createNoteStore(storage) {
  const read = (site) => {
    try {
      return parseNotes(storage.getItem(storageKey(site)));
    } catch {
      return [];
    }
  };
  return {
    async list(site) {
      if (!storage) return [];
      return read(site);
    },
    async save(site, day, text) {
      if (!storage) throw new Error(ERR_STORAGE);
      let current;
      try {
        current = parseNotes(storage.getItem(storageKey(site)));
      } catch {
        throw new Error(ERR_STORAGE);
      }
      const result = applyNote(current, day, text);
      if (result.error) throw new Error(result.error);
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
