import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Rollup "../src/Rollup";
import Stats "../src/Stats";
import Store "../src/Store";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;

func kc(views : Nat, sessions : Nat) : Types.KeyCount = { views; sessions; visitors = 1 };
func mkDay(paths : [(Text, Nat, Nat)], pages : [(Text, Nat, Nat)]) : Types.Day {
  var p = PureMap.empty<Text, Types.KeyCount>();
  for ((k, v, s) in paths.vals()) p := PureMap.add(p, Text.compare, k, kc(v, s));
  var g = PureMap.empty<Text, Types.PageCount>();
  for ((k, e, b) in pages.vals()) g := PureMap.add(g, Text.compare, k, { exits = e; bounces = b });
  let e = PureMap.empty<Text, Types.KeyCount>();
  {
    total = { views = 0; sessions = 0; visitors = 0; bounces = 0 };
    path = p; referrer = e; utmSource = e; utmMedium = e; utmCampaign = e; ref = e;
    device = e; browser = e; os = e; language = e; timeZone = e; events = e;
    pages = g;
  };
};
func stats(days : [Types.Day]) : Types.Stats = Stats.computeParts("s", 0, days.size(), [], days);
func row(key : Text, views : Nat, sessions : Nat, exits : Nat, bounces : Nat) : Types.PageRow = { key; views; sessions; exits; bounces };

// join: a path without page counts has 0 exits and 0 bounces; page keys without a path are ignored
do {
  let s = stats([mkDay([("/a", 5, 2), ("/b", 3, 1), ("/c", 1, 1)], [("/b", 2, 1), ("/zz", 9, 9)])]);
  assert s.pages == [row("/a", 5, 2, 0, 0), row("/b", 3, 1, 2, 1), row("/c", 1, 1, 0, 0)];
  assert s.exitPages == [row("/b", 3, 1, 2, 1)];
};

// orders and tie breaks
do {
  let s = stats([mkDay(
    [("/d", 4, 1), ("/a", 4, 1), ("/c", 9, 1), ("/b", 4, 1)],
    [("/d", 3, 0), ("/a", 1, 0), ("/c", 1, 0), ("/b", 3, 1)],
  )]);
  assert Array.map<Types.PageRow, Text>(s.pages, func r = r.key) == ["/c", "/a", "/b", "/d"];
  assert Array.map<Types.PageRow, Text>(s.exitPages, func r = r.key) == ["/b", "/d", "/a", "/c"];
};

// rows with 0 exits are left out of exitPages
do {
  let s = stats([mkDay([("/a", 1, 1), ("/b", 1, 1)], [("/a", 0, 1)])]);
  assert s.pages.size() == 2;
  assert s.exitPages.size() == 0;
};

// the cut to 100 rows
do {
  var paths : [(Text, Nat, Nat)] = [];
  var pages : [(Text, Nat, Nat)] = [];
  for (i in Nat.range(0, 150)) {
    paths := Array.concat(paths, [("/p" # Nat.toText(i), i + 1, 1)]);
    pages := Array.concat(pages, [("/p" # Nat.toText(i), i + 1, 0)]);
  };
  let s = stats([mkDay(paths, pages)]);
  assert s.pages.size() == 100;
  assert s.exitPages.size() == 100;
  assert s.pages[0].key == "/p149" and s.pages[99].key == "/p50";
  assert s.exitPages[0].key == "/p149" and s.exitPages[99].key == "/p50";
};

// summing over several days
do {
  let s = stats([
    mkDay([("/a", 2, 1), ("/b", 1, 1)], [("/a", 1, 1)]),
    mkDay([("/b", 4, 2), ("/c", 1, 1)], [("/b", 2, 0), ("/c", 1, 1)]),
    mkDay([("/a", 3, 1)], [("/a", 2, 0)]),
  ]);
  assert s.pages == [row("/a", 5, 2, 3, 1), row("/b", 5, 3, 2, 0), row("/c", 1, 1, 1, 1)];
  assert s.exitPages == [row("/a", 5, 2, 3, 1), row("/b", 5, 3, 2, 0), row("/c", 1, 1, 1, 1)];
};

// a range that reads a month rollup gives the same rows as the stored days
do {
  func hit(path : Text) : Types.Hit = {
    name = Types.pageview; path; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)"; device = "desktop";
    browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
  };
  var st = Store.empty();
  let lastDay = 70;
  for (day in Nat.range(0, lastDay + 1)) {
    st := Store.resetDay(st, day);
    let base = day * dayNs;
    for (v in Nat.range(0, 6)) {
      let vis = "v" # Nat.toText(v);
      st := Store.recordCounted(st, "a", vis, base + v * 1000, hit("/p" # Nat.toText((day + v) % 4)), Store.maxVisitorsPerDay).0;
      if ((day + v) % 2 == 0) st := Store.recordCounted(st, "a", vis, base + v * 1000 + 1_000_000_000, hit("/z"), Store.maxVisitorsPerDay).0;
    };
  };
  var r = Rollup.empty();
  while (r.upTo < lastDay) r := Rollup.close(r, st, lastDay);
  var checked = false;
  for ((f, to) in [(0, 30), (0, 59), (10, 45), (0, 70), (31, 70)].vals()) {
    let ds = Store.days(st, "a", f, to);
    let a = Stats.compute("a", f, to, ds);
    let b = Stats.computeParts("a", f, to, ds, Rollup.parts(r, "a", f, to, ds));
    assert a.pages == b.pages;
    assert a.exitPages == b.exitPages;
    assert a.pages.size() > 0 and a.exitPages.size() > 0;
    checked := true;
  };
  assert checked;
};
