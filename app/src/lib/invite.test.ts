import { describe, expect, it } from "vitest";
import { cleanCode, dropInvite, endText, inviteLink, isCode, roleText, secretOfHash, takeInvite } from "./invite.ts";

const SECRET = "00010aff102030405060708090a0b0c0";

function browser(hash: string, kept: string | null = null) {
  const store = new Map<string, string>(kept === null ? [] : [["invite", kept]]);
  const replaced: string[] = [];
  return {
    store,
    replaced,
    win: {
      location: { hash, pathname: "/", search: "?canister=aaaaa-aa" },
      history: { replaceState: (_d: unknown, _u: string, url: string) => void replaced.push(url) },
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    },
  };
}

describe("invite link", () => {
  it("puts the secret in the fragment, never in the query", () => {
    expect(inviteLink("https://app.example", SECRET)).toBe(`https://app.example/#invite=${SECRET}`);
    const withCanister = inviteLink("https://app.example", SECRET, "aaaaa-aa");
    expect(withCanister).toBe(`https://app.example/?canister=aaaaa-aa#invite=${SECRET}`);
    expect(new URL(withCanister).search).not.toContain(SECRET);
  });

  it("reads only a fragment with a correct secret", () => {
    expect(secretOfHash(`#invite=${SECRET}`)).toBe(SECRET);
    for (const bad of [
      "",
      "#invite=",
      "#invite=abc",
      `#invite=${SECRET}0`,
      `#invite=${SECRET.toUpperCase()}`,
      "#add-site",
    ])
      expect(secretOfHash(bad)).toBeNull();
  });

  it("takeInvite removes the secret from the address and keeps it for the tab", () => {
    const b = browser(`#invite=${SECRET}`);
    expect(takeInvite(b.win)).toBe(SECRET);
    expect(b.replaced).toStrictEqual(["/?canister=aaaaa-aa"]);
    expect(b.store.get("invite")).toBe(SECRET);
    // a reload: the fragment is gone, the secret is still there
    const again = browser("", SECRET);
    expect(takeInvite(again.win)).toBe(SECRET);
    expect(again.replaced).toStrictEqual([]);
    dropInvite(again.win);
    expect(takeInvite(again.win)).toBeNull();
  });

  it("takeInvite ignores a wrong fragment and a wrong kept value", () => {
    expect(takeInvite(browser("#invite=nope").win)).toBeNull();
    expect(takeInvite(browser("", "<script>").win)).toBeNull();
  });
});

describe("setup code input", () => {
  it("takes the code with hyphens, spaces, capital letters, or the whole log line", () => {
    const grouped = "0001-0aff-1020-3040-5060-7080-90a0-b0c0";
    expect(cleanCode(grouped)).toBe(SECRET);
    expect(cleanCode(` ${grouped.toUpperCase()} `)).toBe(SECRET);
    expect(
      cleanCode(`Setup code: ${grouped} (enter it in the dashboard to become the first owner; it works one time)`),
    ).toBe(SECRET);
    // A line as `icp canister logs` and the engine console show it.
    expect(
      cleanCode(
        `[0. 2026-12-21T16:29:45.817690761Z]: Setup code: ${grouped} (enter it in the dashboard to become the first owner; it works one time)`,
      ),
    ).toBe(SECRET);
    expect(isCode(cleanCode(grouped))).toBe(true);
    expect(isCode(cleanCode("0001-0aff"))).toBe(false);
    expect(isCode(cleanCode(""))).toBe(false);
  });
});

describe("invite texts", () => {
  it("names the role and the end", () => {
    expect(roleText("owner")).toBe("Owner");
    expect(roleText({ viewer: "shop" })).toBe("Viewer of shop");
    expect(endText(Date.UTC(2026, 11, 28, 14, 5))).toMatch(/28 Dec 2026/);
  });
});
