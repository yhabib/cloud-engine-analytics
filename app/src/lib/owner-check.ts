import type { FullClient } from "./shared.ts";

// `asked`: the visitor asked for a new owner check on this page ("Check again"). The page then keeps the owner block
// on screen while it loads, and the block says if the identity still has no access.
// `hasOwner`: the last answer of the canister to "do you have an owner?", null before the first answer.
// `claimed`: this page made the identity the first owner, so the next step can say so.
export const ownerCheck: { asked: boolean; hasOwner: boolean | null; claimed: boolean } = {
  asked: false,
  hasOwner: null,
  claimed: false,
};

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

// The last value that this page wrote, so a page can call this at each draw.
let written: boolean | null | undefined;
export function setNoAccessHint(hasOwner: boolean | null): void {
  if (written === hasOwner) return;
  written = hasOwner;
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
// step. A failed call keeps the last answer (null before the first one: the block then asks again), so a network
// error does not take the block off the screen.
export async function loadHasOwner(client: Pick<FullClient, "hasOwner">): Promise<void> {
  try {
    setHasOwner(await client.hasOwner());
  } catch {
    // Not known: the last answer stays.
  }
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
