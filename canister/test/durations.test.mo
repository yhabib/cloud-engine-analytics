import { suite; test } "mo:test";
import Nat "mo:core/Nat";
import Durations "../src/Durations";
import DailyReset "../src/DailyReset";
import Engagement "../src/Engagement";
import Hits "../src/Hits";
import Live "../src/Live";
import RateLimit "../src/RateLimit";
import Store "../src/Store";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;
let secNs : Int = 1_000_000_000;
let t0 : Int = 100 * dayNs + 3_600 * secNs;

func hit() : Types.Hit = {
  name = Types.pageview; path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};

// Records page views the way main.mo does: (visitor, time) pairs.
func run(views : [(Text, Int)]) : Durations.State {
  var st = Store.empty();
  var d = Durations.empty();
  for ((v, t) in views.vals()) {
    let (n, c) = Store.recordCounted(st, "a", v, t, hit(), Store.maxVisitorsPerDay);
    st := n;
    d := Durations.add(d, "a", Nat.fromInt(t / dayNs), c.seconds);
  };
  d;
};
func sum(d : Durations.State, day : Nat) : ?Nat {
  let r = Durations.rows(d, "a", day, day);
  if (r.size() == 0) null else ?r[0].seconds;
};

suite("Durations", func() {
  test("one page view has a row with 0", func() {
    assert sum(run([("v", t0)]), 100) == ?0;
  });

  test("three page views: 100 seconds", func() {
    assert sum(run([("v", t0), ("v", t0 + 40 * secNs), ("v", t0 + 100 * secNs)]), 100) == ?100;
  });

  test("two sessions: the gap is not counted", func() {
    let gap = Store.sessionTimeoutNs;
    let t1 = t0 + 10 * secNs + gap;
    assert sum(run([("v", t0), ("v", t0 + 10 * secNs), ("v", t1), ("v", t1 + 20 * secNs)]), 100) == ?30;
  });

  test("the 30-minute session end", func() {
    assert sum(run([("v", t0), ("v", t0 + Store.sessionTimeoutNs)]), 100) == ?0;
    assert sum(run([("v", t0), ("v", t0 + Store.sessionTimeoutNs - secNs)]), 100) == ?1799;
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
