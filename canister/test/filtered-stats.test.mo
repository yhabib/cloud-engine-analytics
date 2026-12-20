import { suite; test } "mo:test";
import Array "mo:core/Array";
import Int "mo:core/Int";
import Nat "mo:core/Nat";
import Result "mo:core/Result";
import Errors "../src/Errors";
import FilteredStats "../src/FilteredStats";
import HitProps "../src/HitProps";
import Hits "../src/Hits";
import Stats "../src/Stats";
import Store "../src/Store";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;
let hourNs : Int = 3_600_000_000_000;
let minNs : Int = 60_000_000_000;
let big : Nat = 1_000_000;

func pv(path : Text) : Hits.Input = {
  path;
  referrer = "(none)";
  utmSource = "(none)";
  utmMedium = "(none)";
  utmCampaign = "(none)";
  ref = "(none)";
  device = "desktop";
  browser = "firefox";
  os = "linux";
  language = "en";
  timeZone = "UTC";
  eventName = "";
  eventValue = "";
};
func ev(name : Text, value : Text) : Hits.Input = { pv("/") with eventName = name; eventValue = value };

func rec(s : Hits.State, v : Text, t : Int, i : Hits.Input, newSession : Bool) : Hits.State =
  Hits.record(s, "a", v, t, i, newSession, Hits.maxRowsPerDay);

func f(dimension : Text, keys : [Text]) : Types.Filter = { dimension; keys; op = null };

func run(s : Hits.State, from : Nat, to : Nat, fs : [Types.Filter], now : Int) : Types.FilteredStats {
  switch (FilteredStats.compute(s, "a", from, to, fs, [], now, big)) {
    case (#ok r) r;
    case (#err _) { assert false; loop {} };
  };
};
func errOf(r : Result.Result<Types.FilteredStats, Text>) : Text = switch r { case (#err e) e; case (#ok _) "ok" };
func c(v : Nat, s : Nat, u : Nat, b : Nat) : Types.Count = { views = v; sessions = s; visitors = u; bounces = b };

// Day 10. v1: /a /b /a (one session). v2: /a (bounce). v3: /a, then /c in a second session. Hour 0..2.
func base() : Hits.State {
  var s = Hits.empty();
  let d = 10 * dayNs;
  s := rec(s, "v1", d, pv("/a"), true);
  s := rec(s, "v1", d + 5 * minNs, pv("/b"), false);
  s := rec(s, "v2", d + 70 * minNs, { pv("/a") with device = "mobile" }, true);
  s := rec(s, "v1", d + 80 * minNs, pv("/a"), false);
  s := rec(s, "v3", d + 130 * minNs, pv("/a"), true);
  s := rec(s, "v3", d + 200 * minNs, pv("/c"), true);
  s;
};
let now10 = 10 * dayNs + 23 * hourNs;

suite("FilteredStats", func() {
  suite("prop: dimension", func() {
    test("validation by rule B", func() {
      assert FilteredStats.validate([f("prop:plan", ["x"]), f("prop:size", ["y"])]);
      assert not FilteredStats.validate([f("prop:", ["x"])]);
      assert not FilteredStats.validate([f("prop:a-b", ["x"])]);
      assert not FilteredStats.validate([f("prop:plan", ["x"]), f("prop:plan", ["y"])]);
      assert not FilteredStats.validate([f("prop:plan", [])]);
      assert errOf(FilteredStats.compute(base(), "a", 10, 10, [f("prop:a-b", ["x"])], [], now10, big)) == "invalid filter";
    });

    test("page views have no props, and without a side list a prop filter matches nothing", func() {
      assert run(base(), 10, 10, [f("prop:plan", ["x"])], now10).total == c(0, 0, 0, 0);
    });

    test("a session with a matching event row matches", func() {
      var s = Hits.empty();
      var side = HitProps.empty();
      let d = 10 * dayNs;
      func put(v : Text, t : Int, i : Hits.Input, ns : Bool, props : [(Text, Text)]) {
        let (h, p) = Hits.recordWithProps(s, side, "a", v, t, 10, 10 * 86_400, i, ns, Hits.maxRowsPerDay, props);
        s := h;
        side := p;
      };
      put("v1", d, pv("/a"), true, []);
      put("v1", d + minNs, ev("buy", ""), false, [("plan", "pro")]);
      put("v2", d + 2 * minNs, pv("/a"), true, []);
      put("v2", d + 3 * minNs, ev("buy", ""), false, [("plan", "free")]);
      let go = func(fs : [Types.Filter]) : Types.Count = switch (FilteredStats.computeWithProps(s, side, "a", 10, 10, fs, [], 10, big)) {
        case (#ok r) r.total;
        case (#err _) { assert false; loop {} };
      };
      assert go([]) == c(2, 2, 2, 2);
      assert go([f("prop:plan", ["pro"])]) == c(1, 1, 1, 1);
      assert go([f("prop:plan", ["pro", "free"])]) == c(2, 2, 2, 2);
      assert go([f("prop:plan", ["none"])]) == c(0, 0, 0, 0);
    });
  });

  suite("counting rules", func() {
    test("views, visitors, sessions and bounces without a filter", func() {
      let r = run(base(), 10, 10, [], now10);
      assert r.total == c(6, 4, 3, 3);
      assert r.days == [{ day = 10; views = 6; sessions = 4; visitors = 3; bounces = 3 }];
      assert r.firstDay == ?10 and not r.partial and r.site == "a" and r.from == 10 and r.to == 10;
    });

    test("visitors are counted per day and summed over two days", func() {
      var s = base();
      s := rec(s, "v1", 11 * dayNs, pv("/a"), true);
      s := rec(s, "v1", 11 * dayNs + minNs, pv("/b"), false);
      let r = run(s, 10, 11, [], 11 * dayNs + hourNs);
      assert r.total.visitors == 4 and r.total.sessions == 5 and r.total.views == 8;
      assert r.days.size() == 2 and r.days[1] == { day = 11; views = 2; sessions = 1; visitors = 1; bounces = 0 };
    });

    test("a bounce needs one page view in the whole block, even when a filter keeps one row", func() {
      let r = run(base(), 10, 10, [f("path", ["/b"])], now10);
      // v1 session has 3 page views: /b matches one row, but it is no bounce
      assert r.total == c(1, 1, 1, 0);
      let r2 = run(base(), 10, 10, [f("device", ["mobile"])], now10);
      assert r2.total == c(1, 1, 1, 1);
    });

    test("a row with visitor 0 counts as a view only", func() {
      var s = base();
      s := rec(s, "ghost", 10 * dayNs + 300 * minNs, pv("/a"), false);
      let r = run(s, 10, 10, [], now10);
      assert r.total == c(7, 4, 3, 3);
    });
  });

  suite("filters", func() {
    test("one filter and two filters together", func() {
      assert run(base(), 10, 10, [f("path", ["/a"])], now10).total == c(4, 3, 3, 2);
      assert run(base(), 10, 10, [f("path", ["/a", "/c"])], now10).total == c(5, 4, 3, 3);
      assert run(base(), 10, 10, [f("path", ["/a"]), f("device", ["mobile"])], now10).total == c(1, 1, 1, 1);
      assert run(base(), 10, 10, [f("path", ["/b"]), f("device", ["mobile"])], now10).total == c(0, 0, 0, 0);
    });

    test("keys that a block does not hold match nothing", func() {
      let r = run(base(), 10, 10, [f("path", ["/zzz"])], now10);
      assert r.total == c(0, 0, 0, 0);
      assert r.days.size() == 1 and r.days[0].views == 0;
      assert run(base(), 10, 10, [f("path", ["/zzz", "/c"])], now10).total == c(1, 1, 1, 1);
    });
  });

  suite("event filter", func() {
    func withEvents() : Hits.State {
      var s = Hits.empty();
      let d = 10 * dayNs;
      s := rec(s, "v1", d, pv("/a"), true);
      s := rec(s, "v1", d + minNs, ev("signup", "pro"), false);
      s := rec(s, "v1", d + 2 * minNs, pv("/b"), false);
      s := rec(s, "v2", d + 3 * minNs, pv("/a"), true);
      s := rec(s, "v2", d + 4 * minNs, ev("click", ""), false);
      s := rec(s, "v3", d + 5 * minNs, pv("/a"), true);
      // no session: event row of a visitor never seen (visitor 0)
      s := rec(s, "v9", d + 6 * minNs, ev("signup", "pro"), false);
      s;
    };

    test("by name: the page views of the sessions that hold the event", func() {
      let r = run(withEvents(), 10, 10, [f("event", ["signup"])], now10);
      assert r.total == c(2, 1, 1, 0);
    });

    test("by name:value and by a key that is a value of another name", func() {
      assert run(withEvents(), 10, 10, [f("event", ["signup:pro"])], now10).total == c(2, 1, 1, 0);
      assert run(withEvents(), 10, 10, [f("event", ["signup:free"])], now10).total == c(0, 0, 0, 0);
      assert run(withEvents(), 10, 10, [f("event", ["click:"])], now10).total == c(0, 0, 0, 0);
      assert run(withEvents(), 10, 10, [f("event", ["click"])], now10).total == c(1, 1, 1, 1);
    });

    test("a session without the event is left out, several keys are alternatives", func() {
      let r = run(withEvents(), 10, 10, [f("event", ["signup", "click"])], now10);
      assert r.total == c(3, 2, 2, 1);
    });

    test("a page view row is matched through its session, with another filter", func() {
      let r = run(withEvents(), 10, 10, [f("event", ["signup"]), f("path", ["/b"])], now10);
      assert r.total == c(1, 1, 1, 0);
    });

    test("an event row with visitor 0 never matches", func() {
      var s = Hits.empty();
      s := rec(s, "v9", 10 * dayNs, ev("signup", ""), false);
      s := rec(s, "v1", 10 * dayNs + minNs, pv("/a"), false); // page view with visitor 0
      let r = run(s, 10, 10, [f("event", ["signup"])], now10);
      assert r.total == c(0, 0, 0, 0);
    });
  });

  suite("invalid filters", func() {
    let s = base();
    func e(fs : [Types.Filter]) : Text = errOf(FilteredStats.compute(s, "a", 10, 10, fs, [], now10, big));
    test("unknown dimension, case, twice, no keys and 65 keys", func() {
      assert e([f("countries", ["x"])]) == Errors.invalidFilter;
      assert e([f("Path", ["x"])]) == Errors.invalidFilter;
      assert e([f("path", ["x"]), f("path", ["y"])]) == Errors.invalidFilter;
      assert e([f("path", [])]) == Errors.invalidFilter;
      assert e([f("path", Array.tabulate<Text>(65, func i = Nat.toText(i)))]) == Errors.invalidFilter;
      assert e([f("path", Array.tabulate<Text>(64, func i = Nat.toText(i)))]) == "ok";
      assert e([]) == "ok";
      assert FilteredStats.validate([f("event", ["x"]), f("timeZone", ["UTC"])]);
    });

    test("filters are checked before the row limit", func() {
      assert errOf(FilteredStats.compute(s, "a", 10, 10, [f("x", ["y"])], [], now10, 0)) == Errors.invalidFilter;
    });
  });

  suite("range and limits", func() {
    test("a full block sets partial", func() {
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", 10 * dayNs, pv("/a"), true, 2);
      s := Hits.record(s, "a", "v1", 10 * dayNs + minNs, pv("/a"), false, 2);
      var r = run(s, 10, 10, [], now10);
      assert not r.partial;
      s := Hits.record(s, "a", "v1", 10 * dayNs + 2 * minNs, pv("/a"), false, 2);
      r := run(s, 10, 10, [], now10);
      assert r.partial and r.total.views == 2;
    });

    test("from before firstDay starts at firstDay, to after today stops at today", func() {
      var s = base();
      s := rec(s, "v1", 12 * dayNs, pv("/a"), true);
      let r = run(s, 0, 1000, [], 12 * dayNs + hourNs);
      assert r.firstDay == ?10 and r.from == 0 and r.to == 1000;
      assert r.days.size() == 2 and r.days[0].day == 10 and r.days[1].day == 12;
      assert r.hours.size() == 0; // 3 days
      // to after today: a block of a later day is not read
      let r2 = run(s, 10, 12, [], 11 * dayNs);
      assert r2.days.size() == 1 and r2.days[0].day == 10;
    });

    test("a site without blocks has firstDay null and empty days", func() {
      let r = run(Hits.empty(), 5, 6, [], 6 * dayNs);
      assert r.firstDay == null and r.days.size() == 0 and r.total == c(0, 0, 0, 0);
      assert r.hours.size() == 48;
    });

    test("above the row limit is an error, at the limit it reads", func() {
      let s = base();
      assert errOf(FilteredStats.compute(s, "a", 10, 10, [], [], now10, 5)) == Errors.rangeTooLarge;
      assert errOf(FilteredStats.compute(s, "a", 10, 10, [], [], now10, 6)) == "ok";
      // a range that clamps to nothing reads no row
      assert errOf(FilteredStats.compute(s, "a", 500, 600, [], [], now10, 0)) == "ok";
    });
  });

  suite("hours", func() {
    test("24 rows for one day, 48 for two days, none for three", func() {
      assert run(base(), 10, 10, [], now10).hours.size() == 24;
      assert run(base(), 9, 10, [], now10).hours.size() == 24; // from clamps to firstDay
      let s = rec(base(), "v1", 11 * dayNs, pv("/a"), true);
      let r = run(s, 10, 11, [], 11 * dayNs + hourNs);
      assert r.hours.size() == 48 and r.hours[0].hour == 240 and r.hours[47].hour == 287;
      assert run(s, 10, 12, [], 12 * dayNs).hours.size() == 0;
    });

    test("the hours of a day sum to its day row", func() {
      let r = run(base(), 10, 10, [], now10);
      var v = 0; var se = 0; var u = 0; var b = 0;
      for (h in r.hours.vals()) { v += h.views; se += h.sessions; u += h.visitors; b += h.bounces };
      assert v == 6 and se == 4 and u == 3 and b == 3;
      // v2's bounce at 70 min is in hour 1; v1's session in hour 0; v3's second session in hour 3
      assert r.hours[1].bounces == 1 and r.hours[2].bounces == 1 and r.hours[0].sessions == 1 and r.hours[3].sessions == 1;
      assert r.hours[3].visitors == 0 and r.hours[2].visitors == 1;
      assert r.hours[0].hour == 240;
    });

    test("the last minute of the day counts in hour 23", func() {
      var s = Hits.empty();
      s := rec(s, "v1", 10 * dayNs + 1439 * minNs + 30_000_000_000, pv("/a"), true);
      let r = run(s, 10, 10, [], now10);
      assert r.hours[23].views == 1;
    });
  });

  suite("parity with Stats", func() {
    test("an empty filter list gives the total and days of Stats.compute", func() {
      let site = "a";
      var hits = Hits.empty();
      var st = Store.empty();
      func hit(name : Text, path : Text) : Types.Hit = {
        name; path; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)";
        device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
      };
      func hitOne(v : Text, t : Int, h : Types.Hit) {
        let (n, counted) = Store.recordCounted(st, site, v, t, h, Store.maxVisitorsPerDay);
        st := n;
        let stored = Store.storedHit(st, site, t / dayNs |> Int.abs(_), h);
        let isPv = h.name == Types.pageview;
        let input : Hits.Input = {
          path = stored.path; referrer = stored.referrer; utmSource = stored.utmSource; utmMedium = stored.utmMedium;
          utmCampaign = stored.utmCampaign; ref = stored.ref; device = stored.device; browser = stored.browser;
          os = stored.os; language = stored.language; timeZone = stored.timeZone;
          eventName = if isPv "" else h.name; eventValue = "";
        };
        hits := Hits.record(hits, site, v, t, input, counted.sessions == 1 and isPv, Hits.maxRowsPerDay);
      };
      let d = 20 * dayNs;
      hitOne("v1", d, hit(Types.pageview, "/a"));
      hitOne("v1", d + minNs, hit(Types.pageview, "/b"));
      hitOne("v1", d + 2 * minNs, hit("signup", "/b"));
      hitOne("v2", d + 3 * minNs, hit(Types.pageview, "/a")); // bounce
      hitOne("v3", d + 4 * minNs, hit(Types.pageview, "/a"));
      hitOne("v1", d + 40 * minNs, hit(Types.pageview, "/c")); // second session after the timeout
      hitOne("v4", d + 50 * minNs, hit("signup", "/a")); // event of an unknown visitor
      let d2 = 21 * dayNs;
      hitOne("v1", d2, hit(Types.pageview, "/a"));
      hitOne("v2", d2 + minNs, hit(Types.pageview, "/a"));
      hitOne("v2", d2 + 2 * minNs, hit(Types.pageview, "/b"));
      let now = d2 + 5 * hourNs;
      let r = switch (FilteredStats.compute(hits, site, 20, 21, [], [], now, big)) { case (#ok x) x; case (#err _) { assert false; loop {} } };
      let ds = Store.days(st, site, 20, 21);
      let sx = Stats.compute(site, 20, 21, ds);
      assert r.total == sx.total;
      assert r.days == sx.days;
      assert r.total.sessions > 4 and r.total.bounces > 0;
    });
  });
  suite("durations", func() {
    let d = 10 * dayNs;
    func secs(r : Types.FilteredStats) : [Nat] = Array.map<Types.DurationRow, Nat>(r.durations, func x = x.seconds);

    test("three page views at minutes 1, 3 and 7 give 360 seconds", func() {
      var s = Hits.empty();
      s := rec(s, "v1", d + minNs, pv("/a"), true);
      s := rec(s, "v1", d + 3 * minNs, pv("/a"), false);
      s := rec(s, "v1", d + 7 * minNs, pv("/a"), false);
      assert run(s, 10, 10, [], now10).durations == [{ day = 10; seconds = 360 }];
    });

    test("one page view gives a row with 0", func() {
      let s = rec(Hits.empty(), "v1", d + 5 * minNs, pv("/a"), true);
      assert run(s, 10, 10, [], now10).durations == [{ day = 10; seconds = 0 }];
    });

    test("two sessions of one visitor add up", func() {
      var s = Hits.empty();
      s := rec(s, "v1", d, pv("/a"), true);
      s := rec(s, "v1", d + 2 * minNs, pv("/a"), false);
      s := rec(s, "v1", d + 100 * minNs, pv("/a"), true);
      s := rec(s, "v1", d + 105 * minNs, pv("/a"), false);
      assert secs(run(s, 10, 10, [], now10)) == [420];
    });

    test("a filter keeps matching sessions but the whole block sets first and last", func() {
      var s = Hits.empty();
      s := rec(s, "v1", d, pv("/a"), true);
      s := rec(s, "v1", d + 4 * minNs, pv("/b"), false);
      s := rec(s, "v1", d + 10 * minNs, pv("/c"), false);
      s := rec(s, "v2", d + 20 * minNs, pv("/x"), true);
      s := rec(s, "v2", d + 30 * minNs, pv("/y"), false);
      assert secs(run(s, 10, 10, [f("path", ["/b"])], now10)) == [600];
      assert secs(run(s, 10, 10, [f("path", ["/y"])], now10)) == [600];
      assert secs(run(s, 10, 10, [f("path", ["/b", "/x"])], now10)) == [1200];
      assert secs(run(s, 10, 10, [f("path", ["/zzz"])], now10)) == [0];
    });

    test("an event row does not move the first or last minute", func() {
      var s = Hits.empty();
      s := rec(s, "v1", d + 3 * minNs, pv("/a"), true);
      s := rec(s, "v1", d + 4 * minNs, ev("e", ""), false);
      s := rec(s, "v1", d + 5 * minNs, pv("/a"), false);
      s := rec(s, "v1", d + 9 * minNs, ev("e", ""), false);
      assert secs(run(s, 10, 10, [], now10)) == [120];
    });

    test("rows are ascending, one per day of days, 0 for days without matches", func() {
      var s = base();
      s := rec(s, "v1", 11 * dayNs, pv("/q"), true);
      s := rec(s, "v1", 12 * dayNs, pv("/a"), true);
      s := rec(s, "v1", 12 * dayNs + 2 * minNs, pv("/a"), false);
      let r = run(s, 10, 12, [f("path", ["/a"])], 12 * dayNs + hourNs);
      assert Array.map<Types.DurationRow, Nat>(r.durations, func x = x.day) == Array.map<Types.DayRow, Nat>(r.days, func x = x.day);
      assert r.durations == [{ day = 10; seconds = 4800 }, { day = 11; seconds = 0 }, { day = 12; seconds = 120 }];
    });
  });
});
