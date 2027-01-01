import { suite; test } "mo:test";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Text "mo:core/Text";
import Durations "../src/Durations";
import FilteredStats "../src/FilteredStats";
import Hits "../src/Hits";
import Live "../src/Live";
import Store "../src/Store";
import Types "../src/Types";

let secNs : Int = 1_000_000_000;
let minNs : Int = 60_000_000_000;
let dayNs : Int = 86_400_000_000_000;
let big : Nat = 1_000_000;

func hit(path : Text) : Types.Hit = {
  name = Types.pageview;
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
};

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

func hasPrefix(k : Text, p : Text) : Bool = Text.startsWith(k, #text p);

func rec(s : Store.State, site : Text, v : Text, t : Int, today : Nat) : (Store.State, Store.Counted) =
  Store.recordCountedOn(s, site, v, t, today, hit("/"), big);

func storeDays(s : Store.State, site : Text) : [Nat] =
  Array.map<(Nat, Types.Day), Nat>(Store.days(s, site, 0, 100_000), func((d, _)) = d);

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

suite("Store per site", func() {
  let t = 1000 * dayNs + 5 * 3600 * secNs;
  test("recordCountedOn stores under today and leaves day", func() {
    let s0 = { Store.empty() with day = 1000 };
    let (s, c) = rec(s0, "a", "v", t, 1001);
    assert c.visitors == 1;
    assert s.day == 1000;
    assert storeDays(s, "a") == [1001];
  });

  test("resetSite clears a and keeps b; a visitor counts anew", func() {
    var s = Store.empty();
    s := rec(s, "a", "v", t, 1000).0;
    s := rec(s, "b", "v", t, 1000).0;
    s := rec(s, "a", "v", t + secNs, 1000).0;
    let r = Store.resetSite(s, "a", 1000);
    assert PureMap.size(all(r).last) == 1 and PureMap.size(all(r).lastPath) == 1;
    for ((k, _) in PureMap.entries(all(r).last)) assert not hasPrefix(k, "a\n");
    for (k in PureSet.values(all(r).seen)) assert not hasPrefix(k, "a\n");
    for (k in PureSet.values(all(r).bouncing)) assert not hasPrefix(k, "a\n");
    assert PureSet.size(all(r).seen) > 0;
    assert r.day == s.day;
    let (_, ca) = rec(r, "a", "v", t + 2 * secNs, 1000);
    assert ca.visitors == 1 and ca.sessions == 1;
    let (_, cb) = rec(r, "b", "v", t + 2 * secNs, 1000);
    assert cb.visitors == 0 and cb.sessions == 0;
  });

  test("resetSite prunes only old days of a", func() {
    var s = Store.empty();
    for (d in [100, 604, 605, 1000].vals()) {
      s := rec(s, "a", "v", t, d).0;
      s := rec(s, "b", "v", t, d).0;
    };
    // today 1000: oldest = 1000 + 1 - 396 = 605
    let r = Store.resetSite(s, "a", 1000);
    assert storeDays(r, "a") == [605, 1000];
    assert storeDays(r, "b") == [100, 604, 605, 1000];
  });

  test("resetSite removes a site with no day left", func() {
    let s = rec(Store.empty(), "a", "v", t, 10).0;
    let r = Store.resetSite(s, "a", 1000);
    assert storeDays(r, "a") == [];
    assert PureMap.size(r.sites) == 0;
  });
});

func rowsHits(s : Hits.State, site : Text, day : Nat) : [Hits.RawRow] = Hits.rawRowsOf(s, site, day);

suite("Hits per site", func() {
  let day : Nat = 2000;
  let start : Nat = day * 86400 - 46800; // local midnight of a UTC+13 site
  let startNs : Int = start * secNs;

  test("minute counts from startSec", func() {
    let s = Hits.recordOn(Hits.empty(), "a", "v", startNs + 90 * minNs, day, start, pv("/"), true, big);
    assert s.day == 0;
    assert (Hits.days(s, "a")[0]).day == day;
    let rows = rowsHits(s, "a", day);
    assert rows[0].minute == 90;
    let s2 = Hits.recordOn(s, "a", "v", startNs + 24 * 60 * minNs + 30 * minNs, day, start, pv("/"), false, big);
    assert rowsHits(s2, "a", day)[1].minute == 1470;
  });

  test("resetSite drops a's visitor numbers and keeps b's", func() {
    var s = Hits.recordOn(Hits.empty(), "a", "v1", startNs, day, start, pv("/"), true, big);
    s := Hits.recordOn(s, "a", "v2", startNs, day, start, pv("/"), true, big);
    s := Hits.recordOn(s, "b", "v1", startNs, day, start, pv("/"), true, big);
    s := Hits.recordOn(s, "b", "v2", startNs, day, start, pv("/"), true, big);
    // a's local midnight passes: a is reset and records on the next day
    let r = Hits.resetSite(s, "a", day + 1);
    assert r.day == s.day;
    assert PureMap.isEmpty(Hits.numbers(r, "a"));
    assert PureMap.size(Hits.numbers(r, "b")) == 2;
    let start2 = start + 86400;
    let r2 = Hits.recordOn(r, "a", "v3", startNs + 86400 * secNs, day + 1, start2, pv("/"), true, big);
    let ra = rowsHits(r2, "a", day + 1);
    assert ra[0].visitor == 1;
    // b keeps its numbers
    let r3 = Hits.recordOn(r2, "b", "v2", startNs + minNs, day, start, pv("/"), false, big);
    let rb = rowsHits(r3, "b", day);
    assert rb[rb.size() - 1].visitor == 2;
    let r4 = Hits.recordOn(r3, "b", "v3", startNs + minNs, day, start, pv("/"), true, big);
    let rb2 = rowsHits(r4, "b", day);
    assert rb2[rb2.size() - 1].visitor == 3;
  });

  test("resetSite freezes only a's past blocks", func() {
    var s = Hits.recordOn(Hits.empty(), "a", "v", startNs, day, start, pv("/"), true, big);
    s := Hits.recordOn(s, "b", "v", startNs, day, start, pv("/"), true, big);
    let r = Hits.resetSite(s, "a", day + 1);
    let a = Hits.blocksIn(r, "a", day, day)[0].block;
    let b = Hits.blocksIn(r, "b", day, day)[0].block;
    assert a.active.size() == 0 and a.chunks.size() == 1;
    assert b.active.size() > 0;
    // the block of today keeps its buffer
    let r2 = Hits.resetSite(s, "a", day);
    assert Hits.blocksIn(r2, "a", day, day)[0].block.active.size() > 0;
  });

  test("90-day retention per site", func() {
    var s = Hits.empty();
    for (d in [10, 11, 100].vals()) {
      s := Hits.recordOn(s, "a", "v", 0, d, d * 86400, pv("/"), true, big);
      s := Hits.recordOn(s, "b", "v", 0, d, d * 86400, pv("/"), true, big);
    };
    // today 100: oldest = 11
    let r = Hits.resetSite(s, "a", 100);
    assert Array.map<Hits.RawHitDay, Nat>(Hits.days(r, "a"), func x = x.day) == [11, 100];
    assert Hits.days(r, "b").size() == 3;
    let r2 = Hits.resetSite(s, "a", 1000);
    assert Hits.days(r2, "a").size() == 0;
    assert Hits.days(r2, "b").size() == 3;
  });
});

suite("Live per site", func() {
  let t = 100 * dayNs + 10 * minNs;
  test("recordOn keeps other sites on a later UTC day", func() {
    var s = Live.record(Live.empty(), "b", "v", t);
    s := Live.recordOn(s, "a", "v", t + dayNs);
    assert Live.lastSeen(s, "b", "v") == ?t;
    assert Live.lastSeen(s, "a", "v") == ?(t + dayNs);
  });

  test("countSince ignores visitors before startNs", func() {
    var s = Live.empty();
    s := Live.recordOn(s, "a", "old", t);
    s := Live.recordOn(s, "a", "new", t + minNs);
    s := Live.recordOn(s, "b", "x", t + minNs);
    assert Live.countSince(s, "a", t + 2 * minNs, t) == 2;
    assert Live.countSince(s, "a", t + 2 * minNs, t + 30 * secNs) == 1;
    assert Live.countSince(s, "a", t + 2 * minNs, t + 2 * minNs) == 0;
    assert Live.countSince(s, "a", t + 10 * minNs, t) == 0;
    assert Live.countSince(s, "c", t, t) == 0;
  });
});

suite("Durations per site", func() {
  test("pruneSite touches only that site", func() {
    var s = Durations.empty();
    for (d in [10, 604, 605].vals()) {
      s := Durations.add(s, "a", d, 5);
      s := Durations.add(s, "b", d, 5);
    };
    let r = Durations.pruneSite(s, "a", 1000);
    assert Durations.rows(r, "a", 0, 2000).size() == 1;
    assert Durations.rows(r, "b", 0, 2000).size() == 3;
    let r2 = Durations.pruneSite(s, "a", 5000);
    assert PureMap.size(r2) == 1;
    assert Durations.pruneSite(s, "z", 5000) == s;
  });
});

suite("FilteredStats per site", func() {
  test("computeOn with today = UTC day - 1 does not read the block of the UTC day", func() {
    let utc : Nat = 300;
    var s = Hits.recordOn(Hits.empty(), "a", "v1", (utc - 1) * dayNs + minNs, utc - 1, (utc - 1) * 86400, pv("/"), true, big);
    s := Hits.recordOn(s, "a", "v2", utc * dayNs + minNs, utc, utc * 86400, pv("/"), true, big);
    switch (FilteredStats.computeOn(s, "a", utc - 1, utc, [], [], utc - 1, big)) {
      case (#ok r) {
        assert r.total.views == 1;
        assert r.days.size() == 1 and r.days[0].day == utc - 1;
      };
      case (#err _) assert false;
    };
    switch (FilteredStats.compute(s, "a", utc - 1, utc, [], [], utc * dayNs + 2 * minNs, big)) {
      case (#ok r) assert r.total.views == 2;
      case (#err _) assert false;
    };
    switch (FilteredStats.conversionsOn(s, "a", utc - 1, utc, [], [], utc - 1, big)) {
      case (#ok r) assert r.firstDay == ?(utc - 1);
      case (#err _) assert false;
    };
  });
});
