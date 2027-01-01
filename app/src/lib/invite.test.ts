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

  const GROUPED = "7e0d-01f7-dfe6-cfac-b6f0-1093-dd50-e057";
  const CLEAN = GROUPED.replaceAll("-", "");
  const OLD = "ffff-0000-ffff-0000-ffff-0000-ffff-0000";
  const line = (code: string, time = "2026-12-30T11:16:03.503031353Z") =>
    `[0. ${time}]: Setup code: ${code} (enter it in the dashboard to become the first owner; it works one time)`;

  it.each([
    ["a log line that ends with a new line", `${line(GROUPED)}\n`],
    ["a log line that ends with a Windows new line", `${line(GROUPED)}\r\n`],
    ["a log line with new lines around it", `\n\n${line(GROUPED)}\n\n`],
    ["a log line with no time", `${line(GROUPED).replace(/^.*?: /, "")}\n`],
    [
      "other log lines before and after it",
      `[3. 2026-12-30T11:15:00Z]: Added\n${line(GROUPED)}\n[5. 2026-12-30]: bad face\n`,
    ],
    [
      "other log lines with Windows new lines",
      `[3. 2026-12-30T11:15:00Z]: Added\r\n${line(GROUPED)}\r\n[5. 2026]: fed\r\n`,
    ],
    ["the same code two times", `${line(GROUPED)}\n${line(GROUPED, "2026-12-30T12:00:00Z")}\n`],
    ["an old code before the newest one", `${line(OLD)}\n${line(GROUPED)}\n`],
    ["another long hex value after it", `${line(GROUPED)}\n[5. 2026-12-30]: hash ${OLD}\n`],
    ["a newest line that was cut", `${line(GROUPED)}\n[5. 2026-12-30T12:00:00Z]: Setup code: 7e0d-01f7`],
    ["a log line that the terminal broke in the code", line(GROUPED.replace("b6f0-", "b6f0-\n"))],
    ["a log line in capital letters", `${line(GROUPED).toUpperCase()}\n`],
    [
      "the end of a log line, with no “Setup code:”",
      `${GROUPED} (enter it in the dashboard to become the first owner)\n`,
    ],
    ["the bare code with a new line", `${GROUPED}\n`],
    ["the bare code with spaces", GROUPED.replaceAll("-", " ")],
    ["the bare code with line breaks in it", GROUPED.replace("dfe6-", "dfe6-\r\n").replace("1093-", "1093\n")],
    ["the bare code with no hyphens", CLEAN],
    ["the bare code in capital letters", GROUPED.toUpperCase()],
  ])("finds the code in %s", (_, pasted) => {
    expect(cleanCode(pasted)).toBe(CLEAN);
  });

  it.each([
    ["a code that is too short", line(GROUPED.slice(0, -1))],
    ["a code that is too long", line(`${GROUPED}0`)],
    [
      "a log with no code",
      "[0. 2026-12-30T11:16:03.503031353Z]: Added a face\n[1. 2026-12-30T11:16:04.503031353Z]: bad\n",
    ],
  ])("finds no code in %s", (_, pasted) => {
    expect(isCode(cleanCode(pasted))).toBe(false);
  });
});

describe("invite texts", () => {
  it("names the role and the end", () => {
    expect(roleText("owner")).toBe("Owner");
    expect(roleText({ viewer: "shop" })).toBe("Viewer of shop");
    expect(endText(Date.UTC(2026, 11, 28, 14, 5))).toMatch(/28 Dec 2026/);
  });
});
