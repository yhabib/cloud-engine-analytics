import { describe, expect, it } from "vitest";
import { movers, signed } from "./movers.ts";

const row = (key: string, visitors: number) => ({ key, visitors, views: visitors, sessions: visitors });

describe("movers", () => {
  it("gives a key that is only in the current list a positive delta equal to its visitors", () => {
    expect(movers({ referrers: [row("news.example", 12)] }, { referrers: [] })).toEqual([
      { dimension: "referrer", key: "news.example", label: "news.example", delta: 12, current: 12, previous: 0 },
    ]);
  });

  it("gives a key that is only in the previous list a negative delta", () => {
    expect(movers({ paths: [] }, { paths: [row("/old", 7)] })).toEqual([
      { dimension: "path", key: "/old", label: "/old", delta: -7, current: 0, previous: 7 },
    ]);
  });

  it("sorts by the absolute delta, across the lists", () => {
    const out = movers(
      { referrers: [row("a.example", 10)], paths: [row("/", 5)], browsers: [row("Firefox", 40)] },
      { referrers: [row("a.example", 4)], paths: [row("/", 105)], browsers: [row("Firefox", 20)] },
    );
    expect(out.map((m) => [m.key, m.delta])).toEqual([
      ["/", -100],
      ["Firefox", 20],
      ["a.example", 6],
    ]);
  });

  it("keeps a stable order for ties: the list order, then the row order", () => {
    const out = movers(
      { browsers: [row("Chrome", 5), row("Safari", 5)], referrers: [row("b.example", 5)], paths: [row("/x", 0)] },
      { paths: [row("/x", 5)] },
    );
    expect(out.map((m) => m.key)).toEqual(["b.example", "/x", "Chrome", "Safari"]);
  });

  it("respects the limit", () => {
    const current = { paths: [row("/a", 1), row("/b", 2), row("/c", 3)] };
    expect(movers(current, {}, 2).map((m) => m.key)).toEqual(["/c", "/b"]);
    expect(movers(current, {}, 0)).toEqual([]);
    expect(movers(current, {})).toHaveLength(3);
  });

  it("leaves out the rows that did not move", () => {
    expect(movers({ oses: [row("Linux", 3)] }, { oses: [row("Linux", 3)] })).toEqual([]);
  });

  it('skips "(none)" and "(other)", but keeps "(none)" of the referrers as Direct', () => {
    const lists = {
      referrers: [row("(none)", 9), row("(other)", 4)],
      utmSources: [row("(none)", 9), row("newsletter", 2)],
      countries: [row("(none)", 5), row("(other)", 1)],
    };
    expect(movers(lists, {}).map((m) => [m.dimension, m.key, m.label])).toEqual([
      ["referrer", "(none)", "Direct"],
      ["utmSource", "newsletter", "newsletter"],
    ]);
  });

  it("names a country, a screen and a missing list", () => {
    const out = movers(
      { countries: [row("DE", 3)], devices: [row("mobile", 2)], oses: null },
      { countries: [row("DE", 1)], browsers: undefined },
    );
    expect(out.map((m) => m.label)).toEqual(["Germany", "Mobile"]);
  });

  it("has no country when the IP gives the country of less than half of the visitors in one period", () => {
    const now = { countries: [row("DE", 6)], total: { visitors: 10 } };
    const few = { countries: [row("DE", 2)], total: { visitors: 10 } };
    expect(movers(now, { countries: [row("DE", 5)], total: { visitors: 10 } }).map((m) => m.delta)).toEqual([1]);
    expect(movers(now, few)).toEqual([]);
    expect(movers(few, now)).toEqual([]);
    expect(movers(now, {})).toEqual([]);
  });

  it("sums the rows of one key", () => {
    expect(movers({ paths: [row("/", 2), row("/", 3)] }, { paths: [row("/", 1)] })[0].delta).toBe(4);
  });
});

describe("signed", () => {
  it("groups the digits and uses a real minus sign", () => {
    expect(signed(1212)).toBe("+1,212");
    expect(signed(-310)).toBe("−310");
  });
});
