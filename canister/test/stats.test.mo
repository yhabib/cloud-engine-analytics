import { suite; test } "mo:test";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Rollup "../src/Rollup";
import Stats "../src/Stats";
import Store "../src/Store";
import Types "../src/Types";

type CM = PureMap.Map<Text, Types.KeyCount>;

func c(v : Nat, s : Nat, u : Nat) : Types.Count = { views = v; sessions = s; visitors = u; bounces = 0 };
func cb(v : Nat, s : Nat, u : Nat, b : Nat) : Types.Count = { views = v; sessions = s; visitors = u; bounces = b };
func k(v : Nat, s : Nat, u : Nat) : Types.KeyCount = { views = v; sessions = s; visitors = u };

func cm(xs : [(Text, Types.KeyCount)]) : CM = PureMap.fromIter<Text, Types.KeyCount>(xs.vals(), Text.compare);

let none : CM = PureMap.empty<Text, Types.KeyCount>();

func ev(v : Nat, u : Nat) : Types.KeyCount = { views = v; sessions = 0; visitors = u };

func day(total : Types.Count, path : CM, events : [(Text, Types.KeyCount)]) : Types.Day = {
  total = total;
  path = path;
  referrer = none;
  utmSource = none;
  utmMedium = none;
  utmCampaign = none;
  ref = none;
  device = cm([("desktop", { views = total.views; sessions = total.sessions; visitors = total.visitors })]);
  browser = none;
  os = none;
  language = none;
  timeZone = none;
  events = cm(events);
  pages = PureMap.empty<Text, Types.PageCount>();
};

func key(i : Nat) : Text {
  let t = Nat.toText(i);
  if (i < 10) "k00" # t else if (i < 100) "k0" # t else "k" # t;
};
func many(i : Nat) : Types.Day {
  var items : [(Text, Types.KeyCount)] = [];
  var j = 0;
  while (j < 150) {
    if ((j + i) % 3 != 0) { items := Array.concat(items, [("k" # Nat.toText(j), k(1 + (j + i) % 4, 1, 1))]) };
    j += 1;
  };
  var evs : [(Text, Types.KeyCount)] = [];
  j := 0;
  while (j < 120) {
    if ((j * i) % 2 == 0) { evs := Array.concat(evs, [("e" # Nat.toText(j), ev(1 + j % 3, 1))]) };
    j += 1;
  };
  { day(c(10 + i, 1, 1), cm(items), evs) with browser = cm(items) };
};
func nm(i : Nat) : Text = "ev" # (if (i < 10) "0" else "") # Nat.toText(i);

suite("Stats", func() {
  let e = Stats.compute("s", 3, 9, []);
  let d1 = day(c(5, 2, 2), cm([("/a", k(3, 1, 1)), ("/b", k(2, 1, 1))]), [("signup", ev(2, 2)), ("buy", ev(1, 0))]);
  let d2 = day(c(4, 1, 1), cm([("/b", k(4, 1, 1))]), [("signup", ev(1, 1))]);
  let d3 = day(c(1, 1, 1), cm([("/a", k(1, 1, 1)), ("/c", k(0, 0, 1))]), []);
  let s = Stats.compute("s", 10, 12, [(10, d1), (11, d2), (12, d3)]);

  test("an empty input gives zero totals and empty lists", func() {
    assert e.site == "s" and e.from == 3 and e.to == 9;
    assert e.total == c(0, 0, 0);
    assert e.days.size() == 0 and e.paths.size() == 0 and e.devices.size() == 0;
    assert e.referrers.size() == 0 and e.utmSources.size() == 0 and e.browsers.size() == 0;
    assert e.oses.size() == 0 and e.languages.size() == 0 and e.timeZones.size() == 0;
    assert e.events.size() == 0;
  });

  test("sums over three days give totals, day rows, paths, devices and events", func() {
    // sums over three days, day rows, events
    assert s.total == c(10, 4, 4);
    assert s.days.size() == 3;
    assert s.rejected == 0;
    assert s.days[0] == { day = 10; views = 5; sessions = 2; visitors = 2; bounces = 0 };
    assert s.days[1] == { day = 11; views = 4; sessions = 1; visitors = 1; bounces = 0 };
    assert s.days[2] == { day = 12; views = 1; sessions = 1; visitors = 1; bounces = 0 };
    assert s.paths.size() == 3;
    assert s.paths[0] == { key = "/b"; views = 6; sessions = 2; visitors = 2 };
    assert s.paths[1] == { key = "/a"; views = 4; sessions = 2; visitors = 2 };
    assert s.paths[2] == { key = "/c"; views = 0; sessions = 0; visitors = 1 };
    assert s.devices.size() == 1 and s.devices[0].views == 10;
    assert s.events.size() == 2;
    assert s.events[0] == { name = "signup"; count = 3; visitors = 3 };
    assert s.events[1] == { name = "buy"; count = 1; visitors = 0 };
  });

  test("two days sum their totals and keep the top path", func() {
    // two days
    let t = Stats.compute("s", 1, 2, [(1, d1), (2, d2)]);
    assert t.total == c(9, 3, 3);
    assert t.paths[0].key == "/b" and t.paths[0].views == 6;
  });

  test("utm medium, utm campaign and ref rows are summed over days and sorted like utm sources", func() {
    let a = cm([("email", k(3, 1, 1)), ("cpc", k(1, 1, 1))]);
    let b = cm([("email", k(2, 1, 1)), ("social", k(5, 1, 1))]);
    let x = { day(c(4, 2, 2), none, []) with utmMedium = a; utmCampaign = a; ref = a };
    let y = { day(c(7, 2, 2), none, []) with utmMedium = b; utmCampaign = b; ref = b };
    let t = Stats.compute("s", 1, 2, [(1, x), (2, y)]);
    for (r in [t.utmMediums, t.utmCampaigns, t.refs].vals()) {
      assert r.size() == 3;
      assert r[0] == { key = "email"; views = 5; sessions = 2; visitors = 2 };
      assert r[1] == { key = "social"; views = 5; sessions = 1; visitors = 1 };
      assert r[2] == { key = "cpc"; views = 1; sessions = 1; visitors = 1 };
    };
  });

  test("ties are broken by key ascending, for paths and events", func() {
    // tie-break by key ascending, events too
    let tie = day(c(0, 0, 0), cm([("z", k(2, 0, 0)), ("b", k(2, 0, 0)), ("m", k(2, 0, 0)), ("a", k(1, 0, 0))]), [("y", ev(2, 1)), ("x", ev(2, 2)), ("w", ev(5, 3))]);
    let ts = Stats.compute("s", 0, 0, [(0, tie)]);
    assert ts.paths.size() == 4;
    assert ts.paths[0].key == "b" and ts.paths[1].key == "m" and ts.paths[2].key == "z" and ts.paths[3].key == "a";
    assert ts.events[0].name == "w" and ts.events[1].name == "x" and ts.events[2].name == "y";
  });

  test("only the top maxRows rows are kept of 150 keys", func() {
    // maxRows cut: 150 keys, k000..k149; views = 1 except the last ten with 2
    assert Stats.maxRows == 100;
    var big = none;
    var evs : [(Text, Types.KeyCount)] = [];
    for (i in Nat.range(0, 150)) {
      big := PureMap.add(big, Text.compare, key(i), k(if (i >= 140) 2 else 1, 0, 0));
      evs := Array.concat(evs, [(key(i), ev(if (i >= 140) 2 else 1, 1))]);
    };
    let bd = day(c(0, 0, 0), big, evs);
    let b = Stats.compute("s", 0, 1, [(0, bd), (1, day(c(0, 0, 0), none, []))]);
    assert b.paths.size() == 100;
    assert b.paths[0].key == "k140" and b.paths[9].key == "k149" and b.paths[9].views == 2;
    assert b.paths[10].key == "k000" and b.paths[99].key == "k089";
    assert b.events.size() == 100;
    assert b.events[0].name == "k140" and b.events[10].name == "k000" and b.events[99].name == "k089";
  });

  test("computeParts takes totals and day rows from days and lists from parts", func() {
    // computeParts: totals and day rows from days, lists from parts (including event visitors summed over rollups)
    let sum12 = day(c(9, 3, 3), cm([("/a", k(3, 1, 1)), ("/b", k(6, 2, 2))]), [("signup", ev(3, 3)), ("buy", ev(1, 0))]);
    let cp = Stats.computeParts("s", 1, 2, [(1, d1), (2, d2)], [sum12]);
    assert cp.total == c(9, 3, 3);
    assert cp.rejected == 0;
    assert cp.utmMediums == [] and cp.utmCampaigns == [] and cp.refs == [];
    assert cp.days.size() == 2 and cp.days[1] == { day = 2; views = 4; sessions = 1; visitors = 1; bounces = 0 };
    assert cp.paths == [{ key = "/b"; views = 6; sessions = 2; visitors = 2 }, { key = "/a"; views = 3; sessions = 1; visitors = 1 }];
    assert cp.events == [{ name = "signup"; count = 3; visitors = 3 }, { name = "buy"; count = 1; visitors = 0 }];
    let cpRollups = Stats.computeParts("s", 1, 3, [(1, d1), (2, d2), (3, d3)], [sum12, day(c(1, 1, 1), none, [("signup", ev(4, 2)), ("buy", ev(2, 1))])]);
    assert cpRollups.events == [{ name = "signup"; count = 7; visitors = 5 }, { name = "buy"; count = 3; visitors = 1 }];
    let cp2 = Stats.computeParts("s", 1, 2, [(1, d1)], [d2, d3]);
    assert cp2.total == c(5, 2, 2);
    assert cp2.paths.size() == 3 and cp2.paths[0].key == "/b" and cp2.paths[0].views == 4;
    let cp3 = Stats.computeParts("s", 1, 2, [], []);
    assert cp3.total == c(0, 0, 0) and cp3.paths.size() == 0;
  });

  test("many keys, ties, partial presence and several merge levels agree between compute and computeParts", func() {
    // many keys, ties, partial presence, several merge levels
    let manyDays = Array.tabulate<(Nat, Types.Day)>(7, func i = (i + 100, many(i)));
    let ma = Stats.compute("s", 100, 106, manyDays);
    let mb = Stats.computeParts("s", 100, 106, manyDays, Array.map<(Nat, Types.Day), Types.Day>(manyDays, func((_, d)) = d));
    assert ma == mb;
    assert ma.paths.size() == 100 and ma.browsers.size() == 100 and ma.events.size() == 100;
    // reference check against a plain sum for one key
    var refViews = 0;
    for ((_, d) in manyDays.vals()) {
      switch (PureMap.get(d.path, Text.compare, "k7")) { case (?x) refViews += x.views; case null {} };
    };
    var found = false;
    for (r in ma.paths.vals()) { if (r.key == "k7") { assert r.views == refViews; found := true } };
    for (i in Array.keys(ma.paths)) {
      if (i > 0) {
        let p = ma.paths[i - 1];
        let q = ma.paths[i];
        assert p.views > q.views or (p.views == q.views and p.key < q.key);
      };
    };
  });

  test("bounces are summed in the total and copied into each day row, computeParts takes them from days", func() {
    // bounces: summed in the total, copied into each day row; rows and dimension maps carry none
    let bd1 = day(cb(5, 2, 2, 1), cm([("/a", k(5, 2, 2))]), []);
    let bd2 = day(cb(4, 3, 3, 2), cm([("/a", k(4, 3, 3))]), []);
    let bd3 = day(cb(1, 1, 1, 0), cm([("/a", k(1, 1, 1))]), []);
    let bs = Stats.compute("s", 20, 22, [(20, bd1), (21, bd2), (22, bd3)]);
    assert bs.total == cb(10, 6, 6, 3);
    assert bs.days[0] == { day = 20; views = 5; sessions = 2; visitors = 2; bounces = 1 };
    assert bs.days[1] == { day = 21; views = 4; sessions = 3; visitors = 3; bounces = 2 };
    assert bs.days[2] == { day = 22; views = 1; sessions = 1; visitors = 1; bounces = 0 };
    assert bs.paths == [{ key = "/a"; views = 10; sessions = 6; visitors = 6 }];
    // computeParts: the total and the day rows come from `days`, not from `parts`
    let bp = Stats.computeParts("s", 20, 21, [(20, bd1), (21, bd2)], [bd3]);
    assert bp.total == cb(9, 5, 5, 3);
    assert bp.days[1].bounces == 2;
  });

  test("eventDays lists events per day in day then name order", func() {
    // eventDays
    assert e.eventDays == [];
    assert s.eventDays == [
      { day = 10; name = "buy"; count = 1; visitors = 0 },
      { day = 10; name = "signup"; count = 2; visitors = 2 },
      { day = 11; name = "signup"; count = 1; visitors = 1 },
    ];
  });

  test("only the top maxSeriesEvents names get event day rows", func() {
    // only the top maxSeriesEvents names, in day then name order
    let manyEv = Array.tabulate<(Text, Types.KeyCount)>(12, func i = (nm(i), ev(100 - i, 1)));
    let me1 = day(c(1, 1, 1), none, manyEv);
    let me2 = day(c(1, 1, 1), none, Array.tabulate<(Text, Types.KeyCount)>(12, func i = (nm(i), ev(i + 1, 2))));
    let mes = Stats.compute("s", 5, 6, [(5, me1), (6, me2)]);
    assert mes.eventDays.size() == Stats.maxSeriesEvents * 2;
    for (r in mes.eventDays.vals()) { assert r.name != nm(10) and r.name != nm(11) };
    for (i in Nat.range(0, 20)) {
      let r = mes.eventDays[i];
      assert r.day == 5 + i / 10 and r.name == nm(i % 10);
      assert r.count == (if (i < 10) 100 - i else i % 10 + 1);
      assert r.visitors == (if (i < 10) 1 else 2);
    };
  });

  test("computeParts builds the event series from the stored days, names from the rollup sum still get rows", func() {
    // computeParts: the series comes from the stored days; names from the rollup sum still get rows
    let rd1 = day(c(1, 1, 1), none, [("a", ev(1, 1))]);
    let rd2 = day(c(1, 1, 1), none, [("a", ev(2, 1)), ("b", ev(1, 1))]);
    let rollup = day(c(0, 0, 0), none, [("a", ev(5, 3)), ("z", ev(50, 7))]);
    let rp = Stats.computeParts("s", 7, 8, [(7, rd1), (8, rd2)], [rollup]);
    assert rp.events.size() == 2 and rp.events[0].name == "z";
    assert rp.eventDays == [{ day = 7; name = "a"; count = 1; visitors = 1 }, { day = 8; name = "a"; count = 2; visitors = 1 }];
    let rp2 = Stats.computeParts("s", 7, 8, [(7, rd1), (8, rd2)], [day(c(0, 0, 0), none, [("b", ev(9, 3))])]);
    assert rp2.eventDays == [{ day = 8; name = "b"; count = 1; visitors = 1 }];
  });

  test("clampRange limits to the stored days", func() {
    let today = 20789;
    let oldest = Store.oldestDay(today);
    assert Stats.clampRange(20700, today + 5, today) == (20700, today);
    assert Stats.clampRange(20700, 1_000_000_000, today) == (20700, today);
    assert Stats.clampRange(0, today, today) == (oldest, today);
    let (f, t) = Stats.clampRange(today + 3, today + 9, today);
    assert f > t;
    assert Stats.clampRange(today + 3, 1_000_000_000, today) == (today + 3, today);
  });

  test("the clamped range gives the same parts and days as the oldest day to today", func() {
    let today = 20789;
    let (f, t) = Stats.clampRange(0, 1_000_000_000, today);
    assert (f, t) == (Store.oldestDay(today), today);
    let store = Store.empty();
    let r = Rollup.empty();
    let ds = Store.days(store, "s", f, t);
    assert ds == Store.days(store, "s", Store.oldestDay(today), today);
    assert Rollup.parts(r, "s", f, t, ds) == Rollup.parts(r, "s", Store.oldestDay(today), today, ds);
    // an empty clamped range returns empty results without looping
    let (f2, t2) = Stats.clampRange(today + 3, 1_000_000_000, today);
    assert Store.days(store, "s", f2, t2) == [];
    assert Rollup.parts(r, "s", f2, t2, []) == [];
  });
});
