import { describe, expect, it } from "vitest";
import {
  changeDirection,
  changePercent,
  DEFAULT_SORT,
  filterSites,
  formatChange,
  hourLabel,
  isTrackerSilent,
  overviewRange,
  SORTS,
  sortSites,
  summarize,
  siteSummary,
} from "./overview.ts";

const T = 500000;
const row = (hour: number, visitors: number, sessions = visitors, views = visitors, bounces = 0) => ({
  hour,
  visitors,
  sessions,
  views,
  bounces,
});

describe("overview", () => {
  it("exports sort constants", () => {
    expect(DEFAULT_SORT).toBe("visitors");
    expect(SORTS.map((s) => s.label)).toEqual(["Most visitors", "Biggest change", "Name"]);
  });

  it("asks for all the hours that the canister keeps", () => {
    const now = 1000 * 3600000 + 1234;
    expect(overviewRange(now)).toEqual({ fromHour: 1000 - 191, toHour: 1000 });
  });

  it("summarizes series and 24h windows", () => {
    const { sites } = summarize(
      [
        {
          site: "a",
          hours: [
            row(T - 23, 1),
            row(T, 4),
            row(T - 5, 2),
            row(T - 24, 7),
            row(T - 47, 3),
            row(T - 48, 99),
            row(T + 1, 99),
          ],
        },
      ],
      T,
    );
    const s = sites[0];
    expect(s.series).toHaveLength(24);
    expect(s.series[0]).toBe(1);
    expect(s.series[23]).toBe(4);
    expect(s.series[18]).toBe(2);
    expect(s.series[1]).toBe(0);
    expect(s.visitors).toBe(7);
    expect(s.previousVisitors).toBe(10);
    expect(s.change).toBe(-30);
  });

  it("summarizes empty sites and the all-sites totals", () => {
    const { sites, all } = summarize(
      [
        { site: "a", hours: [] },
        { site: "b", hours: [row(T, 2, 1, 5), row(T - 30, 1, 1, 1)] },
        { site: "c", hours: [row(T, 1, 1, 1)] },
      ],
      T,
    );
    expect(sites[0].series).toEqual(new Array(24).fill(0));
    expect(sites[0].visitors).toBe(0);
    expect(sites[0].change).toBe(0);
    expect(all.visitors.value).toBe(3);
    expect(all.visitors.previous).toBe(1);
    expect(all.sessions.value).toBe(2);
    expect(all.views.value).toBe(6);
    expect(all.viewsPerSession.value).toBe(3);
    expect(all.viewsPerSession.previous).toBe(1);
    expect(all.viewsPerSession.change).toBe(200);
    expect(all.series[23]).toBe(3);

    const none = summarize([{ site: "a", hours: [] }], T).all;
    expect(none.viewsPerSession.value).toBe(0);
    expect(none.viewsPerSession.change).toBe(0);
  });

  it("marks sites and metrics with no previous data as new", () => {
    const { sites, all } = summarize(
      [
        { site: "a", hours: [row(T, 2, 1, 5)] },
        { site: "b", hours: [] },
      ],
      T,
    );
    expect(sites[0].change).toBeNull();
    expect(sites[1].change).toBe(0);
    expect(all.visitors.change).toBeNull();
    expect(all.sessions.change).toBeNull();
    expect(all.views.change).toBeNull();
    expect(all.viewsPerSession.change).toBeNull();
  });

  it("computes change percent, direction and label", () => {
    expect(changePercent(0, 5)).toBeNull();
    expect(changeDirection(null)).toBe("new");
    expect(changeDirection(100)).toBe("up");
    expect(changePercent(5, 0)).toBe(-100);
    expect(changeDirection(-100)).toBe("down");
    expect(changePercent(0, 0)).toBe(0);
    expect(changeDirection(0)).toBe("flat");
    expect(changePercent(200, 250)).toBe(25);
    expect(changePercent(3, 2)).toBe(-33);
    expect(formatChange(-33)).toBe("33%");
    expect(formatChange(25)).toBe("25%");
  });

  it("labels UTC windows across midnight and the partial hour", () => {
    const toHour = 24 * 100 + 13;
    expect(hourLabel(toHour, 0)).toBe("14:00 to 15:00");
    expect(hourLabel(toHour, 9)).toBe("23:00 to 00:00");
    expect(hourLabel(toHour, 23)).toBe("13:00, this hour so far");
  });

  it("builds the summary line for one or many sites", () => {
    expect(siteSummary(1, { value: 1, previous: 0, change: null })).toEqual({
      text: "1 site, 1 visitor in the last 24 hours.",
      word: null,
      change: null,
      direction: "new",
    });
    expect(siteSummary(2, { value: 1120, previous: 1000, change: 12 })).toEqual({
      text: "2 sites, 1,120 visitors in the last 24 hours.",
      word: "Up",
      change: "12%",
      direction: "up",
    });
    expect(siteSummary(1, { value: 96, previous: 100, change: -4 })).toMatchObject({ word: "Down", change: "4%" });
    expect(siteSummary(1, { value: 5, previous: 5, change: 0 })).toMatchObject({ word: "", change: "0%" });
  });

  it("filters sites by case-insensitive trimmed substring", () => {
    const list = [
      { site: "my-blog", visitors: 1 },
      { site: "shop", visitors: 2 },
      { site: "Blog-two", visitors: 3 },
    ];
    expect(filterSites(list, "log").map((s) => s.site)).toEqual(["my-blog", "Blog-two"]);
    expect(filterSites(list, "SHOP").map((s) => s.site)).toEqual(["shop"]);
    expect(filterSites(list, "  shop  ").map((s) => s.site)).toEqual(["shop"]);
    expect(filterSites(list, "")).toHaveLength(3);
    expect(filterSites(list, "   ")).toHaveLength(3);
    expect(filterSites(list, "zzz")).toEqual([]);
  });

  it("sorts sites without mutating the input", () => {
    const list = [
      { site: "b", visitors: 5 },
      { site: "c", visitors: 9 },
      { site: "a", visitors: 5 },
    ];
    const copy = [...list];
    expect(sortSites(list, "visitors").map((s) => s.site)).toEqual(["c", "a", "b"]);
    expect(sortSites(list, "name").map((s) => s.site)).toEqual(["a", "b", "c"]);
    expect(sortSites(list, "bogus").map((s) => s.site)).toEqual(["c", "a", "b"]);
    expect(list).toEqual(copy);
  });

  it("sorts absolute changes, with null and new sites last", () => {
    const list = [
      { site: "a", visitors: 0, change: 0, isNewSite: true },
      { site: "b", visitors: 50, change: null },
      { site: "c", visitors: 10, change: 20 },
      { site: "d", visitors: 0, change: -100 },
      { site: "e", visitors: 12, change: 0 },
    ];
    expect(sortSites(list, "change").map((s) => s.site)).toEqual(["d", "c", "e", "b", "a"]);
    expect(sortSites(list, "name").map((s) => s.site)).toEqual(["b", "c", "d", "e", "a"]);
    expect(sortSites(list, "visitors").map((s) => s.site)).toEqual(["b", "e", "c", "d", "a"]);
  });

  it("calls a site new only with no page view in the whole range", () => {
    const { sites } = summarize(
      [
        { site: "new", hours: [] },
        { site: "viewed", hours: [row(T, 1)] },
        { site: "viewed-yesterday", hours: [row(T - 24, 1)] },
        { site: "viewed-days-ago", hours: [row(T - 100, 1)] },
        { site: "viewed-in-the-first-hour", hours: [row(T - 191, 1)] },
      ],
      T,
    );
    expect(sites.map((s) => s.isNewSite)).toEqual([true, false, false, false, false]);
    expect(sites[3]).toMatchObject({ visitors: 0, previousVisitors: 0, views: 0, change: 0, silent: false });
  });

  it("keeps the bars and the totals of the last 48 hours when older rows come", () => {
    const recent = [row(T - 47, 3), row(T - 24, 7), row(T - 23, 1), row(T, 4)];
    const older = [row(T - 191, 50), row(T - 100, 60), row(T - 48, 70)];
    expect(summarize([{ site: "a", hours: [...older, ...recent] }], T)).toEqual(
      summarize([{ site: "a", hours: recent }], T),
    );
  });

  it("flags silent trackers accurately", () => {
    expect(isTrackerSilent(0, 0)).toBe(false);
    expect(isTrackerSilent(5, 0)).toBe(false);
    expect(isTrackerSilent(19, 0)).toBe(false);
    expect(isTrackerSilent(20, 0)).toBe(true);
    expect(isTrackerSilent(20, 1)).toBe(false);

    const { sites } = summarize(
      [
        { site: "gone", hours: [row(T - 30, 9, 9, 15), row(T - 24, 6, 6, 10)] },
        { site: "quiet", hours: [row(T - 30, 7)] },
        { site: "live", hours: [row(T - 30, 9, 9, 25), row(T - 1, 1, 1, 1)] },
        { site: "empty", hours: [] },
        { site: "old", hours: [row(T - 48, 25)] },
      ],
      T,
    );
    const by = Object.fromEntries(sites.map((s) => [s.site, s]));
    expect(by.gone.silent).toBe(true);
    expect(by.gone.views).toBe(0);
    expect(by.gone.previousViews).toBe(25);
    expect(by.quiet).toMatchObject({ silent: false, isNewSite: false, previousViews: 7 });
    expect(by.live.silent).toBe(false);
    expect(by.live.views).toBe(1);
    expect(by.empty.silent).toBe(false);
    expect(by.old.previousViews).toBe(0);
    expect(by.old.silent).toBe(false);
  });
});
