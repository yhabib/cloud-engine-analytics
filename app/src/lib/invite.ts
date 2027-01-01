// The invite link of the dashboard: <origin>/[?canister=<id>]#invite=<secret>. The secret is in the fragment, so no
// server and no referrer gets it. Pure, except the two functions that read and write the browser.
import type { InviteRole } from "./shared.ts";

const SECRET = /^[0-9a-f]{32}$/;
const KEY = "invite";
export const INVITE_DAYS = 7;

export function inviteLink(origin: string, secret: string, canister?: string | null): string {
  return `${origin}/${canister ? `?canister=${encodeURIComponent(canister)}` : ""}#invite=${secret}`;
}

// The secret of a fragment "#invite=<secret>", or null.
export function secretOfHash(hash: string): string | null {
  const secret = hash.startsWith("#invite=") ? hash.slice(8) : "";
  return SECRET.test(secret) ? secret : null;
}

// The setup code as the canister takes it: 32 hex characters. A person can paste log lines around it, and their times
// and words also hold hex characters. So only a run of exactly 32 counts, with spaces, line breaks or hyphens in it.
// The newest line is the last one. A run after "Setup code" wins over each other run.
const RUN = "(?:^|[^0-9a-z])((?:[\\s\\p{Pd}]*[0-9a-f]){32})(?![0-9a-z])";
export function cleanCode(input: string): string {
  const last = (start: string) => [...input.matchAll(new RegExp(start + RUN, "giu"))].pop()?.[1];
  return (last("setup\\s+code") ?? last("") ?? "").replace(/[^0-9a-f]/gi, "").toLowerCase();
}
export const isCode = (code: string): boolean => SECRET.test(code);

export function roleText(role: InviteRole): string {
  return role === "owner" ? "Owner" : `Viewer of ${role.viewer}`;
}

// "28 Dec 2026, 14:05" in the zone of the browser.
export function endText(ms: number, locale?: string): string {
  return new Date(ms).toLocaleString(locale ?? "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type Browser = {
  location: { hash: string; pathname: string; search: string };
  history: { replaceState(data: unknown, unused: string, url: string): void };
  sessionStorage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
};

// Takes the secret out of the address bar at once, and keeps it for this tab until the invite is accepted or closed.
// So the secret is not in a copied address, a screenshot or the history, and a reload does not lose it.
export function takeInvite(win: Browser = window): string | null {
  try {
    const secret = secretOfHash(win.location.hash);
    if (secret) {
      win.sessionStorage.setItem(KEY, secret);
      win.history.replaceState(null, "", win.location.pathname + win.location.search);
      return secret;
    }
    const kept = win.sessionStorage.getItem(KEY);
    return kept && SECRET.test(kept) ? kept : null;
  } catch {
    return secretOfHash(win.location.hash);
  }
}

export function dropInvite(win: Pick<Browser, "sessionStorage"> = window): void {
  try {
    win.sessionStorage.removeItem(KEY);
  } catch {
    // No storage: nothing is kept.
  }
}
