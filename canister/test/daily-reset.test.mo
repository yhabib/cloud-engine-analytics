import { suite; test } "mo:test";
import Blob "mo:core/Blob";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import DailyReset "../src/DailyReset";
import Durations "../src/Durations";
import Engagement "../src/Engagement";
import Hits "../src/Hits";
import Live "../src/Live";
import RateLimit "../src/RateLimit";
import Store "../src/Store";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;
let minNs : Int = 60_000_000_000;
let t100 : Int = 100 * dayNs;
let late : Int = 101 * dayNs - minNs; // 23:59 of day 100

func hit(path : Text) : Types.Hit = {
  name = Types.pageview; path; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};
func total(s : Store.State, d : Nat) : Types.Count {
  let r = Store.days(s, "a", d, d);
  assert r.size() == 1;
  r[0].1.total;
};
func same(x : Types.Count, y : Types.Count) : Bool =
  x.views == y.views and x.sessions == y.sessions and x.visitors == y.visitors and x.bounces == y.bounces;

func record(s : Store.State, site : Text, v : Text, t : Int, h : Types.Hit) : Store.State = Store.recordCounted(s, site, v, t, h, Store.maxVisitorsPerDay).0;

let anyInput : Hits.Input = {
  path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)";
  device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC"; eventName = ""; eventValue = "";
};
func hitsOf(day : Nat) : Hits.State =
  Hits.record(Hits.empty(), "a", "v1", day * dayNs + 10 * minNs, anyInput, true, Hits.maxRowsPerDay);

func build(salt : ?{ day : Nat; bytes : Blob }) : DailyReset.State {
  var d = record(Store.empty(), "a", "v1", t100 + 10 * minNs, hit("/"));
  d := record(d, "a", "v2", t100 + 11 * minNs, hit("/x"));
  d := record(d, "a", "v2", t100 + 12 * minNs, hit("/y"));
  let l = Live.record(Live.empty(), "a", "v1", t100 + 10 * minNs);
  let m = RateLimit.minuteOf(late);
  {
    days = d; live = l; hits = hitsOf(100); durations = Durations.add(Durations.empty(), "a", 100, 5);
    engagement = Engagement.add(Engagement.empty(), "a", 100, "/", 5, 10, true); salt;
    visitorWindow = RateLimit.increment(RateLimit.roll(RateLimit.empty(), m), "h");
    siteWindow = RateLimit.increment(RateLimit.roll(RateLimit.empty(), m), "s");
  };
};
let salt100 = ?{ day = 100; bytes = "\01\02" : Blob };
let st = build(salt100);
suite("DailyReset", func() {
  test("run at 00:00 of day 101 clears everything of day 100", func() {
    assert PureMap.size(Store.session(st.days, "a").last) > 0 and PureSet.size(Store.session(st.days, "a").seen) > 0 and PureSet.size(Store.session(st.days, "a").bouncing) > 0;
    let r = DailyReset.run(st, 101 * dayNs);
    assert r.days.day == 101;
    assert PureMap.size(Store.session(r.days, "a").last) == 0 and PureSet.size(Store.session(r.days, "a").seen) == 0 and PureSet.size(Store.session(r.days, "a").bouncing) == 0;
    assert same(total(r.days, 100), total(st.days, 100));
    assert total(r.days, 100).views == 3;
    assert r.live.day == 101;
    assert Live.count(r.live, "a", 101 * dayNs) == 0;
    assert Live.lastSeen(r.live, "a", "v1") == null;
    assert r.salt == null;
    assert PureMap.size(r.visitorWindow.counts) == 0 and PureMap.size(r.siteWindow.counts) == 0;
    assert RateLimit.count(r.visitorWindow, "h") == 0 and RateLimit.count(r.siteWindow, "s") == 0;
    assert r.visitorWindow.minute == RateLimit.minuteOf(101 * dayNs);
    assert r.siteWindow.minute == RateLimit.minuteOf(101 * dayNs);
  });

  test("run on the same day keeps the state", func() {
    let k = DailyReset.run(st, late);
    assert k.days.day == 100 and k.live.day == 100;
    assert PureMap.size(Store.session(k.days, "a").last) == PureMap.size(Store.session(st.days, "a").last);
    assert PureSet.size(Store.session(k.days, "a").seen) == PureSet.size(Store.session(st.days, "a").seen);
    assert PureSet.size(Store.session(k.days, "a").bouncing) == PureSet.size(Store.session(st.days, "a").bouncing);
    assert Live.lastSeen(k.live, "a", "v1") == ?(t100 + 10 * minNs);
    assert k.salt == salt100;
    assert RateLimit.count(k.visitorWindow, "h") == 1 and RateLimit.count(k.siteWindow, "s") == 1;
  });

  test("salt of day 101 is kept on day 101; null stays null", func() {
    let s101 = ?{ day = 101; bytes = "\03" : Blob };
    assert DailyReset.run(build(s101), 101 * dayNs).salt == s101;
    assert DailyReset.run(build(null), 101 * dayNs).salt == null;
  });

  test("run is idempotent", func() {
    let r = DailyReset.run(st, 101 * dayNs);
    let r2 = DailyReset.run(r, 101 * dayNs);
    assert r2.days.day == r.days.day and r2.live.day == r.live.day and r2.salt == r.salt;
    assert PureMap.size(Store.session(r2.days, "a").last) == 0 and PureSet.size(Store.session(r2.days, "a").seen) == 0 and PureSet.size(Store.session(r2.days, "a").bouncing) == 0;
    assert r2.visitorWindow.minute == r.visitorWindow.minute and r2.siteWindow.minute == r.siteWindow.minute;
    assert PureMap.size(r2.visitorWindow.counts) == 0 and PureMap.size(r2.siteWindow.counts) == 0;
    assert same(total(r2.days, 100), total(r.days, 100));
  });

  test("produces the same result as the beacon path", func() {
    let r = DailyReset.run(st, 101 * dayNs);
    let t101 : Int = 101 * dayNs + 5 * minNs;
    let viaBeacon = record(st.days, "a", "v1", t101, hit("/"));
    let viaReset = record(r.days, "a", "v1", t101, hit("/"));
    assert same(total(viaBeacon, 101), total(viaReset, 101));
    assert total(viaReset, 101).views == 1 and total(viaReset, 101).sessions == 1;
  });

  test("prunes days older than retentionDays", func() {
    let old = record(Store.empty(), "a", "v", 10 * dayNs, hit("/"));
    assert Store.days(old, "a", 10, 10).size() == 1;
    let today = 10 + Store.retentionDays;
    let keep = DailyReset.run({ st with days = old }, (today - 1 : Nat) * dayNs);
    assert Store.days(keep.days, "a", 10, 10).size() == 1;
    let pr = DailyReset.run({ st with days = old }, today * dayNs);
    assert Store.days(pr.days, "a", 10, 10).size() == 0;
  });

  test("durations: a day is dropped once d + 396 <= today", func() {
    let keep = DailyReset.run(st, (100 + Store.retentionDays - 1 : Nat) * dayNs);
    assert Durations.rows(keep.durations, "a", 0, 1000).size() == 1;
    let gone = DailyReset.run(st, (100 + Store.retentionDays : Nat) * dayNs);
    assert Durations.rows(gone.durations, "a", 0, 1000).size() == 0;
  });

  test("engagement: a day is dropped once d + 396 <= today", func() {
    let keep = DailyReset.run(st, (100 + Store.retentionDays - 1 : Nat) * dayNs);
    assert Engagement.rows(keep.engagement, "a", 0, 1000, ["/"]).size() == 1;
    let gone = DailyReset.run(st, (100 + Store.retentionDays : Nat) * dayNs);
    assert Engagement.rows(gone.engagement, "a", 0, 1000, ["/"]).size() == 0;
  });

  test("nsUntilNextDay returns nanoseconds remaining in the current day", func() {
    assert DailyReset.nsUntilNextDay(100 * dayNs) == 86_400_000_000_000;
    assert DailyReset.nsUntilNextDay(100 * dayNs + 1) == 86_400_000_000_000 - 1;
    assert DailyReset.nsUntilNextDay(101 * dayNs - 1) == 1;
    assert DailyReset.nsUntilNextDay(-5) == 86_400_000_000_000;
  });

  test("lastPath is kept on the same day and cleared on the next day", func() {
    let withPath : DailyReset.State = { st with days = Store.withSession(st.days, "a", { Store.session(st.days, "a") with lastPath = PureMap.add(PureMap.empty<Text, Text>(), Text.compare, "a\nv1", "/") }) };
    assert PureMap.size(Store.session(DailyReset.run(withPath, late).days, "a").lastPath) == 1;
    assert PureMap.size(Store.session(DailyReset.run(withPath, 101 * dayNs).days, "a").lastPath) == 0;
  });

  test("the visitor map is dropped: a visitor of yesterday gets a new number", func() {
    var h = hitsOf(100);
    h := Hits.record(h, "a", "v2", t100 + 11 * minNs, anyInput, true, Hits.maxRowsPerDay);
    let r = DailyReset.run({ st with hits = h }, 101 * dayNs);
    assert PureMap.size(Hits.numbers(r.hits, "a")) == 0;
    // v2 was visitor 2 on day 100; on day 101 it is the first visitor.
    let h2 = Hits.record(r.hits, "a", "v2", 101 * dayNs + 5 * minNs, anyInput, true, Hits.maxRowsPerDay);
    let rows = Hits.rawRowsOf(h2, "a", 101);
    assert rows.size() == 1 and rows[0].visitor == 1 and rows[0].session == 1;
    assert Hits.rawRowsOf(h2, "a", 100).size() == 2;
  });

  test("a block of day d is dropped on day d + 90", func() {
    let keep = DailyReset.run(st, (100 + Hits.retentionDays - 1 : Nat) * dayNs);
    assert Hits.days(keep.hits, "a").size() == 1;
    let gone = DailyReset.run(st, (100 + Hits.retentionDays : Nat) * dayNs);
    assert Hits.days(gone.hits, "a").size() == 0;
  });
});
