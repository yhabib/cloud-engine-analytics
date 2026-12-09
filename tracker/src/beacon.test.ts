import { afterEach, describe, expect, it, vi } from "vitest";
import { encode, send, type Beacon } from "./beacon";

const beacon: Beacon = { n: "", p: "/a b", r: "", u: "x", m: "", c: "", f: "", l: "en", z: "Europe/Zurich" };

afterEach(() => vi.unstubAllGlobals());

describe("encode", () => {
  it("omits v when missing or empty", () => {
    expect(encode(beacon)).toBe("n=&p=%2Fa+b&r=&u=x&m=&c=&f=&l=en&z=Europe%2FZurich");
    expect(encode({ ...beacon, v: "" })).toBe("n=&p=%2Fa+b&r=&u=x&m=&c=&f=&l=en&z=Europe%2FZurich");
  });

  it("appends v as the last key when non-empty", () => {
    expect(encode({ ...beacon, n: "wallet_connect", v: "plug" })).toBe(
      "n=wallet_connect&p=%2Fa+b&r=&u=x&m=&c=&f=&l=en&z=Europe%2FZurich&v=plug",
    );
    expect(encode({ ...beacon, n: "filter", v: "a b&c" })).toBe(
      "n=filter&p=%2Fa+b&r=&u=x&m=&c=&f=&l=en&z=Europe%2FZurich&v=a+b%26c",
    );
  });

  it("appends props as k.<name> after v, skips unsupported values, and omits props on page views", () => {
    expect(
      encode({
        ...beacon,
        n: "signup",
        v: "hero",
        props: {
          plan: "pro",
          seats: 3.5,
          trial: false,
          badNum: NaN,
          inf: Infinity,
          obj: {} as any,
          nil: null as any,
        },
      }),
    ).toBe("n=signup&p=%2Fa+b&r=&u=x&m=&c=&f=&l=en&z=Europe%2FZurich&v=hero&k.plan=pro&k.seats=3.5&k.trial=false");
    expect(encode({ ...beacon, n: "", v: "hero", props: { plan: "pro" } })).toBe(
      "n=&p=%2Fa+b&r=&u=x&m=&c=&f=&l=en&z=Europe%2FZurich",
    );
  });

  it("drops trailing props to stay within 2048 bytes", () => {
    const props: Record<string, string> = {};
    for (let i = 0; i < 20; i++) props[`p${i}`] = "a".repeat(120);
    const body = encode({ ...beacon, n: "big", props });
    expect(body.length).toBeLessThanOrEqual(2048);
    const keys = [...new URLSearchParams(body).keys()].filter((k) => k.startsWith("k."));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.length).toBeLessThan(20);
    expect(keys).toEqual(keys.map((_, i) => `k.p${i}`));
  });
});

describe("encode revenue", () => {
  const base = "n=buy&p=%2Fa+b&r=&u=x&m=&c=&f=&l=en&z=Europe%2FZurich";
  const ev = { ...beacon, n: "buy" };

  it("writes a and q after v and before k. pairs", () => {
    expect(
      encode({
        ...ev,
        v: "x",
        props: { p: "1" },
        revenue: { amount: 19.99, currency: "USD" },
      }),
    ).toBe(base + "&v=x&a=19.99&q=USD&k.p=1");
    expect(encode({ ...ev, revenue: { amount: 1.23456, currency: "usd" } })).toBe(base + "&a=1.235&q=usd");
    expect(encode({ ...ev, revenue: { amount: "1.2345", currency: "EUR" } })).toBe(base + "&a=1.2345&q=EUR");
  });

  it("writes neither a nor q when not valid", () => {
    const plain = encode(ev);
    for (const revenue of [
      undefined,
      null,
      "5",
      5,
      { amount: NaN, currency: "USD" },
      { amount: Infinity, currency: "USD" },
      { amount: 5, currency: 1 },
      { amount: {}, currency: "USD" },
    ]) {
      expect(encode({ ...ev, revenue: revenue as any })).toBe(plain);
    }
    expect(encode({ ...beacon, revenue: { amount: 5, currency: "USD" } })).toBe(encode(beacon));
  });

  it("keeps a and q in the 2048-byte cut and drops only k. pairs", () => {
    const props: Record<string, string> = {};
    for (let i = 0; i < 20; i++) props[`p${i}`] = "a".repeat(120);
    const body = encode({
      ...ev,
      revenue: { amount: 5, currency: "USD" },
      props,
    });
    expect(body.length).toBeLessThanOrEqual(2048);
    const keys = [...new URLSearchParams(body).keys()];
    expect(keys.slice(9, 11)).toEqual(["a", "q"]);
    const k = keys.filter((x) => x.startsWith("k."));
    expect(k.length).toBeGreaterThan(0);
    expect(k.length).toBeLessThan(20);
  });
});

describe("send", () => {
  const url = "https://c.icp0.io/e?site=s";
  const body = "n=&p=%2Fa+b&r=&u=x&m=&c=&f=&l=en&z=Europe%2FZurich";
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const ok = () => Promise.resolve(new Response(null, { status: 204 }));

  it("calls fetch once with the exact init and does not call sendBeacon", async () => {
    const fetchMock = vi.fn((_u: string, _i: RequestInit) => ok());
    const sendBeacon = vi.fn(() => true);
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { sendBeacon });
    expect(send(url, beacon)).toBe(true);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(url, {
      method: "POST",
      body,
      keepalive: true,
      mode: "cors",
      credentials: "omit",
    });
    expect(Object.keys(fetchMock.mock.calls[0]![1])).not.toContain("headers");
    expect(sendBeacon).not.toHaveBeenCalled();
  });

  it("falls back to sendBeacon when fetch is missing", () => {
    const sendBeacon = vi.fn(() => true);
    vi.stubGlobal("fetch", undefined);
    vi.stubGlobal("navigator", { sendBeacon });
    expect(send(url, beacon)).toBe(true);
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(sendBeacon).toHaveBeenCalledWith(url, body);
  });

  it("falls back to sendBeacon when fetch throws, and returns its result", () => {
    const sendBeacon = vi.fn(() => false);
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        throw new Error("boom");
      }),
    );
    vi.stubGlobal("navigator", { sendBeacon });
    expect(send(url, beacon)).toBe(false);
    expect(sendBeacon).toHaveBeenCalledWith(url, body);
  });

  it("falls back to sendBeacon once when the fetch promise rejects", async () => {
    const sendBeacon = vi.fn(() => true);
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("network"))),
    );
    vi.stubGlobal("navigator", { sendBeacon });
    expect(send(url, beacon)).toBe(true);
    expect(sendBeacon).not.toHaveBeenCalled();
    await flush();
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(sendBeacon).toHaveBeenCalledWith(url, body);
  });

  it("swallows errors (vitest fails the run on an unhandled rejection) when the fetch promise rejects and sendBeacon throws or is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("network"))),
    );
    vi.stubGlobal("navigator", {
      sendBeacon: () => {
        throw new Error("boom");
      },
    });
    expect(send(url, beacon)).toBe(true);
    vi.stubGlobal("navigator", undefined);
    expect(send(url, beacon)).toBe(true);
    await flush();
    await flush();
  });

  it("returns false when no path can start", () => {
    vi.stubGlobal("fetch", undefined);
    vi.stubGlobal("navigator", {});
    expect(send(url, beacon)).toBe(false);
    vi.stubGlobal("navigator", undefined);
    expect(send(url, beacon)).toBe(false);
    vi.stubGlobal("navigator", {
      sendBeacon: () => {
        throw new Error("boom");
      },
    });
    expect(send(url, beacon)).toBe(false);
    vi.stubGlobal("navigator", { sendBeacon: () => false });
    expect(send(url, beacon)).toBe(false);
  });
});
