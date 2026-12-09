import { suite; test } "mo:test";
import Durations "../src/Durations";
import DailyReset "../src/DailyReset";
import Engagement "../src/Engagement";
import Hits "../src/Hits";
import Live "../src/Live";
import RateLimit "../src/RateLimit";
import Store "../src/Store";
import Types "../src/Types";
import Visitor "../src/Visitor";

let dayNs : Int = 86_400_000_000_000;
let secNs : Int = 1_000_000_000;
let t0 : Int = 100 * dayNs + 3_600 * secNs;

func hit() : Types.Hit = {
  name = Types.pageview; path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};

// Records page views the way main.mo does: (visitor, time) pairs.
func run(views : [(Text, Int)]) : (Store.State, Durations.State) {
  var st = Store.empty();
  var d = Durations.empty();
  for ((v, t) in views.vals()) {
    let (n, c) = Store.recordCounted(st, "a", v, t, hit(), Store.maxVisitorsPerDay);
    st := n;
    d := Durations.add(d, "a", Visitor.dayOf(t), c.seconds);
  };
  (st, d);
};
func sum(d : Durations.State, day : Nat) : ?Nat {
  let r = Durations.rows(d, "a", day, day);
  if (r.size() == 0) null else ?r[0].seconds;
};

func assertDay(result : (Store.State, Durations.State), day : Nat, seconds : Nat, sessions : Nat) {
  let (store, durations) = result;
  assert sum(durations, day) == ?seconds;
  assert Store.days(store, "a", day, day)[0].1.total.sessions == sessions;
};

suite("Durations", func() {
  test("one page view has a row with 0", func() {
    assertDay(run([("v", t0)]), 100, 0, 1);
  });

  test("a second page view adds time and a new session leaves the sum unchanged", func() {
    let t1 = t0 + 40 * secNs;
    assertDay(run([("v", t0), ("v", t1)]), 100, 40, 1);
    assertDay(run([("v", t0), ("v", t1), ("v", t1 + 31 * 60 * secNs)]), 100, 40, 2);
  });

  test("two visitors contribute to the same daily sum", func() {
    assertDay(run([("v", t0), ("w", t0), ("v", t0 + 10 * secNs), ("w", t0 + 50 * secNs)]), 100, 60, 2);
  });

  test("a custom event adds no time and leaves the previous page view in place", func() {
    let (store, durations) = run([("v", t0)]);
    let page = hit();
    let event = { page with name = "signup" };
    let (afterEvent, countedEvent) = Store.recordCounted(store, "a", "v", t0 + 10 * secNs, event, Store.maxVisitorsPerDay);
    assert countedEvent.seconds == 0;
    let t1 = t0 + 40 * secNs;
    let (afterView, countedView) = Store.recordCounted(afterEvent, "a", "v", t1, page, Store.maxVisitorsPerDay);
    let updated = Durations.add(durations, "a", Visitor.dayOf(t1), countedView.seconds);
    assertDay((afterView, updated), 100, 40, 1);
  });

  test("both page views of a visitor over the daily cap add zero seconds", func() {
    let page = hit();
    let (store, first) = Store.recordCounted(Store.empty(), "a", "v", t0, page, 1);
    assert first.visitors == 1;
    let t1 = t0 + 10 * secNs;
    let (afterFirst, cappedFirst) = Store.recordCounted(store, "a", "w", t1, page, 1);
    assert cappedFirst.seconds == 0;
    let t2 = t0 + 50 * secNs;
    let (afterSecond, cappedSecond) = Store.recordCounted(afterFirst, "a", "w", t2, page, 1);
    assert cappedSecond.seconds == 0;
    var durations = Durations.add(Durations.empty(), "a", Visitor.dayOf(t0), first.seconds);
    durations := Durations.add(durations, "a", Visitor.dayOf(t1), cappedFirst.seconds);
    durations := Durations.add(durations, "a", Visitor.dayOf(t2), cappedSecond.seconds);
    assertDay((afterSecond, durations), 100, 0, 1);
  });

  test("the first page view after midnight UTC starts a new session", func() {
    let midnight = 101 * dayNs;
    let result = run([("v", midnight - 50 * secNs), ("v", midnight - 10 * secNs), ("v", midnight + 10 * secNs)]);
    assertDay(result, 100, 40, 1);
    assertDay(result, 101, 0, 1);
  });

  test("three page views: 100 seconds", func() {
    assertDay(run([("v", t0), ("v", t0 + 40 * secNs), ("v", t0 + 100 * secNs)]), 100, 100, 1);
  });

  test("two sessions: the gap is not counted", func() {
    let gap = Store.sessionTimeoutNs;
    let t1 = t0 + 10 * secNs + gap;
    assertDay(run([("v", t0), ("v", t0 + 10 * secNs), ("v", t1), ("v", t1 + 20 * secNs)]), 100, 30, 2);
  });

  test("the 30-minute session end", func() {
    assertDay(run([("v", t0), ("v", t0 + Store.sessionTimeoutNs)]), 100, 0, 2);
    assertDay(run([("v", t0), ("v", t0 + Store.sessionTimeoutNs - secNs)]), 100, 1799, 1);
  });

  test("retention: a day is dropped once d + 396 <= today", func() {
    var d = Durations.add(Durations.empty(), "a", 10, 5);
    d := Durations.add(d, "a", 11, 6);
    let keep = Durations.prune(d, 10 + Store.retentionDays - 1);
    assert Durations.rows(keep, "a", 0, 1000).size() == 2;
    let p = Durations.prune(d, 10 + Store.retentionDays);
    assert Durations.rows(p, "a", 0, 1000).size() == 1;
    let all = Durations.prune(d, 11 + Store.retentionDays);
    assert Durations.rows(all, "a", 0, 1000).size() == 0;
    assert Durations.rows(Durations.add(Durations.empty(), "b", 1, 1), "b", 0, 5).size() == 1;
    assert Durations.prune(Durations.add(Durations.empty(), "b", 1, 1), 1000) == Durations.empty();
  });

  test("DailyReset.run drops old days", func() {
    let d = Durations.add(Durations.add(Durations.empty(), "a", 10, 5), "a", 11, 6);
    let s : DailyReset.State = {
      days = Store.empty(); live = Live.empty(); hits = Hits.empty(); durations = d; engagement = Engagement.empty(); salt = null;
      visitorWindow = RateLimit.empty(); siteWindow = RateLimit.empty();
    };
    let r = DailyReset.run(s, (10 + Store.retentionDays : Nat) * dayNs);
    assert Durations.rows(r.durations, "a", 0, 1000).size() == 1;
  });

  test("deleteSite keeps other sites", func() {
    var d = Durations.add(Durations.empty(), "a", 1, 1);
    d := Durations.add(d, "a", 2, 1);
    d := Durations.add(d, "b", 1, 7);
    d := Durations.deleteSite(d, "a");
    assert Durations.rows(d, "a", 0, 10).size() == 0;
    assert Durations.rows(d, "b", 0, 10)[0].seconds == 7;
  });

  test("rows: ascending, only days with an entry, within the range", func() {
    var d = Durations.empty();
    for (day in [9, 3, 7, 5].vals()) d := Durations.add(d, "a", day, day);
    let r = Durations.rows(d, "a", 4, 8);
    assert r.size() == 2 and r[0].day == 5 and r[1].day == 7 and r[1].seconds == 7;
    assert Durations.rows(d, "a", 8, 4).size() == 0;
    assert Durations.rows(d, "zz", 0, 10).size() == 0;
  });
});
