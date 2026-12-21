import type { FullClient } from "./shared.ts";

// `asked`: the visitor asked for a new owner check on this page ("Check again"). The page then keeps the owner block
// on screen while it loads, and the block says if the identity still has no access.
// `hasOwner`: the last answer of the canister to "do you have an owner?", null before the first answer.
export const ownerCheck: { asked: boolean; hasOwner: boolean | null } = { asked: false, hasOwner: null };

// The tab remembers that the last load ended in the owner block, and which one ("code": no owner yet, "invite": no
// access). So a reload shows the block at once, and the page does not move when the answer comes. It holds no identity.
const KEY = "no-access";

export function noAccessHint(): boolean | null {
  try {
    const kept = sessionStorage.getItem(KEY);
    return kept === "code" ? false : kept === "invite" ? true : null;
  } catch {
    return null;
  }
}

export function setNoAccessHint(hasOwner: boolean | null): void {
  try {
    if (hasOwner === null) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, hasOwner ? "invite" : "code");
  } catch {
    // No storage: a reload shows the frame of the list first.
  }
}

// The owner blocks on screen: each draws again when a new answer comes.
const watchers = new Set<() => void>();
export function watchOwnerCheck(fn: () => void): () => void {
  watchers.add(fn);
  return () => void watchers.delete(fn);
}

export function setHasOwner(hasOwner: boolean | null): void {
  ownerCheck.hasOwner = hasOwner;
  for (const fn of watchers) fn();
}

// Asks the canister if it has an owner. A page calls this before it shows the owner block, so the block comes in one
// step. A failed call leaves null: the block then asks again.
export async function loadHasOwner(client: Pick<FullClient, "hasOwner">): Promise<void> {
  let answer: boolean | null = null;
  try {
    answer = await client.hasOwner();
  } catch {
    // null: not known.
  }
  setHasOwner(answer);
}

// True if the caller is an owner now. After a call with an unknown result (a lost reply), this says if it worked.
export async function isOwnerNow(client: Pick<FullClient, "listSites">): Promise<boolean> {
  try {
    await client.listSites();
    return true;
  } catch {
    return false;
  }
}
