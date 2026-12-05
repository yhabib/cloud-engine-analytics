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
});

describe("send", () => {
  it("calls sendBeacon once with the endpoint and the encoded string", () => {
    const sendBeacon = vi.fn(() => true);
    vi.stubGlobal("navigator", { sendBeacon });
    send("https://c.icp0.io/e?site=s", beacon);
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(sendBeacon).toHaveBeenCalledWith(
      "https://c.icp0.io/e?site=s",
      "n=&p=%2Fa+b&r=&u=x&m=&c=&f=&l=en&z=Europe%2FZurich",
    );
  });

  it("passes the return value through", () => {
    vi.stubGlobal("navigator", { sendBeacon: () => true });
    expect(send("/e", beacon)).toBe(true);
    vi.stubGlobal("navigator", { sendBeacon: () => false });
    expect(send("/e", beacon)).toBe(false);
  });

  it("returns false when sendBeacon is missing", () => {
    vi.stubGlobal("navigator", {});
    expect(send("/e", beacon)).toBe(false);
  });

  it("returns false when navigator is missing", () => {
    vi.stubGlobal("navigator", undefined);
    expect(send("/e", beacon)).toBe(false);
  });

  it("returns false when sendBeacon throws", () => {
    vi.stubGlobal("navigator", {
      sendBeacon: () => {
        throw new Error("boom");
      },
    });
    expect(send("/e", beacon)).toBe(false);
  });
});
