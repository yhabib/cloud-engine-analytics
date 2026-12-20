import { describe, expect, it } from "vitest";
import { METRICS, RANGES } from "./shared.ts";
import { KEYS, readSingleKeys, SITE_SHORTCUT_ROWS, shortcutOf, writeSingleKeys } from "./shortcuts.ts";

const ev = (key: string, extra: Record<string, unknown> = {}) => ({ key, target: { tagName: "BODY" }, ...extra });

describe("shortcutOf", () => {
  it("maps every key", () => {
    const want: Record<string, string> = {
      s: "site",
      r: "realtime",
      d: "today",
      e: "yesterday",
      w: "7d",
      t: "30d",
      m: "mtd",
      l: "12m",
      u: "custom",
      n: "note",
      x: "compare",
      f: "filter",
      ArrowLeft: "prev",
      ArrowRight: "next",
      Escape: "escape",
      "?": "help",
      "/": "search",
    };
    for (const [key, name] of Object.entries(want)) expect(shortcutOf(ev(key))).toBe(name);
    expect(Object.keys(KEYS)).toHaveLength(Object.keys(want).length + METRICS.length);
  });

  it("takes the letter of every range from RANGES, in both cases", () => {
    for (const r of RANGES) {
      expect(shortcutOf(ev(r.key.toLowerCase()))).toBe(r.id);
      expect(shortcutOf(ev(r.key.toUpperCase()))).toBe(r.id);
    }
  });

  it("maps n and N to note", () => {
    expect(shortcutOf(ev("n"))).toBe("note");
    expect(shortcutOf(ev("N"))).toBe("note");
  });

  it("ignores modifiers, text fields and handled events", () => {
    expect(shortcutOf(ev("r", { metaKey: true }))).toBeNull();
    expect(shortcutOf(ev("r", { ctrlKey: true }))).toBeNull();
    expect(shortcutOf(ev("r", { altKey: true }))).toBeNull();
    expect(shortcutOf(ev("r", { defaultPrevented: true }))).toBeNull();
    expect(shortcutOf({ key: "r", target: { tagName: "INPUT" } })).toBeNull();
    expect(shortcutOf({ key: "r", target: { tagName: "textarea" } })).toBeNull();
    expect(shortcutOf({ key: "r", target: { tagName: "DIV", isContentEditable: true } })).toBeNull();
    expect(shortcutOf({ key: "r", target: { tagName: "DIV", getAttribute: () => "" } })).toBeNull();
    expect(shortcutOf({ key: "r", target: { tagName: "DIV", getAttribute: () => "false" } })).toBe("realtime");
  });

  it("ignores unknown keys", () => {
    expect(shortcutOf(ev("x"))).toBe("compare");
    expect(shortcutOf(ev("constructor"))).toBeNull();
    expect(shortcutOf(ev(""))).toBeNull();
  });

  it("maps the keys 1 to 6 to the metrics in order", () => {
    for (const [i, m] of METRICS.entries()) expect(shortcutOf(ev(String(i + 1)))).toBe(`metric:${m.id}`);
    expect(METRICS).toHaveLength(6);
    expect(shortcutOf(ev("2"))).toBe("metric:views");
  });

  it("ignores the metric keys with modifiers, in text fields and with single keys off", () => {
    expect(shortcutOf(ev("1", { metaKey: true }))).toBeNull();
    expect(shortcutOf(ev("1", { ctrlKey: true }))).toBeNull();
    expect(shortcutOf(ev("1", { altKey: true }))).toBeNull();
    expect(shortcutOf(ev("1", { target: { tagName: "INPUT" } }))).toBeNull();
    expect(shortcutOf(ev("1"), { singleKeys: false })).toBeNull();
  });

  it("maps no key after 6", () => {
    expect(shortcutOf(ev("7"))).toBeNull();
    expect(shortcutOf(ev("0"))).toBeNull();
  });

  it("leaves only the keys of more than one character when single keys are off", () => {
    expect(shortcutOf(ev("r"), { singleKeys: false })).toBeNull();
    expect(shortcutOf(ev("?"), { singleKeys: false })).toBeNull();
    expect(shortcutOf(ev("ArrowLeft"), { singleKeys: false })).toBe("prev");
    expect(shortcutOf(ev("Escape"), { singleKeys: false })).toBe("escape");
  });
});

describe("the help rows", () => {
  it("list a key for every range", () => {
    const listed = SITE_SHORTCUT_ROWS.flatMap(([, keys]) => keys);
    for (const r of RANGES) expect(listed).toContain(r.key);
  });

  it("name each range with the label of the control bar", () => {
    const labels = SITE_SHORTCUT_ROWS.flatMap(([label]) => label.split(", ")).map((l) => l.toLowerCase());
    for (const r of RANGES) expect(labels).toContain(r.short.toLowerCase());
  });

  it("includes the note shortcut row", () => {
    expect(SITE_SHORTCUT_ROWS).toContainEqual(["Note for the selected day", ["N"]]);
  });

  it("includes the filter shortcut row", () => {
    expect(SITE_SHORTCUT_ROWS).toContainEqual(["Open the filter menu", ["F"]]);
  });

  it("list the metric keys 1 to 6", () => {
    expect(SITE_SHORTCUT_ROWS).toContainEqual(["Pick a metric", ["1", "6"]]);
  });
});

describe("the site page help rows", () => {
  it("list only keys that do something on the site page", () => {
    const names: Record<string, string> = { "←": "arrowleft", "→": "arrowright", Esc: "escape" };
    const listed = SITE_SHORTCUT_ROWS.flatMap(([, keys]) => keys);
    expect(listed).not.toContain("/");
    for (const key of listed) {
      const action = KEYS[(names[key] ?? key).toLowerCase()];
      expect(action, key).toBeDefined();
      expect(action, key).not.toBe("search");
    }
  });
});

describe("the stored choice", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
  };

  it("is on by default and after the choice is cleared", () => {
    const store = memory();
    expect(readSingleKeys(store)).toBe(true);
    writeSingleKeys(store, false);
    expect(readSingleKeys(store)).toBe(false);
    writeSingleKeys(store, true);
    expect(readSingleKeys(store)).toBe(true);
  });

  it("survives a missing or throwing storage", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(readSingleKeys(null)).toBe(true);
    expect(readSingleKeys(broken)).toBe(true);
    expect(() => writeSingleKeys(broken, false)).not.toThrow();
  });
});
