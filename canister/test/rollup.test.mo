import { suite; test } "mo:test";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Rollup "../src/Rollup";
import Store "../src/Store";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;

func hit(path : Text) : Types.Hit = {
  name = Types.pageview; path; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};
// one view of `path` by a fresh visitor on `day`
func rec(s : Store.State, site : Text, day : Nat, path : Text) : Store.State =
  record(s, site, "v" # path # Nat.toText(day), day * dayNs + 1, hit(path));
func evt(s : Store.State, site : Text, day : Nat, name : Text) : Store.State =
  record(s, site, "e", day * dayNs + 2, { hit("/") with name });

func record(s : Store.State, site : Text, v : Text, t : Int, h : Types.Hit) : Store.State = Store.recordCounted(s, site, v, t, h, Store.maxVisitorsPerDay).0;

func pathViews(d : Types.Day, k : Text) : Nat =
  switch (PureMap.get(d.path, Text.compare, k)) { case (?c) c.views; case null 0 };
func roll(r : Rollup.State, site : Text, m : Nat) : ?Types.Day {
  switch (PureMap.get(r.months, Text.compare, site)) {
    case (?ms) PureMap.get(ms, Nat.compare, m);
    case null null;
  };
};
func rollOf(r : Rollup.State, site : Text, m : Nat) : Types.Day {
  switch (roll(r, site, m)) { case (?d) d; case null { assert false; loop {} } };
};
func sumPath(ds : [Types.Day], k : Text) : Nat {
  var n = 0;
  for (d in ds.vals()) n += pathViews(d, k);
  n;
};
func closeN(r0 : Rollup.State, s : Store.State, today : Nat, n : Nat) : Rollup.State {
  var r = r0;
  for (_ in Nat.range(0, n)) r := Rollup.close(r, s, today);
  r;
};
func len(m : Nat) : Nat = Rollup.lastDay(m) - Rollup.firstDay(m) + 1;

func withBounces(s : Store.State, site : Text, d : Nat, b : Nat) : Store.State {
  let ?ds = PureMap.get(s.sites, Text.compare, site) else { assert false; loop {} };
  let ?x = PureMap.get(ds, Nat.compare, d) else { assert false; loop {} };
  let nx : Types.Day = { x with total = { x.total with bounces = b } };
  { s with sites = PureMap.add(s.sites, Text.compare, site, PureMap.add(ds, Nat.compare, d, nx)) };
};

func pcnt(e : Nat, b : Nat) : Types.PageCount = { exits = e; bounces = b };
func withPages(s : Store.State, site : Text, d : Nat, xs : [(Text, Types.PageCount)]) : Store.State {
  let ?ds = PureMap.get(s.sites, Text.compare, site) else { assert false; loop {} };
  let ?day = PureMap.get(ds, Nat.compare, d) else { assert false; loop {} };
  let pages = PureMap.fromIter<Text, Types.PageCount>(xs.vals(), Text.compare);
  { s with sites = PureMap.add(s.sites, Text.compare, site, PureMap.add(ds, Nat.compare, d, { day with pages })) };
};

suite("Rollup", func() {
  var r2 = Rollup.empty();

  test("calendar math handles month boundaries and leap years", func() {
    assert Rollup.monthOf(0) == 0;
    assert Rollup.firstDay(0) == 0;
    assert Rollup.lastDay(0) == 30;
    assert Rollup.monthOf(30) == 0;
    assert Rollup.monthOf(31) == 1;
    assert Rollup.firstDay(1) == 31;
    assert len(1) == 28; // 1970-02
    assert len(2) == 31;
    assert len(3) == 30;
    assert len(13) == 28; // 1971-02
    assert len(2 * 12 + 1) == 29; // 1972-02
    assert Rollup.firstDay(30 * 12) == 10957; // 2000-01-01
    assert len(30 * 12 + 1) == 29; // 2000-02 leap
    assert len(130 * 12 + 1) == 28; // 2100-02 not leap
    for (m in Nat.range(0, 1900)) {
      assert Rollup.monthOf(Rollup.firstDay(m)) == m;
      assert Rollup.monthOf(Rollup.lastDay(m)) == m;
      assert Rollup.firstDay(m + 1) == Rollup.lastDay(m) + 1;
    };
  });

  test("close advances at most maxDaysPerClose per call and never closes today", func() {
    let today = 1000;
    var st = Store.empty();
    for (d in Nat.range(900, 1001)) st := rec(st, "a", d, "/x");
    let oldest = Store.oldestDay(today);
    var r = Rollup.close(Rollup.empty(), st, today);
    assert r.upTo == oldest + Rollup.maxDaysPerClose;
    assert PureMap.size(r.months) == 0; // no stored days there
    r := closeN(r, st, today, 200);
    assert r.upTo == today;
    var sumAll = 0;
    var mo = Rollup.monthOf(900);
    while (mo <= Rollup.monthOf(today)) {
      switch (roll(r, "a", mo)) { case (?d) sumAll += d.total.views; case null {} };
      mo += 1;
    };
    assert sumAll == 100; // days 900..999, today excluded
    // nothing new: same state
    let again = Rollup.close(r, st, today);
    assert again.upTo == today;
    assert again.months == r.months;
  });

  test("close combines daily totals, paths and events separately for each site", func() {
    var s2 = Store.empty();
    s2 := rec(s2, "a", 10, "/p");
    s2 := rec(s2, "a", 11, "/p");
    s2 := rec(s2, "a", 11, "/q");
    s2 := rec(s2, "a", 12, "/p");
    s2 := record(s2, "a", "v/p12", 12 * dayNs + 2, { hit("/") with name = "click" });
    s2 := evt(s2, "a", 13, "click");
    s2 := rec(s2, "b", 10, "/p");
    r2 := closeN(Rollup.empty(), s2, 14, 10);
    assert r2.upTo == 14;
    let ra = rollOf(r2, "a", 0);
    assert ra.total.views == 4;
    assert pathViews(ra, "/p") == 3;
    assert pathViews(ra, "/q") == 1;
    assert PureMap.get(ra.events, Text.compare, "click") == ?{ views = 2; sessions = 0; visitors = 1 };
    assert rollOf(r2, "b", 0).total.views == 1;
    assert pathViews(rollOf(r2, "b", 0), "/q") == 0;
    // day 13 is today: not rolled
    let r3 = closeN(Rollup.empty(), s2, 13, 10);
    assert r3.upTo == 13;
    assert PureMap.get(rollOf(r3, "a", 0).events, Text.compare, "click") == ?{ views = 1; sessions = 0; visitors = 1 };
  });

  test("a full rollup counts new keys under (other) and keeps counting existing keys", func() {
    var bigMap = PureMap.empty<Text, Types.KeyCount>();
    for (i in Nat.range(0, Store.maxKeys)) {
      bigMap := PureMap.add(bigMap, Text.compare, "/k" # Nat.toText(i), { views = 1; sessions = 1; visitors = 1 });
    };
    let seed = rollOf(closeN(Rollup.empty(), rec(Store.empty(), "a", 5, "/k0"), 6, 4), "a", 0);
    let full : Rollup.State = {
      months = PureMap.add(
        PureMap.empty<Text, PureMap.Map<Nat, Types.Day>>(), Text.compare, "a",
        PureMap.add(PureMap.empty<Nat, Types.Day>(), Nat.compare, 0, { seed with path = bigMap }),
      );
      upTo = 6;
    };
    let capSt = rec(rec(Store.empty(), "a", 6, "/k0"), "a", 6, "/new");
    let capped = rollOf(Rollup.close(full, capSt, 7), "a", 0);
    assert PureMap.size(capped.path) == Store.maxKeys + 1;
    assert pathViews(capped, "/new") == 0;
    assert pathViews(capped, "/k0") == 2;
    assert pathViews(capped, "(other)") == 1;
  });

  test("close drops months that ended before the oldest retained day", func() {
    let dropSt = rec(Store.empty(), "a", 10, "/x");
    var dr = closeN(Rollup.empty(), dropSt, 20, 6);
    assert roll(dr, "a", 0) != null;
    let far = 30 + Store.retentionDays + 5;
    dr := Rollup.close(dr, dropSt, far);
    assert roll(dr, "a", 0) == null;
    assert PureMap.size(dr.months) == 0;
    assert dr.upTo >= Store.oldestDay(far);
  });

  test("deleteSite removes only that site and preserves the close position", func() {
    let del = Rollup.deleteSite(r2, "a");
    assert roll(del, "a", 0) == null;
    assert roll(del, "b", 0) != null;
    assert del.upTo == r2.upTo;
  });

  test("parts selects rollups and raw days whose counts match the original days", func() {
    // Jan 0-30, Feb 31-58, Mar 59-89, Apr 90-119; today = 100
    var ps = Store.empty();
    for (d in Nat.range(40, 101)) ps := rec(ps, "a", d, "/x");
    let pr = closeN(Rollup.empty(), ps, 100, 300);
    assert pr.upTo == 100;
    func dv(from : Nat, to : Nat) : [(Nat, Types.Day)] = Store.days(ps, "a", from, to);
    // full rolled month: rollup, none of its days
    let pm = Rollup.parts(pr, "a", 59, 89, dv(59, 89));
    assert pm.size() == 1;
    assert pm[0].total.views == 31;
    // range starting inside a month: that month's days
    assert Rollup.parts(pr, "a", 60, 89, dv(60, 89)).size() == 30;
    // current month, all closed days in range: rollup plus days from upTo
    let pc = Rollup.parts(pr, "a", 90, 100, dv(90, 100));
    assert pc.size() == 2;
    assert sumPath(pc, "/x") == 11;
    // month only partly rolled, to before rolledEnd: raw days
    let ph = Rollup.parts({ pr with upTo = 95 }, "a", 90, 93, dv(90, 93));
    assert ph.size() == 4;
    // sums of parts equal sums of days
    for ((f, t) in [(40, 100), (45, 95), (59, 89), (31, 58), (90, 99), (90, 100), (50, 120)].vals()) {
      let ds = dv(f, t);
      var direct = 0;
      for ((_, d) in ds.vals()) direct += pathViews(d, "/x");
      assert sumPath(Rollup.parts(pr, "a", f, t, ds), "/x") == direct;
    };
  });

  test("a rollup sums daily bounces per site across closes", func() {
    var sb = Store.empty();
    for (d in Nat.range(10, 14)) { sb := rec(sb, "a", d, "/p") };
    sb := rec(sb, "b", 10, "/p");
    sb := withBounces(sb, "a", 10, 1);
    sb := withBounces(sb, "a", 11, 0);
    sb := withBounces(sb, "a", 12, 4);
    sb := withBounces(sb, "a", 13, 2);
    sb := withBounces(sb, "b", 10, 1);
    let rb = closeN(Rollup.empty(), sb, 14, 10);
    assert rollOf(rb, "a", 0).total.bounces == 7;
    assert rollOf(rb, "a", 0).total.views == 4;
    assert rollOf(rb, "b", 0).total.bounces == 1;
    // a second close adds to the same month
    sb := rec(sb, "a", 14, "/p");
    sb := withBounces(sb, "a", 14, 3);
    let rb2 = closeN(rb, sb, 15, 10);
    assert rollOf(rb2, "a", 0).total.bounces == 10;
  });

  test("close sums page exits and bounces across days", func() {
    var pg = rec(rec(rec(rec(Store.empty(), "a", 40, "/a"), "a", 40, "/b"), "a", 41, "/a"), "a", 41, "/b");
    pg := withPages(pg, "a", 40, [("/a", pcnt(2, 1)), ("/b", pcnt(1, 0))]);
    pg := withPages(pg, "a", 41, [("/a", pcnt(3, 2)), ("/b", pcnt(4, 1))]);
    let pgr = closeN(Rollup.empty(), pg, 50, 20);
    let pgm = rollOf(pgr, "a", Rollup.monthOf(40));
    assert PureMap.get(pgm.pages, Text.compare, "/a") == ?pcnt(5, 3);
    assert PureMap.get(pgm.pages, Text.compare, "/b") == ?pcnt(5, 1);
    assert PureMap.size(pgm.pages) == 2;
  });

  test("close counts page keys missing from the path map under (other)", func() {
    var og = rec(Store.empty(), "a", 40, "/a");
    og := withPages(og, "a", 40, [("/a", pcnt(1, 1)), ("/gone", pcnt(2, 1)), ("/gone2", pcnt(1, 0))]);
    let ogm = rollOf(closeN(Rollup.empty(), og, 50, 20), "a", Rollup.monthOf(40));
    assert PureMap.get(ogm.pages, Text.compare, "/a") == ?pcnt(1, 1);
    assert PureMap.get(ogm.pages, Text.compare, "/gone") == null;
    assert PureMap.get(ogm.pages, Text.compare, "(other)") == ?pcnt(3, 1);
  });
});
