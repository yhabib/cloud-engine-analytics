import { suite; test } "mo:test";
import Array "mo:core/Array";
import Int "mo:core/Int";
import Nat "mo:core/Nat";
import FilteredStats "../src/FilteredStats";
import Hits "../src/Hits";
import Stats "../src/Stats";
import Store "../src/Store";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;
let hourNs : Int = 3_600_000_000_000;
let minNs : Int = 60_000_000_000;
let big : Nat = 1_000_000;
let now10 = 10 * dayNs + 23 * hourNs;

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
func row(key : Text, views : Nat, visitors : Nat, sessions : Nat) : Types.Row = { key; views; visitors; sessions };
func page(key : Text, views : Nat, sessions : Nat, exits : Nat, bounces : Nat) : Types.PageRow = { key; views; sessions; exits; bounces };
func evRow(name : Text, count : Nat, visitors : Nat) : Types.EventRow = { name; count; visitors };

// Day 10:
//  v1 (session 1): /a /b signup:pro /a          (3 page views, exit /a)
//  v2 (mobile):    /a                           (bounce, exit /a)
//  v3: /c (bounce, exit /c), then a second session /a (bounce, exit /a)
//  v4: /b then signup                           (bounce, exit /b)
//  ghost: a page view with no session, and a click event with no session
func scenario() : Hits.State {
  var s = Hits.empty();
  let d = 10 * dayNs;
  s := rec(s, "v1", d, pv("/a"), true);
  s := rec(s, "v1", d + minNs, pv("/b"), false);
  s := rec(s, "v1", d + 2 * minNs, ev("signup", "pro"), false);
  s := rec(s, "v1", d + 3 * minNs, pv("/a"), false);
  s := rec(s, "v2", d + 4 * minNs, { pv("/a") with device = "mobile" }, true);
  s := rec(s, "v3", d + 5 * minNs, pv("/c"), true);
  s := rec(s, "v3", d + 6 * minNs, pv("/a"), true);
  s := rec(s, "v4", d + 7 * minNs, pv("/b"), true);
  s := rec(s, "v4", d + 8 * minNs, ev("signup", ""), false);
  s := rec(s, "ghost", d + 9 * minNs, pv("/a"), false);
  s := rec(s, "ghost", d + 10 * minNs, ev("click", ""), false);
  s;
};

func pad(i : Nat) : Text = (if (i < 10) "00" else if (i < 100) "0" else "") # Nat.toText(i);

suite("FilteredStats lists", func() {
  suite("counting rules", func() {
    test("a dimension list counts views, summed visitors and sessions on the first page view", func() {
      let r = run(scenario(), 10, 10, [], now10);
      assert r.total == { views = 8; sessions = 5; visitors = 4; bounces = 4 };
      assert r.paths == [row("/a", 5, 3, 3), row("/b", 2, 2, 1), row("/c", 1, 1, 1)];
      assert r.devices == [row("desktop", 7, 3, 4), row("mobile", 1, 1, 1)];
      assert r.browsers == [row("firefox", 8, 4, 5)];
      assert r.referrers == [row("(none)", 8, 4, 5)];
      assert r.timeZones == [row("UTC", 8, 4, 5)];
    });

    test("visitors are summed over the days and merged by key", func() {
      var s = scenario();
      s := rec(s, "v1", 11 * dayNs, pv("/a"), true);
      s := rec(s, "v1", 11 * dayNs + minNs, pv("/d"), false);
      let r = run(s, 10, 11, [], 11 * dayNs + hourNs);
      assert r.paths[0] == row("/a", 6, 4, 4);
      assert r.paths[1] == row("/b", 2, 2, 1);
      assert r.paths.size() == 4;
      // /d is seen on day 11 only, in the session whose first page view is /a
      assert r.paths[3] == row("/d", 1, 1, 0);
    });

    test("events: count with name, visitors of the rows, the row of a visitor 0 counts no visitor", func() {
      let r = run(scenario(), 10, 10, [], now10);
      assert r.events == [evRow("signup", 2, 2), evRow("click", 1, 0)];
    });

    test("pages: exits on the last page view of the whole block, bounces on the single one", func() {
      let r = run(scenario(), 10, 10, [], now10);
      assert r.pages == [page("/a", 5, 3, 3, 2), page("/b", 2, 1, 1, 1), page("/c", 1, 1, 1, 1)];
      assert r.exitPages == [page("/a", 5, 3, 3, 2), page("/b", 2, 1, 1, 1), page("/c", 1, 1, 1, 1)];
    });

    test("exitPages keeps only the pages with exits", func() {
      var s = scenario();
      // v5 views /d then /a: /d is no exit
      s := rec(s, "v5", 10 * dayNs + 20 * minNs, pv("/d"), true);
      s := rec(s, "v5", 10 * dayNs + 21 * minNs, pv("/a"), false);
      let r = run(s, 10, 10, [], now10);
      assert r.pages.size() == 4;
      assert r.pages[3] == page("/d", 1, 1, 0, 0);
      assert r.exitPages.size() == 3;
      assert r.exitPages[0] == page("/a", 6, 3, 4, 2);
    });
  });

  suite("cut and order", func() {
    func many() : Hits.State {
      var s = Hits.empty();
      let d = 10 * dayNs;
      var i = 0;
      while (i < 120) {
        s := rec(s, "v" # Nat.toText(i), d + i * minNs, { pv("/p" # pad(i)) with referrer = "r" # pad(i) }, true);
        s := rec(s, "v" # Nat.toText(i), d + i * minNs + 1, ev("e" # pad(i), ""), false);
        i += 1;
      };
      for (k in [1, 2, 3].vals()) {
        s := rec(s, "z" # Nat.toText(k), d + 1000 * minNs + k, { pv("/z") with referrer = "rz" }, true);
        s := rec(s, "z" # Nat.toText(k), d + 1000 * minNs + 10 + k, ev("ez", ""), false);
      };
      s;
    };

    test("each list is cut to 100 rows: views descending, then key ascending", func() {
      let r = run(many(), 10, 10, [], now10);
      assert r.paths.size() == Stats.maxRows and r.referrers.size() == Stats.maxRows;
      assert r.paths[0] == row("/z", 3, 3, 3);
      assert r.paths[1].key == "/p000" and r.paths[99].key == "/p098";
      assert r.referrers[0].key == "rz" and r.referrers[99].key == "r098";
      assert r.devices == [row("desktop", 123, 123, 123)];
      assert r.events.size() == Stats.maxRows;
      assert r.events[0] == evRow("ez", 3, 3);
      assert r.events[1] == evRow("e000", 1, 1);
      assert r.events[99].name == "e098";
      assert r.pages.size() == Stats.maxRows and r.pages[0].key == "/z";
      assert r.exitPages.size() == Stats.maxRows;
      assert r.exitPages[0] == page("/z", 3, 3, 3, 3);
      assert r.exitPages[1].key == "/p000";
    });

    test("exitPages sorts by exits, then by key", func() {
      var s = scenario();
      // three more exits on /b: 4 against the 3 of /a; /a and /c tie below it only by exits
      s := rec(s, "v6", 10 * dayNs + 30 * minNs, pv("/b"), true);
      s := rec(s, "v7", 10 * dayNs + 31 * minNs, pv("/b"), true);
      s := rec(s, "v8", 10 * dayNs + 32 * minNs, pv("/b"), true);
      let r = run(s, 10, 10, [], now10);
      assert r.exitPages[0].key == "/b" and r.exitPages[0].exits == 4;
      assert r.exitPages[1].key == "/a" and r.exitPages[2].key == "/c";
      // equal exits: by key
      var t = scenario();
      t := rec(t, "v6", 10 * dayNs + 30 * minNs, pv("/c"), true);
      t := rec(t, "v7", 10 * dayNs + 31 * minNs, pv("/c"), true);
      let r2 = run(t, 10, 10, [], now10);
      assert r2.exitPages[0].key == "/a" and r2.exitPages[0].exits == 3 and r2.exitPages[1].key == "/c" and r2.exitPages[1].exits == 3;
    });
  });

  suite("under filters", func() {
    test("two filters: path and device", func() {
      let r = run(scenario(), 10, 10, [f("path", ["/a"]), f("device", ["desktop"])], now10);
      assert r.total == { views = 4; sessions = 2; visitors = 2; bounces = 1 };
      assert r.paths == [row("/a", 4, 2, 2)];
      assert r.devices == [row("desktop", 4, 2, 2)];
      assert r.pages == [page("/a", 4, 2, 2, 1)];
      assert r.exitPages == [page("/a", 4, 2, 2, 1)];
      // the event rows hold the path "/": no event row matches
      assert r.events == [];
    });

    test("a filter on the last page view decides the exits", func() {
      let r = run(scenario(), 10, 10, [f("path", ["/b"])], now10);
      // v1: /b is not its last page view; v4: it is
      assert r.pages == [page("/b", 2, 2, 1, 1)];
      assert r.exitPages == [page("/b", 2, 2, 1, 1)];
      assert r.paths == [row("/b", 2, 2, 2)];
    });

    test("the device filter keeps the mobile page view", func() {
      let r = run(scenario(), 10, 10, [f("device", ["mobile"])], now10);
      assert r.paths == [row("/a", 1, 1, 1)];
      assert r.pages == [page("/a", 1, 1, 1, 1)];
      assert r.events == [];
    });

    test("the event filter: the sessions that hold the event, page views and events of them", func() {
      let r = run(scenario(), 10, 10, [f("event", ["signup"])], now10);
      assert r.total == { views = 4; sessions = 2; visitors = 2; bounces = 1 };
      assert r.paths == [row("/a", 2, 1, 1), row("/b", 2, 2, 1)];
      assert r.events == [evRow("signup", 2, 2)];
      assert r.pages == [page("/a", 2, 1, 1, 0), page("/b", 2, 1, 1, 1)];
      assert r.exitPages == [page("/a", 2, 1, 1, 0), page("/b", 2, 1, 1, 1)];
      let r2 = run(scenario(), 10, 10, [f("event", ["signup:pro"])], now10);
      assert r2.paths == [row("/a", 2, 1, 1), row("/b", 1, 1, 0)];
      assert r2.events == [evRow("signup", 1, 1)];
      // an event of a visitor without session matches nothing
      let r3 = run(scenario(), 10, 10, [f("event", ["click"])], now10);
      assert r3.paths == [] and r3.events == [] and r3.pages == [];
    });

    test("the event filter together with a path filter", func() {
      let r = run(scenario(), 10, 10, [f("event", ["signup"]), f("path", ["/b"])], now10);
      assert r.total == { views = 2; sessions = 2; visitors = 2; bounces = 1 };
      assert r.paths == [row("/b", 2, 2, 2)];
      assert r.pages == [page("/b", 2, 2, 1, 1)];
    });
  });

  suite("parity with Stats", func() {
    test("an empty filter list gives the lists of Stats.compute", func() {
      let site = "a";
      var hits = Hits.empty();
      var st = Store.empty();
      func hit(name : Text, path : Text, n : Nat) : Types.Hit = {
        name; path;
        referrer = if (n % 3 == 0) "(none)" else "ref" # Nat.toText(n % 3);
        utmSource = if (n % 2 == 0) "(none)" else "s";
        utmMedium = "(none)"; utmCampaign = if (n % 4 == 0) "c1" else "(none)"; ref = "(none)";
        device = if (n % 2 == 0) "desktop" else "mobile";
        browser = if (n % 5 == 0) "chrome" else "firefox";
        os = "linux"; language = if (n % 3 == 0) "fr" else "en"; timeZone = "UTC";
      };
      var counter = 0;
      func hitOne(v : Text, t : Int, name : Text, path : Text) {
        counter += 1;
        let h = hit(name, path, counter);
        let (n, counted) = Store.recordCounted(st, site, v, t, h, Store.maxVisitorsPerDay);
        st := n;
        let stored = Store.storedHit(st, site, Int.abs(t / dayNs), h);
        let isPv = name == Types.pageview;
        let input : Hits.Input = {
          path = stored.path; referrer = stored.referrer; utmSource = stored.utmSource; utmMedium = stored.utmMedium;
          utmCampaign = stored.utmCampaign; ref = stored.ref; device = stored.device; browser = stored.browser;
          os = stored.os; language = stored.language; timeZone = stored.timeZone;
          eventName = if isPv "" else stored.name; eventValue = "";
        };
        hits := Hits.record(hits, site, v, t, input, counted.sessions == 1 and isPv, Hits.maxRowsPerDay);
      };
      let pg = Types.pageview;
      let d = 20 * dayNs;
      hitOne("v1", d, pg, "/a");
      hitOne("v1", d + minNs, pg, "/b");
      hitOne("v1", d + 2 * minNs, "signup", "/b");
      hitOne("v2", d + 3 * minNs, pg, "/a");
      hitOne("v3", d + 4 * minNs, pg, "/a");
      hitOne("v3", d + 5 * minNs, "click", "/a");
      hitOne("v1", d + 40 * minNs, pg, "/c");
      hitOne("v1", d + 41 * minNs, pg, "/a");
      hitOne("v4", d + 50 * minNs, "signup", "/a");
      let d2 = 21 * dayNs;
      hitOne("v1", d2, pg, "/a");
      hitOne("v2", d2 + minNs, pg, "/a");
      hitOne("v2", d2 + 2 * minNs, pg, "/b");
      hitOne("v2", d2 + 3 * minNs, "signup", "/b");
      hitOne("v5", d2 + 4 * minNs, pg, "/c");
      let now = d2 + 5 * hourNs;
      let r = switch (FilteredStats.compute(hits, site, 20, 21, [], [], now, big)) { case (#ok x) x; case (#err _) { assert false; loop {} } };
      let sx = Stats.compute(site, 20, 21, Store.days(st, site, 20, 21));
      assert r.total == sx.total;
      assert r.days == sx.days;
      assert r.paths == sx.paths;
      assert r.referrers == sx.referrers;
      assert r.utmSources == sx.utmSources;
      assert r.utmMediums == sx.utmMediums;
      assert r.utmCampaigns == sx.utmCampaigns;
      assert r.refs == sx.refs;
      assert r.devices == sx.devices;
      assert r.browsers == sx.browsers;
      assert r.oses == sx.oses;
      assert r.languages == sx.languages;
      assert r.timeZones == sx.timeZones;
      assert r.events == sx.events;
      assert r.pages == sx.pages;
      assert r.exitPages == sx.exitPages;
      assert r.pages.size() == 3 and r.events.size() == 2 and r.referrers.size() > 1;
    });
  });
});
