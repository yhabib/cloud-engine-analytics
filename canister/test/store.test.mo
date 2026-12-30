// @testmode wasi
import { suite; test } "mo:test";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Store "../src/Store";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;
let minNs : Int = 60_000_000_000;

func hit(path : Text) : Types.Hit = {
  name = Types.pageview; path; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};
func event(name : Text) : Types.Hit = { hit("/") with name };

func record(s : Store.State, site : Text, v : Text, t : Int, h : Types.Hit) : Store.State = Store.recordCounted(s, site, v, t, h, Store.maxVisitorsPerDay).0;
func recordCap(s : Store.State, site : Text, v : Text, t : Int, h : Types.Hit, cap : Nat) : Store.State = Store.recordCounted(s, site, v, t, h, cap).0;

func day(s : Store.State, site : Text, d : Nat) : Types.Day {
  let r = Store.days(s, site, d, d);
  assert r.size() == 1;
  r[0].1;
};
func cnt(m : PureMap.Map<Text, Types.KeyCount>, k : Text) : Types.KeyCount {
  switch (PureMap.get(m, Text.compare, k)) { case (?c) c; case null { assert false; { views = 0; sessions = 0; visitors = 0 } } };
};
func eq(c : { views : Nat; sessions : Nat; visitors : Nat }, v : Nat, s : Nat, u : Nat) : Bool = c.views == v and c.sessions == s and c.visitors == u;
func nums(x : [(Nat, Types.Day)]) : [Nat] = Array.map<(Nat, Types.Day), Nat>(x, func(a) = a.0);
// The session state of all sites in one.
func all(s : Store.State) : Store.Session {
  var last = PureMap.empty<Text, Int>();
  var lastPath = PureMap.empty<Text, Text>();
  var seen = PureSet.empty<Text>();
  var bouncing = PureSet.empty<Text>();
  for (x in PureMap.values(s.sessions)) {
    for ((k, v) in PureMap.entries(x.last)) last := PureMap.add(last, Text.compare, k, v);
    for ((k, v) in PureMap.entries(x.lastPath)) lastPath := PureMap.add(lastPath, Text.compare, k, v);
    seen := PureSet.union(seen, x.seen, Text.compare);
    bouncing := PureSet.union(bouncing, x.bouncing, Text.compare);
  };
  { last; lastPath; seen; bouncing };
};
func hasSeenPrefix(st : Store.State, p : Text) : Bool {
  for (e in PureSet.values(all(st).seen)) { if (Text.startsWith(e, #text p)) return true };
  false;
};

// shared by the tests of the first suite section, which run in source order
var s = Store.empty();

suite("Store", func() {
  test("a first view counts once in the total and in every dimension", func() {
    s := record(Store.empty(), "a", "v1", 0, hit("/x"));
    assert eq(day(s, "a", 0).total, 1, 1, 1);
    assert eq(cnt(day(s, "a", 0).path, "/x"), 1, 1, 1);
    assert eq(cnt(day(s, "a", 0).timeZone, "UTC"), 1, 1, 1);
    assert eq(cnt(day(s, "a", 0).referrer, "(none)"), 1, 1, 1);
  });

  test("a view 10 minutes later stays in the same session", func() {
    s := record(s, "a", "v1", 10 * minNs, hit("/x"));
    assert eq(day(s, "a", 0).total, 2, 1, 1);
    assert eq(cnt(day(s, "a", 0).path, "/x"), 2, 1, 1);
  });

  test("a view 31 minutes after the last one starts a new session of the same visitor", func() {
    s := record(s, "a", "v1", 41 * minNs, hit("/x"));
    assert eq(day(s, "a", 0).total, 3, 2, 1);
    assert eq(cnt(day(s, "a", 0).path, "/x"), 3, 2, 1);
  });

  test("a view exactly at the timeout counts as a new session", func() {
    s := record(s, "a", "v1", 71 * minNs, hit("/x"));
    assert eq(day(s, "a", 0).total, 4, 3, 1);
  });

  test("the same visitor on a new path is a new visitor for that path only", func() {
    s := record(s, "a", "v1", 72 * minNs, hit("/y"));
    assert eq(day(s, "a", 0).total, 5, 3, 1);
    assert eq(cnt(day(s, "a", 0).path, "/y"), 1, 0, 1);
    assert eq(cnt(day(s, "a", 0).device, "desktop"), 5, 3, 1);
  });

  test("another visitor adds a session and a visitor", func() {
    s := record(s, "a", "v2", 73 * minNs, hit("/x"));
    assert eq(day(s, "a", 0).total, 6, 4, 2);
    assert eq(cnt(day(s, "a", 0).path, "/x"), 5, 4, 2);
  });

  test("two sites are counted apart", func() {
    s := record(s, "b", "v1", 73 * minNs, hit("/x"));
    assert eq(day(s, "b", 0).total, 1, 1, 1);
    assert eq(day(s, "a", 0).total, 6, 4, 2);
    assert Store.days(s, "zz", 0, 10).size() == 0;
  });

  test("counted.seconds is the whole seconds since the previous page view of a session", func() {
    let c0 = Store.recordCounted(Store.empty(), "a", "v", 5 * dayNs / 1000 + 900_000_000, hit("/"), Store.maxVisitorsPerDay);
    assert c0.1.seconds == 0;
    let t1 : Int = 5 * dayNs / 1000 + 900_000_000 + 1_200_000_000; // 0.9s -> 2.1s: 2 whole seconds
    let c1 = Store.recordCounted(c0.0, "a", "v", t1, hit("/"), Store.maxVisitorsPerDay);
    assert c1.1.seconds == 2;
    let c2 = Store.recordCounted(c1.0, "a", "v", t1 + Store.sessionTimeoutNs, hit("/"), Store.maxVisitorsPerDay);
    assert c2.1.seconds == 0 and c2.1.sessions == 1;
  });

  // custom events: views always count; visitors count once per visitor, name and day,
  // only when the visitor already sent a page view to this site today.
  test("custom events count views always and visitors only after a page view today", func() {
    let before = day(s, "a", 0).total;
    let (s1, evCounted) = Store.recordCounted(s, "a", "v1", 80 * minNs, event("signup"), Store.maxVisitorsPerDay);
    assert evCounted == { views = 0; sessions = 0; visitors = 0; bounceAdded = false; bounceRemovedFrom = null; seconds = 0 };
    s := record(s1, "a", "v1", 81 * minNs, event("signup"));
    s := record(s, "a", "v2", 81 * minNs + 1, event("signup"));
    // v9 has no page view today: adds a view, not a visitor, and does not enter `last` or `seen`
    s := record(s, "a", "v9", 82 * minNs, event("buy"));
    assert day(s, "a", 0).total == before;
    assert eq(cnt(day(s, "a", 0).events, "signup"), 3, 0, 2);
    assert eq(cnt(day(s, "a", 0).events, "buy"), 1, 0, 0);
    assert PureMap.get(all(s).last, Text.compare, "a\nv9") == null;
    // events leave the session state alone: v9 is still new on first page view
    s := record(s, "a", "v9", 83 * minNs, hit("/x"));
    assert eq(day(s, "a", 0).total, before.views + 1, before.sessions + 1, before.visitors + 1);
    // now v9 has a page view today, so a new "buy" event counts v9 as a visitor once
    s := record(s, "a", "v9", 84 * minNs, event("buy"));
    s := record(s, "a", "v9", 85 * minNs, event("buy"));
    assert eq(cnt(day(s, "a", 0).events, "buy"), 3, 0, 1);
  });

  test("utm medium, utm campaign and ref count views, sessions and visitors like the other dimensions", func() {
    var u = Store.empty();
    let h = { hit("/") with utmMedium = "email"; utmCampaign = "launch"; ref = "hn" };
    u := record(u, "a", "v", 0, h);
    u := record(u, "a", "v", minNs, h);
    let d = day(u, "a", 0);
    assert eq(cnt(d.utmMedium, "email"), 2, 1, 1);
    assert eq(cnt(d.utmCampaign, "launch"), 2, 1, 1);
    assert eq(cnt(d.ref, "hn"), 2, 1, 1);
  });

  test("1001 distinct ref values leave 1000 keys with the last one under (other)", func() {
    var u = Store.empty();
    for (i in Nat.range(0, Store.maxKeys + 1)) {
      u := record(u, "a", "v", 0, { hit("/") with ref = "r" # Nat.toText(i) });
    };
    let d = day(u, "a", 0);
    assert PureMap.size(d.ref) == Store.maxKeys + 1;
    assert eq(cnt(d.ref, "(other)"), 1, 0, 1);
    assert PureMap.get(d.ref, Text.compare, "r" # Nat.toText(Store.maxKeys)) == null;
  });

  suite("(other) cap", func() {
    var c = Store.empty();
    var e = Store.empty();

    test("paths beyond the key limit are counted under (other)", func() {
      for (i in Nat.range(0, Store.maxKeys + 1)) {
        c := record(c, "a", "v", 0, hit("/p" # Nat.toText(i)));
      };
      let cd = day(c, "a", 0);
      assert PureMap.size(cd.path) == Store.maxKeys + 1;
      assert eq(cnt(cd.path, "(other)"), 1, 0, 1);
      assert PureMap.get(cd.path, Text.compare, "/p" # Nat.toText(Store.maxKeys)) == null;
    });

    test("an existing key still counts on its own after the cap is reached", func() {
      c := record(c, "a", "v", 0, hit("/p0"));
      assert PureMap.size(day(c, "a", 0).path) == Store.maxKeys + 1;
      assert cnt(day(c, "a", 0).path, "/p0").views == 2;
    });

    test("another visitor of an overflow path adds to (other) through the stored key", func() {
      c := record(c, "a", "w", 0, hit("/zzz"));
      assert eq(cnt(day(c, "a", 0).path, "(other)"), 2, 1, 2);
    });

    test("events are capped as well, including visitor counting on (other)", func() {
      e := record(Store.empty(), "a", "v", 0, hit("/"));
      for (i in Nat.range(0, Store.maxKeys + 1)) { e := record(e, "a", "v", 0, event("e" # Nat.toText(i))) };
      assert PureMap.size(day(e, "a", 0).events) == Store.maxKeys + 1;
      assert eq(cnt(day(e, "a", 0).events, "(other)"), 1, 0, 1);
    });

    test("the same visitor sending another overflow event adds a view, not a second visitor", func() {
      e := record(e, "a", "v", 0, event("overflow2"));
      assert eq(cnt(day(e, "a", 0).events, "(other)"), 2, 0, 1);
    });

    test("another visitor with a page view sending an overflow event adds both view and visitor", func() {
      e := record(e, "a", "w", 0, hit("/"));
      e := record(e, "a", "w", 0, event("overflow3"));
      assert eq(cnt(day(e, "a", 0).events, "(other)"), 3, 0, 2);
    });
  });

  suite("new day", func() {
    var n = Store.empty();

    test("the first view of a day sets the day and the session state", func() {
      n := record(Store.empty(), "a", "v", 5 * dayNs, hit("/"));
      assert n.day == 5;
      assert PureMap.size(all(n).last) == 1;
      assert not PureSet.isEmpty(all(n).seen);
      n := record(n, "a", "v", 5 * dayNs + 5, hit("/"));
      assert eq(day(n, "a", 5).total, 2, 1, 1);
    });

    test("a new day clears the session state", func() {
      n := record(n, "a", "v", 6 * dayNs + 5, hit("/"));
      assert n.day == 6;
      assert PureMap.size(all(n).last) == 1;
      assert eq(day(n, "a", 6).total, 1, 1, 1); // new session and new visitor on the new day
      assert eq(day(n, "a", 5).total, 2, 1, 1);
    });

    test("a clock that goes back is recorded into the earlier day and keeps the session state", func() {
      n := record(n, "a", "v", 5 * dayNs + 10, hit("/"));
      assert n.day == 6;
      assert day(n, "a", 5).total.views == 3;
    });
  });

  test("prune at the retention edge drops older days and empty sites", func() {
    let today = 1000;
    var p = Store.empty();
    p := record(p, "a", "v", (today - 396 : Nat) * dayNs, hit("/"));
    p := record(p, "a", "v", (today - 395 : Nat) * dayNs, hit("/"));
    p := record(p, "b", "v", (today - 400 : Nat) * dayNs, hit("/"));
    // recording older days does not roll the session day backwards
    let pr = Store.prune(p, today);
    assert Store.days(pr, "a", 0, 2000).size() == 1;
    assert Store.days(pr, "a", 0, 2000)[0].0 == today - 395;
    assert PureMap.get(pr.sites, Text.compare, "b") == null;
  });

  test("recording on a new day prunes days past the retention", func() {
    var q = record(Store.empty(), "a", "v", 100 * dayNs, hit("/"));
    q := record(q, "a", "v", 101 * dayNs, hit("/"));
    q := record(q, "a", "v", (100 + 395) * dayNs, hit("/"));
    assert Store.days(q, "a", 0, 10_000).size() == 3;
    assert Store.days(q, "a", 100, 100).size() == 1; // 100 + 396 > 495
    q := record(q, "a", "v", (100 + 396) * dayNs, hit("/"));
    assert Store.days(q, "a", 100, 100).size() == 0;
    assert Store.days(q, "a", 101, 101).size() == 1;
    q := record(q, "c", "v", (101 + 396) * dayNs, hit("/"));
    assert Store.days(q, "a", 101, 101).size() == 0;
    assert PureMap.get(q.sites, Text.compare, "a") != null;
  });

  test("days returns the stored days inside the inclusive range", func() {
    var r = Store.empty();
    for (d in [3, 5, 7].vals()) { r := record(r, "a", "v", d * dayNs, hit("/")) };
    assert nums(Store.days(r, "a", 0, 100)) == [3, 5, 7];
    assert nums(Store.days(r, "a", 3, 5)) == [3, 5];
    assert nums(Store.days(r, "a", 4, 6)) == [5];
    assert nums(Store.days(r, "a", 7, 7)) == [7];
    assert nums(Store.days(r, "a", 8, 100)) == [];
    assert nums(Store.days(r, "a", 7, 3)) == [];
  });

  suite("splitV5", func() {
    // The state as v0.2.2 stored it: the same keys in one map for all sites.
    func v5(s : Store.State) : Store.StateV5 = { all(s) with sites = s.sites; day = s.day };
    func same(x : Store.State, y : Store.State) : Bool {
      if (PureMap.size(x.sessions) != PureMap.size(y.sessions)) return false;
      for ((site, a) in PureMap.entries(x.sessions)) {
        let b = Store.session(y, site);
        if (not PureMap.equal(a.last, b.last, Text.compare, func(i : Int, j : Int) : Bool = i == j)) return false;
        if (not PureMap.equal(a.lastPath, b.lastPath, Text.compare, Text.equal)) return false;
        if (not PureSet.equal(a.seen, b.seen, Text.compare)) return false;
        if (not PureSet.equal(a.bouncing, b.bouncing, Text.compare)) return false;
      };
      x.day == y.day and x.sites == y.sites;
    };
    var st = Store.empty();
    for (site in ["shop", "shop2", "shop-2", "a"].vals()) {
      for (i in Nat.range(0, 30)) st := record(st, site, "v" # Nat.toText(i), 5 * dayNs + i, hit("/p" # Nat.toText(i % 4)));
      // Every third visitor has a second page view, so it is not in `bouncing`.
      for (i in Nat.range(0, 30)) if (i % 3 == 0) st := record(st, site, "v" # Nat.toText(i), 5 * dayNs + minNs, hit("/q"));
      st := record(st, site, "v1", 5 * dayNs + minNs, event("signup"));
    };

    test("the session state of each site is the same after the move, and the old maps are empty", func() {
      let (old, sessions) = Store.splitV5(v5(st), Store.emptySessions());
      assert PureMap.isEmpty(old.last) and PureMap.isEmpty(old.lastPath) and PureSet.isEmpty(old.seen) and PureSet.isEmpty(old.bouncing);
      assert same({ sites = old.sites; day = old.day; sessions }, st);
    });

    test("a second split changes nothing", func() {
      let (old, sessions) = Store.splitV5(v5(st), Store.emptySessions());
      let (old2, sessions2) = Store.splitV5(old, sessions);
      assert old2 == old;
      assert same({ sites = old2.sites; day = old2.day; sessions = sessions2 }, st);
    });

    test("a visitor continues the session after the move, in each site", func() {
      let (old, sessions) = Store.splitV5(v5(st), Store.emptySessions());
      var after : Store.State = { sites = old.sites; day = old.day; sessions };
      for (site in ["shop", "shop2", "shop-2", "a"].vals()) {
        let (next, c) = Store.recordCounted(after, site, "v2", 5 * dayNs + 2 * minNs, hit("/p2"), Store.maxVisitorsPerDay);
        assert c.views == 1 and c.sessions == 0 and c.visitors == 0 and c.bounceRemovedFrom == ?(5 * dayNs + 2);
        after := next;
      };
    });

    test("a state with no sessions stays empty", func() {
      let (old, sessions) = Store.splitV5(Store.emptyV5(), Store.emptySessions());
      assert PureMap.isEmpty(sessions) and old == Store.emptyV5();
    });
  });

  suite("deleteSite", func() {
    var dl = Store.empty();

    test("removes only the site and its visitors", func() {
      dl := record(Store.empty(), "a", "v", 0, hit("/"));
      dl := record(dl, "ab", "v", 0, hit("/"));
      dl := record(dl, "b", "v", 0, hit("/"));
      dl := Store.deleteSite(dl, "a");
      assert Store.days(dl, "a", 0, 10).size() == 0;
      assert Store.days(dl, "ab", 0, 10).size() == 1;
      assert Store.days(dl, "b", 0, 10).size() == 1;
      assert PureMap.size(all(dl).last) == 2;
      assert PureMap.get(all(dl).last, Text.compare, "a\nv") == null;
    });

    test("a re-added visitor is new again", func() {
      dl := record(dl, "a", "v", 1, hit("/"));
      assert eq(day(dl, "a", 0).total, 1, 1, 1);
      assert Store.deleteSite(dl, "nope").day == dl.day;
    });
  });

  test("oldestDay is the first day inside the retention window", func() {
    assert Store.oldestDay(0) == 0;
    assert Store.oldestDay(394) == 0;
    assert Store.oldestDay(395) == 0;
    assert Store.oldestDay(396) == 1;
    assert Store.oldestDay(1000) == 605;
  });

  suite("visitor cap per site and day", func() {
    var k = Store.empty();
    var lastSize = 0;
    var seenSize = 0;
    var seenBeforeEv = 0;

    test("the cap is 100000 visitors a day", func() {
      assert Store.maxVisitorsPerDay == 100_000;
    });

    test("visitors up to the cap are counted", func() {
      k := recordCap(Store.empty(), "a", "v1", 0, hit("/x"), 2);
      k := recordCap(k, "a", "v2", 1 * minNs, hit("/x"), 2);
      assert eq(day(k, "a", 0).total, 2, 2, 2);
      lastSize := PureMap.size(all(k).last);
      seenSize := PureSet.size(all(k).seen);
    });

    test("a visitor over the cap adds views but no visitor and no session state", func() {
      for (i in Nat.range(0, 2)) {
        k := recordCap(k, "a", "v3", (2 + i) * minNs, hit("/z"), 2);
        assert eq(day(k, "a", 0).total, 3 + i, 2, 2);
        assert eq(cnt(day(k, "a", 0).path, "/z"), 1 + i, 0, 0);
        assert eq(cnt(day(k, "a", 0).path, "/x"), 2, 2, 2);
        assert eq(cnt(day(k, "a", 0).device, "desktop"), 3 + i, 2, 2);
        assert eq(cnt(day(k, "a", 0).timeZone, "UTC"), 3 + i, 2, 2);
        assert eq(cnt(day(k, "a", 0).referrer, "(none)"), 3 + i, 2, 2);
        assert PureMap.get(all(k).last, Text.compare, "a\nv3") == null;
        assert not hasSeenPrefix(k, "a\nv3\n");
        assert PureMap.size(all(k).last) == lastSize;
        assert PureSet.size(all(k).seen) == seenSize;
      };
    });

    test("a visitor under the cap keeps getting sessions and path visitors", func() {
      k := recordCap(k, "a", "v1", 40 * minNs, hit("/x"), 2);
      assert eq(day(k, "a", 0).total, 5, 3, 2);
      k := recordCap(k, "a", "v1", 41 * minNs, hit("/y"), 2);
      assert eq(day(k, "a", 0).total, 6, 3, 2);
      assert eq(cnt(day(k, "a", 0).path, "/y"), 1, 0, 1);
    });

    test("the cap is per site", func() {
      k := recordCap(k, "b", "v3", 42 * minNs, hit("/x"), 2);
      assert eq(day(k, "b", 0).total, 1, 1, 1);
    });

    test("custom events from a capped visitor count a view but not a visitor", func() {
      seenBeforeEv := PureSet.size(all(k).seen);
      k := recordCap(k, "a", "v3", 43 * minNs, event("signup"), 2);
      assert eq(cnt(day(k, "a", 0).events, "signup"), 1, 0, 0);
      assert PureSet.size(all(k).seen) == seenBeforeEv;
    });

    test("a custom event from a visitor under the cap counts as a visitor", func() {
      k := recordCap(k, "a", "v1", 44 * minNs, event("signup"), 2);
      assert eq(cnt(day(k, "a", 0).events, "signup"), 2, 0, 1);
    });

    test("on the next day a capped visitor is new again and events count after a page view", func() {
      k := recordCap(k, "a", "v3", dayNs + minNs, hit("/z"), 2);
      assert eq(day(k, "a", 1).total, 1, 1, 1);
      assert PureMap.get(all(k).last, Text.compare, "a\nv3") != null;
      k := recordCap(k, "a", "v1", dayNs + 2 * minNs, hit("/x"), 2);
      k := recordCap(k, "a", "v1", dayNs + 3 * minNs, event("signup"), 2);
      assert eq(cnt(day(k, "a", 1).events, "signup"), 1, 0, 1);
    });
  });

  test("a full seen set still counts views, sessions and the visitors of the day, but no visitors of a new key", func() {
    var f = record(Store.empty(), "a", "v1", 0, hit("/x"));
    let x = Store.session(f, "a");
    // The size field alone says how full the set is.
    f := Store.withSession(f, "a", { x with seen = { x.seen with size = Store.maxSeenPerDay } });
    f := record(f, "a", "v1", 1 * minNs, hit("/x")); // a pair that is in the set
    f := record(f, "a", "v1", 2 * minNs, hit("/y"));
    f := record(f, "a", "v1", 3 * minNs, event("signup"));
    assert PureSet.size(Store.session(f, "a").seen) == Store.maxSeenPerDay;
    f := record(f, "a", "v2", 4 * minNs, hit("/x"));
    let d = day(f, "a", 0);
    assert eq(d.total, 4, 2, 2);
    assert eq(cnt(d.path, "/x"), 3, 2, 1);
    assert eq(cnt(d.path, "/y"), 1, 0, 0);
    assert eq(cnt(d.events, "signup"), 1, 0, 0);
    // Only the total of v2 is a new entry, and v2 is not counted two times.
    assert PureSet.size(Store.session(f, "a").seen) == Store.maxSeenPerDay + 1;
    f := record(f, "a", "v2", 5 * minNs, hit("/x"));
    assert eq(day(f, "a", 0).total, 5, 2, 2);
    // The limit is per site.
    f := record(f, "b", "v1", 5 * minNs, hit("/x"));
    assert eq(cnt(day(f, "b", 0).path, "/x"), 1, 1, 1);
  });

  test("two sessions with one view each are two bounces", func() {
    var bz = record(Store.empty(), "a", "v", 0, hit("/"));
    bz := record(bz, "a", "w", 1, hit("/x"));
    assert day(bz, "a", 0).total.bounces == 2;
  });

  test("bouncing is emptied on a new day and by deleteSite for that site only", func() {
    var bn = record(Store.empty(), "a", "v", 5 * dayNs, hit("/"));
    bn := record(bn, "ab", "v", 5 * dayNs, hit("/"));
    bn := record(bn, "b", "v", 5 * dayNs, hit("/"));
    assert PureSet.size(all(bn).bouncing) == 3;
    let bsame = record(bn, "z", "q", 5 * dayNs + 5, hit("/"));
    assert PureSet.size(all(bsame).bouncing) == 4; // same day: kept
    let bnext = record(bn, "a", "v", 6 * dayNs, hit("/"));
    assert PureSet.size(all(bnext).bouncing) == 1; // only the new day's own session
    assert not PureSet.contains(all(bnext).bouncing, Text.compare, "ab\nv");
    let bdel = Store.deleteSite(bn, "a");
    assert not PureSet.contains(all(bdel).bouncing, Text.compare, "a\nv");
    assert PureSet.contains(all(bdel).bouncing, Text.compare, "ab\nv");
    assert PureSet.contains(all(bdel).bouncing, Text.compare, "b\nv");
    assert PureSet.size(all(bdel).bouncing) == 2;
  });

  test("deleteSite drops the bounce state so a later second view does not subtract", func() {
    var bd = record(Store.empty(), "a", "v", 0, hit("/"));
    bd := record(bd, "a", "w", 1, hit("/"));
    assert day(bd, "a", 0).total.bounces == 2;
    bd := Store.deleteSite(bd, "a");
    assert PureSet.isEmpty(all(bd).bouncing);
    bd := record(bd, "a", "v", 2 * minNs, hit("/")); // new session (last is gone): a bounce
    assert day(bd, "a", 0).total.bounces == 1;
    bd := record(bd, "a", "v", 3 * minNs, hit("/")); // second view
    assert day(bd, "a", 0).total.bounces == 0;
    bd := record(bd, "a", "v", 4 * minNs, hit("/")); // third view: no change
    assert day(bd, "a", 0).total.bounces == 0;
  });

  test("deleteSite removes only the lastPath keys of that site", func() {
    var lp = record(Store.empty(), "a", "v", 7 * dayNs, hit("/"));
    assert PureMap.size(all(lp).lastPath) == 1;
    lp := record(lp, "ab", "v", 7 * dayNs, hit("/y"));
    lp := record(lp, "b", "v", 7 * dayNs, hit("/z"));
    let lpDel = Store.deleteSite(lp, "a");
    assert PureMap.get(all(lpDel).lastPath, Text.compare, "a\nv") == null;
    assert PureMap.get(all(lpDel).lastPath, Text.compare, "ab\nv") == ?"/y";
    assert PureMap.get(all(lpDel).lastPath, Text.compare, "b\nv") == ?"/z";
    assert PureMap.size(all(lpDel).lastPath) == 2;
  });

  suite("storedHit", func() {
    test("a normal key is returned as it is, also before the day exists", func() {
      let h = hit("/a");
      let before = Store.storedHit(Store.empty(), "a", 0, h);
      assert before.path == "/a" and before.device == "desktop" and before.name == Types.pageview;
      let st = record(Store.empty(), "a", "v", 0, h);
      let after = Store.storedHit(st, "a", 0, h);
      assert after.path == "/a" and after.referrer == "(none)" and after.timeZone == "UTC";
      let e = Store.storedHit(record(st, "a", "v", minNs, event("signup")), "a", 0, event("signup"));
      assert e.name == "signup";
    });

    test("a full map gives (other) for a new key and the key for a known one", func() {
      var st = Store.empty();
      var i = 0;
      while (i < Store.maxKeys) {
        st := record(st, "a", "v" # Nat.toText(i), 0, hit("/p" # Nat.toText(i)));
        st := record(st, "a", "v" # Nat.toText(i), 1, event("e" # Nat.toText(i)));
        i += 1;
      };
      let novel = { hit("/new") with name = "newevent" };
      let s2 = record(st, "a", "x", 2, novel);
      let r = Store.storedHit(s2, "a", 0, novel);
      assert r.path == "(other)" and r.name == "(other)";
      assert Store.storedHit(s2, "a", 0, hit("/p5")).path == "/p5";
      assert Store.storedHit(s2, "a", 0, event("e7")).name == "e7";
    });

    test("the path after path patterns is unchanged", func() {
      let h = hit("/blog/:slug");
      let st = record(Store.empty(), "a", "v", 0, h);
      assert Store.storedHit(st, "a", 0, h).path == "/blog/:slug";
    });
  });
});
