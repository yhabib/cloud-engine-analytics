import { suite; test } "mo:test";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Rollup "../src/Rollup";
import Stats "../src/Stats";
import Store "../src/Store";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;
let minNs : Int = 60_000_000_000;

func hit(path : Text) : Types.Hit = {
  name = Types.pageview; path; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};
func total(s : Store.State, site : Text, d : Nat) : Types.Count {
  let r = Store.days(s, site, d, d);
  assert r.size() == 1;
  r[0].1.total;
};
func sb(c : Types.Count, sessions : Nat, bounces : Nat) : Bool = c.sessions == sessions and c.bounces == bounces;

func record(s : Store.State, site : Text, v : Text, t : Int, h : Types.Hit) : Store.State = Store.recordCounted(s, site, v, t, h, Store.maxVisitorsPerDay).0;
func recordCap(s : Store.State, site : Text, v : Text, t : Int, h : Types.Hit, cap : Nat) : Store.State = Store.recordCounted(s, site, v, t, h, cap).0;

var s = Store.empty();

suite("Bounces", func() {
  test("one view is one bounce", func() {
    s := record(Store.empty(), "a", "v", 0, hit("/"));
    assert sb(total(s, "a", 0), 1, 1);
  });

  test("two views are no bounce and a third view keeps it", func() {
    s := record(s, "a", "v", 10 * minNs, hit("/"));
    assert sb(total(s, "a", 0), 1, 0);
    s := record(s, "a", "v", 11 * minNs, hit("/"));
    assert sb(total(s, "a", 0), 1, 0);
  });

  test("two sessions of one visitor with one view each are two bounces", func() {
    var t = record(Store.empty(), "a", "v", 0, hit("/"));
    t := record(t, "a", "v", 31 * minNs, hit("/"));
    assert sb(total(t, "a", 0), 2, 2);
  });

  test("a session with one view and one with two views are one bounce, and a later timed out session adds one", func() {
    var u = record(Store.empty(), "a", "v", 0, hit("/"));
    u := record(u, "a", "v", 31 * minNs, hit("/"));
    u := record(u, "a", "v", 32 * minNs, hit("/"));
    assert sb(total(u, "a", 0), 2, 1);
    // a bounced session that timed out, then a new one: one more bounce
    u := record(u, "a", "v", 100 * minNs, hit("/"));
    assert sb(total(u, "a", 0), 3, 2);
  });

  test("a custom event does not end a bounce", func() {
    var e = record(Store.empty(), "a", "v", 0, hit("/"));
    e := record(e, "a", "v", 1, { hit("/") with name = "signup" });
    assert sb(total(e, "a", 0), 1, 1);
    e := record(e, "a", "w", 2, { hit("/") with name = "signup" });
    assert sb(total(e, "a", 0), 1, 1);
  });

  test("views of visitors over the cap count as views but not as sessions or bounces", func() {
    var c = recordCap(Store.empty(), "a", "v1", 0, hit("/"), 1);
    c := recordCap(c, "a", "v2", 1, hit("/"), 1);
    c := recordCap(c, "a", "v2", 2, hit("/"), 1);
    assert total(c, "a", 0).views == 3;
    assert sb(total(c, "a", 0), 1, 1);
    c := recordCap(c, "a", "v1", 3, hit("/"), 1);
    assert sb(total(c, "a", 0), 1, 0);
  });

  test("a new UTC day starts a new session", func() {
    var d = record(Store.empty(), "a", "v", 3 * dayNs - minNs, hit("/"));
    d := record(d, "a", "v", 3 * dayNs + minNs, hit("/"));
    assert sb(total(d, "a", 2), 1, 1);
    assert sb(total(d, "a", 3), 1, 1);
  });

  test("a range with mixed visitors has totals and rows that agree", func() {
    var m = Store.empty();
    for (day in Nat.range(0, 6)) {
      let base : Int = day * dayNs;
      for (v in Nat.range(0, 4 + day)) {
        let vis = "v" # Nat.toText(v);
        m := record(m, "a", vis, base + v * minNs, hit("/p" # Nat.toText(v % 2)));
        if (v % 3 == 0) m := record(m, "a", vis, base + v * minNs + 5 * minNs, hit("/q"));
        if (v % 4 == 0) m := record(m, "a", vis, base + v * minNs + 40 * minNs, hit("/q"));
        if (v % 5 == 0) m := record(m, "a", vis, base + v * minNs + 41 * minNs, hit("/q"));
      };
      m := record(m, "a", "ev", base + 7, { hit("/") with name = "click" });
    };
    let st = Stats.compute("a", 0, 5, Store.days(m, "a", 0, 5));
    var rowSum = 0;
    for (row in st.days.vals()) {
      assert row.bounces <= row.sessions;
      rowSum += row.bounces;
    };
    assert st.days.size() == 6;
    assert st.total.bounces == rowSum;
    assert st.total.bounces <= st.total.sessions;
    assert st.total.bounces > 0;
  });

  test("rollups computeParts equals compute", func() {
    var big = Store.empty();
    let lastDay : Nat = 130;
    for (day in Nat.range(0, lastDay + 1)) {
      if (day % 7 != 3) {
        let base : Int = day * dayNs;
        for (v in Nat.range(0, 1 + day % 4)) {
          let vis = "v" # Nat.toText(v);
          big := record(big, "a", vis, base + v * minNs + 1, hit("/p" # Nat.toText((day + v) % 3)));
          if ((day + v) % 2 == 0) big := record(big, "a", vis, base + v * minNs + 6 * minNs, hit("/z"));
          if ((day + v) % 5 == 0) big := record(big, "a", vis, base + v * minNs + 50 * minNs, hit("/z"));
        };
        if (day % 5 == 0) big := record(big, "a", "ev", base + 9, { hit("/") with name = "click" });
      };
    };
    var r = Rollup.empty();
    while (r.upTo < lastDay) r := Rollup.close(r, big, lastDay);
    let ranges : [(Nat, Nat)] = [(0, 30), (31, 58), (0, 59), (10, 45), (20, 100), (59, 130), (100, 130), (125, 130), (0, 130), (3, 3)];
    for ((f, to) in ranges.vals()) {
      let ds = Store.days(big, "a", f, to);
      let a = Stats.compute("a", f, to, ds);
      let b = Stats.computeParts("a", f, to, ds, Rollup.parts(r, "a", f, to, ds));
      assert a == b;
      assert a.total.bounces <= a.total.sessions;
    };
    // each rollup's bounces is the sum of its days'
    var seenMonths = 0;
    for (mo in Nat.range(0, Rollup.monthOf(lastDay) + 1)) {
      let ds = Store.days(big, "a", Rollup.firstDay(mo), Nat.min(Rollup.lastDay(mo), lastDay - 1));
      var sum = 0;
      for ((_, dd) in ds.vals()) sum += dd.total.bounces;
      switch (PureMap.get(r.months, Text.compare, "a")) {
        case (?ms) switch (PureMap.get(ms, Nat.compare, mo)) {
          case (?p) { assert p.total.bounces == sum; seenMonths += 1 };
          case null {};
        };
        case null {};
      };
    };
    assert seenMonths == 5;
  });
});
