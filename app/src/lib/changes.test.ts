import { describe, expect, it } from "vitest";
import { type ChangeStats, describeChange } from "./changes.ts";

const row = (key: string, visitors: number, views = visitors, sessions = visitors) => ({
  key,
  visitors,
  views,
  sessions,
});
const mk = (visitors: number, extra: Partial<ChangeStats> = {}): ChangeStats => ({
  total: { visitors, views: visitors * 2, sessions: visitors, bounces: 0 },
  paths: [],
  referrers: [],
  utmSources: [],
  devices: [],
  browsers: [],
  oses: [],
  timeZones: [],
  ...extra,
});
const run = (stats: ChangeStats | null, previous: ChangeStats | null, metric = "visitors", rangeId = "7d") =>
  describeChange({ stats, previous, metric, rangeId });

describe("describeChange", () => {
  it("example sentence parts", () => {
    const stats = mk(138, { referrers: [row("x.com", 250)], paths: [row("/blog/launch", 90), row("/", 40)] });
    const prev = mk(100, { referrers: [row("x.com", 40)], paths: [row("/blog/launch", 60), row("/", 40)] });
    expect(run(stats, prev)).toEqual({
      metric: "visitors",
      name: "Visitors",
      pct: 38,
      direction: "up",
      lead: "Visitors are up 38%.",
      contributors: [
        { label: "x.com", delta: 210, amount: "+210 visitors" },
        { label: "/blog/launch", delta: 30, amount: "+30 visitors" },
      ],
    });
  });

  it("down case uses the minus sign", () => {
    const out = run(mk(50, { paths: [row("/a", 10)] }), mk(100, { paths: [row("/a", 60)] }));
    expect(out).toEqual({
      metric: "visitors",
      name: "Visitors",
      pct: -50,
      direction: "down",
      lead: "Visitors are down 50%.",
      contributors: [{ label: "/a", delta: -50, amount: "−50 visitors" }],
    });
  });

  it("about the same", () => {
    const previous = mk(1003, { paths: [row("/a", 3)] });
    expect(run(mk(1000), previous)).toEqual({
      metric: "visitors",
      name: "Visitors",
      pct: 0,
      direction: "same",
      lead: "Visitors are about the same as in the previous period.",
      contributors: [],
    });
  });

  it("empty cases return null", () => {
    expect(run(mk(5), mk(3), "visitors", "realtime")).toBeNull();
    expect(run(mk(5), null)).toBeNull();
    expect(run(null, mk(3))).toBeNull();
    expect(run(mk(5), mk(0))).toBeNull();
  });

  it("ratio metrics fall back to visitors; views and sessions units", () => {
    expect(run(mk(150), mk(100), "bounce-rate")?.lead).toBe("Visitors are up 50%.");
    expect(run(mk(150), mk(100), "nope")?.lead).toBe("Visitors are up 50%.");
    expect(run(mk(150), mk(100), "views")?.lead).toBe("Page views are up 50%.");
    expect(run(mk(150), mk(100), "sessions")?.lead).toBe("Sessions are up 50%.");
  });

  it("one contributor and none", () => {
    expect(run(mk(150, { referrers: [row("x.com", 50)] }), mk(100))?.contributors).toEqual([
      { label: "x.com", delta: 50, amount: "+50 visitors" },
    ]);
    expect(run(mk(150), mk(100))?.contributors).toEqual([]);
    expect(run(mk(150, { paths: [row("/a", 1)] }), mk(100, { paths: [row("/a", 9)] }))?.contributors).toEqual([]);
  });

  it("labels: Direct, no-campaign skipped, devices, country", () => {
    const stats = mk(200, {
      referrers: [row("", 80)],
      utmSources: [row("(none)", 99)],
      timeZones: [row("Europe/Paris", 70)],
    });
    const out = run(stats, mk(100));
    expect(out?.contributors).toEqual([
      { label: "Direct", delta: 80, amount: "+80 visitors" },
      { label: "France", delta: 70, amount: "+70 visitors" },
    ]);
    expect(run(mk(200, { devices: [row("mobile", 60)] }), mk(100))?.contributors).toEqual([
      { label: "Mobile", delta: 60, amount: "+60 visitors" },
    ]);
    expect(run(mk(200, { devices: [row("constructor", 60)] }), mk(100))?.contributors).toEqual([
      { label: "constructor", delta: 60, amount: "+60 visitors" },
    ]);
  });

  it("rows only in one period", () => {
    expect(run(mk(100, { paths: [row("/new", 30)] }), mk(50, { paths: [row("/gone", 5)] }))?.contributors).toEqual([
      { label: "/new", delta: 30, amount: "+30 visitors" },
    ]);
    expect(run(mk(50, { paths: [row("/new", 5)] }), mk(100, { paths: [row("/gone", 30)] }))?.contributors).toEqual([
      { label: "/gone", delta: -30, amount: "−30 visitors" },
    ]);
  });

  it("tie order: dimension order, then list order", () => {
    const stats = mk(200, {
      paths: [row("/p", 10)],
      browsers: [row("Firefox", 10)],
      referrers: [row("a.com", 10), row("b.com", 10)],
    });
    expect(run(stats, mk(100))?.contributors.map((c) => c.label)).toEqual(["a.com", "/p"]);

    const previous = mk(200, { paths: [row("/gone-first", 10), row("/gone-second", 10), row("/still-here", 20)] });
    const current = mk(100, { paths: [row("/still-here", 10)] });
    expect(run(current, previous)?.contributors).toEqual([
      { label: "/still-here", delta: -10, amount: "−10 visitors" },
    ]);
    expect(run(mk(100, { paths: [row("/still-here", 20)] }), previous)?.contributors).toEqual([
      { label: "/gone-first", delta: -10, amount: "−10 visitors" },
    ]);
  });

  it("singular unit and grouping", () => {
    expect(run(mk(101, { paths: [row("/a", 1)] }), mk(100))?.contributors[0]?.amount).toBe("+1 visitor");
    expect(run(mk(12600), mk(1000))?.lead).toBe("Visitors are up 1,160%.");
  });

  it("returns raw label strings without HTML markup", () => {
    const out = run(mk(150, { referrers: [row("<img src=x onerror=alert(1)>", 50)] }), mk(100));
    expect(out?.contributors[0]?.label).toBe("<img src=x onerror=alert(1)>");
  });
});
