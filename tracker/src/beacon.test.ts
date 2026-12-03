import { afterEach, describe, expect, it, vi } from "vitest";
import { send, type Beacon } from "./beacon";

const beacon: Beacon = {
  type: "event",
  site: "s1",
  session: "a".repeat(32),
  path: "/p",
  referrer: null,
  utm: { source: "x" },
  tz: "Europe/Zurich",
  width: 1024,
  name: "signup",
  props: { plan: "pro", n: 2, ok: true },
};

afterEach(() => vi.unstubAllGlobals());

describe("send", () => {
  it("calls sendBeacon once with the endpoint and a JSON string", () => {
    const sendBeacon = vi.fn(() => true);
    vi.stubGlobal("navigator", { sendBeacon });
    send("https://c.icp0.io/e", beacon);
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const [url, data] = sendBeacon.mock.calls[0] as unknown as [string, unknown];
    expect(url).toBe("https://c.icp0.io/e");
    expect(typeof data).toBe("string");
    expect(JSON.parse(data as string)).toEqual(beacon);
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
