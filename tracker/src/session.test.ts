import { beforeEach, describe, expect, it, vi } from "vitest";

const HEX = /^[0-9a-f]{32}$/;

function fakeStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

describe("getSessionId", () => {
  let getSessionId: typeof import("./session").getSessionId;
  beforeEach(async () => {
    vi.resetModules();
    ({ getSessionId } = await import("./session"));
  });

  it("returns the stored id", () => {
    const s = fakeStorage({ icpboard_sid: "abc" });
    expect(getSessionId(() => s)).toBe("abc");
  });

  it("creates, stores and returns a 32-hex id when empty", () => {
    const s = fakeStorage();
    const id = getSessionId(() => s);
    expect(id).toMatch(HEX);
    expect(s.m.get("icpboard_sid")).toBe(id);
  });

  it("gives the same id on two calls with the same storage", () => {
    const s = fakeStorage();
    expect(getSessionId(() => s)).toBe(getSessionId(() => s));
  });

  it("survives a throwing getStorage", () => {
    const f = () => {
      throw new Error("no");
    };
    const id = getSessionId(f);
    expect(id).toMatch(HEX);
    expect(getSessionId(f)).toBe(id);
  });

  it("survives a throwing getItem", () => {
    const s = {
      getItem: () => {
        throw new Error("no");
      },
      setItem: () => {},
    };
    const id = getSessionId(() => s);
    expect(id).toMatch(HEX);
    expect(getSessionId(() => s)).toBe(id);
  });

  it("survives a throwing setItem", () => {
    const s = {
      getItem: () => null,
      setItem: () => {
        throw new Error("no");
      },
    };
    const id = getSessionId(() => s);
    expect(id).toMatch(HEX);
    expect(getSessionId(() => s)).toBe(id);
  });
});
