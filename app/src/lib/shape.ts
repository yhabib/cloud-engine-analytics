// The shape of the last view of a page: sizes, counts and tab names, never a number of the report. It lives in
// sessionStorage (it ends with the tab), so a reload or a way back shows a frame of the right size at once.
// An entry belongs to one sign-in state: a change of that state removes it.
const PREFIX = "shape:";
type Entry = { w: number; p: string; d: unknown };

// The principal of the page. `undefined`: not known yet.
let who: string | null | undefined;

function open(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

function entry(store: Storage, key: string): Entry | null {
  try {
    const e = JSON.parse(store.getItem(key) ?? "null");
    return e && typeof e === "object" && typeof e.p === "string" ? e : null;
  } catch {
    return null;
  }
}

const pageKey = () => PREFIX + location.pathname + location.search;

// Call when the sign-in state is known, and at each change of it. Removes each shape of another state.
export function shapeOwner(principal: string | null): void {
  who = principal;
  const store = open();
  if (!store) return;
  try {
    for (let i = store.length - 1; i >= 0; i--) {
      const key = store.key(i);
      if (key?.startsWith(PREFIX) && entry(store, key)?.p !== (principal ?? "")) store.removeItem(key);
    }
  } catch {
    // No storage: the frames take their default shape.
  }
}

// The shape of this address at this window width, or null. Before the sign-in state is known, `signedInHint` decides.
// The caller must check the data: another version of the app can have written it.
export function readShape(signedInHint: boolean): unknown {
  const store = open();
  const e = store && entry(store, pageKey());
  if (!e || e.w !== innerWidth) return null;
  if (who === undefined ? (e.p !== "") !== signedInHint : e.p !== (who ?? "")) return null;
  return e.d ?? null;
}

// The sign-in state now, for a writer that waits: `writeShape` drops a shape that was measured under another state.
export const shapeState = () => who;

export function writeShape(d: unknown, state = who): void {
  if (who === undefined || state !== who) return;
  try {
    open()?.setItem(pageKey(), JSON.stringify({ w: innerWidth, p: who ?? "", d } satisfies Entry));
  } catch {
    // Full or closed storage: the next load shows the default frame.
  }
}
