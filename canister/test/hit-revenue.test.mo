// @testmode wasi
import { suite; test } "mo:test";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import HitProps "../src/HitProps";
import HitRevenue "../src/HitRevenue";
import Hits "../src/Hits";

let day : Nat = 20_000;
let ns : Int = 1_000_000_000;
let base : Hits.Input = {
  path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)";
  device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC"; eventName = ""; eventValue = "";
};
let event : Hits.Input = { base with eventName = "buy" };
let site = "s";

type Rev = ?{ amount : Nat; currency : Text };
type St = { h : Hits.State; p : HitProps.State; r : HitRevenue.State };
func start() : St = { h = Hits.empty(); p = HitProps.empty(); r = HitRevenue.empty() };

func put(st : St, d : Nat, input : Hits.Input, props : [(Text, Text)], rev : Rev, maxRows : Nat) : St {
  let (h, p, r) = Hits.recordWithRevenue(st.h, st.p, st.r, site, "v", (d * 86_400 + 60) * ns, d, d * 86_400, input, false, maxRows, props, rev);
  { h; p; r };
};

func block(st : St, d : Nat) : Hits.Block {
  let r = Hits.blocksIn(st.h, site, d, d);
  assert r.size() == 1;
  r[0].block;
};

func entries(st : St, d : Nat) : [(Nat, Text, Nat)] {
  let b = block(st, d);
  let c = Hits.revenueColumns(b, HitRevenue.get(st.r, site, d));
  Array.tabulate<(Nat, Text, Nat)>(c.rows.size(), func(i) = (c.rows[i], Hits.currencyOf(b, c.currencies[i]), c.amounts[i]));
};

suite("HitRevenue", func() {
  test("pack and unpack boundary values through add and columns", func() {
    var r = HitRevenue.empty();
    let maxRow : Nat = 524_287; // 2^19 - 1
    let maxCur : Nat = 1023; // 2^10 - 1
    let maxAmt : Nat = 1_000_000_000_000;
    r := HitRevenue.add(r, site, day, 0, 1, 0);
    r := HitRevenue.add(r, site, day, maxRow, maxCur, maxAmt);
    r := HitRevenue.add(r, site, day, 12_345, 42, 19_990);
    assert HitRevenue.size(r, site, day) == 3;
    let c = HitRevenue.columns(HitRevenue.get(r, site, day));
    assert c.rows.size() == 3;
    assert c.rows[0] == 0 and c.currencies[0] == 1 and c.amounts[0] == 0;
    assert c.rows[1] == maxRow and c.currencies[1] == maxCur and c.amounts[1] == maxAmt;
    assert c.rows[2] == 12_345 and c.currencies[2] == 42 and c.amounts[2] == 19_990;
    // empty / null
    let emptyCols = HitRevenue.columns(null);
    assert emptyCols.rows.size() == 0 and emptyCols.currencies.size() == 0 and emptyCols.amounts.size() == 0;
  });

  test("entries across a chunk boundary and after a freeze decode cleanly", func() {
    var r = HitRevenue.empty();
    let n = 7_200 * 2 + 7;
    for (i in Nat.range(0, n)) {
      r := HitRevenue.add(r, site, day, i, (i % 3) + 1, i * 1_000 + 500);
    };
    assert HitRevenue.size(r, site, day) == n;
    switch (HitRevenue.get(r, site, day)) {
      case (?x) assert x.chunks.size() == 2 and x.active.size() > 0;
      case null assert false;
    };
    func check(state : HitRevenue.State) {
      let c = HitRevenue.columns(HitRevenue.get(state, site, day));
      assert c.rows.size() == n;
      var i = 0;
      while (i < n) {
        assert c.rows[i] == i and c.currencies[i] == (i % 3) + 1 and c.amounts[i] == i * 1_000 + 500;
        i += 1;
      };
    };
    check(r);
    // freeze past day: active buffer goes into a trimmed chunk
    let frozen = HitRevenue.retainSite(r, site, func(_) = true, day + 1);
    switch (HitRevenue.get(frozen, site, day)) {
      case (?x) assert x.chunks.size() == 3 and x.active.size() == 0;
      case null assert false;
    };
    check(frozen);
  });

  test("recordWithRevenue stores only for event rows with valid revenue", func() {
    var st = start();
    // page view with revenue: not stored
    st := put(st, day, base, [], ?{ amount = 19_990; currency = "USD" }, 100);
    assert HitRevenue.size(st.r, site, day) == 0;
    assert Hits.currencyId(block(st, day), "USD") == null;
    // event with null revenue: not stored
    st := put(st, day, event, [], null, 100);
    assert HitRevenue.size(st.r, site, day) == 0;
    // event with amount above 1_000_000_000_000: row stored, revenue not stored
    st := put(st, day, event, [], ?{ amount = 1_000_000_000_001; currency = "USD" }, 100);
    assert HitRevenue.size(st.r, site, day) == 0;
    assert block(st, day).count == 3;
    // event with valid revenue and props: both stored
    st := put(st, day, event, [("plan", "pro")], ?{ amount = 19_990; currency = "USD" }, 100);
    assert HitRevenue.size(st.r, site, day) == 1;
    assert HitProps.size(st.p, site, day) == 1;
    let e = entries(st, day);
    assert e == [(3, "USD", 19_990)];
    let b = block(st, day);
    assert Hits.hasRevenue(b) and b.version == 4;
    assert Hits.hasProps(b);
  });

  test("full block stores no revenue entry", func() {
    var st = put(start(), day, event, [], ?{ amount = 5_000; currency = "USD" }, 1);
    st := put(st, day, event, [], ?{ amount = 9_000; currency = "EUR" }, 1);
    assert block(st, day).full;
    assert entries(st, day) == [(0, "USD", 5_000)];
    assert Hits.currencyId(block(st, day), "EUR") == null;
  });

  test("two currencies in one block get two ids and currencyOf returns them", func() {
    var st = start();
    st := put(st, day, event, [], ?{ amount = 10_000; currency = "USD" }, 100);
    st := put(st, day, event, [], ?{ amount = 25_500; currency = "EUR" }, 100);
    st := put(st, day, event, [], ?{ amount = 0; currency = "USD" }, 100);
    let b = block(st, day);
    assert Hits.currencyId(b, "USD") == ?1;
    assert Hits.currencyId(b, "EUR") == ?2;
    assert Hits.currencyId(b, "JPY") == null;
    assert Hits.currencyOf(b, 0) == "";
    assert Hits.currencyOf(b, 1) == "USD";
    assert Hits.currencyOf(b, 2) == "EUR";
    assert Hits.currencyOf(b, 3) == "";
    assert entries(st, day) == [(0, "USD", 10_000), (1, "EUR", 25_500), (2, "USD", 0)];
  });

  test("1001st currency is dropped while known currencies are still stored", func() {
    var st = start();
    for (i in Nat.range(0, 1001)) {
      st := put(st, day, event, [], ?{ amount = 1_000; currency = "C" # Nat.toText(i) }, 2000);
    };
    st := put(st, day, event, [], ?{ amount = 2_000; currency = "C5" }, 2000);
    let b = block(st, day);
    assert b.count == 1002;
    assert Hits.currencyId(b, "C999") == ?1000;
    assert Hits.currencyId(b, "C1000") == null;
    assert HitRevenue.size(st.r, site, day) == 1001;
    let c = Hits.revenueColumns(b, HitRevenue.get(st.r, site, day));
    assert c.rows[1000] == 1001 and Hits.currencyOf(b, c.currencies[1000]) == "C5" and c.amounts[1000] == 2_000;
  });

  test("a version-2 block gets no revenue entry and revenueColumns is empty for it", func() {
    let st0 = put(start(), day, base, [], null, 100);
    let v2 : Hits.Block = Hits.withVersion(block(st0, day), 2);
    let ds = PureMap.add(PureMap.empty<Nat, Hits.Block>(), Nat.compare, day, v2);
    let h2 : Hits.State = { st0.h with sites = PureMap.add(PureMap.empty<Text, PureMap.Map<Nat, Hits.Block>>(), Text.compare, site, ds) };
    let st = put({ st0 with h = h2 }, day, event, [("k", "v")], ?{ amount = 19_990; currency = "USD" }, 100);
    let b = block(st, day);
    assert not Hits.hasRevenue(b);
    assert Hits.hasProps(b);
    assert HitProps.size(st.p, site, day) == 1;
    assert HitRevenue.size(st.r, site, day) == 0;
    assert Hits.currencyId(b, "USD") == null;
    // even if a side list is passed, revenueColumns returns empty for version < 3
    let fakeSide = HitRevenue.get(HitRevenue.add(HitRevenue.empty(), site, day, 1, 1, 1000), site, day);
    assert Hits.revenueColumns(b, fakeSide).rows.size() == 0;
    let rows = Hits.rowsOf(st.h, site, day);
    assert rows.size() == 2 and rows[1].eventName == "buy";
  });

  test("deleteSite and retainSite drop the side list with its block and freeze past days", func() {
    var st = put(start(), day, event, [], ?{ amount = 1_000; currency = "USD" }, 100);
    st := put(st, day + 1, event, [], ?{ amount = 2_000; currency = "EUR" }, 100);
    // day + 1 is today: day is frozen, both kept
    let r1 = HitRevenue.retainSite(st.r, site, func(d) = Hits.hasBlock(st.h, site, d), day + 1);
    assert HitRevenue.size(r1, site, day) == 1;
    assert HitRevenue.size(r1, site, day + 1) == 1;
    switch (HitRevenue.get(r1, site, day)) {
      case (?x) assert x.active.size() == 0 and x.chunks.size() == 1;
      case null assert false;
    };
    switch (HitRevenue.get(r1, site, day + 1)) {
      case (?x) assert x.active.size() > 0;
      case null assert false;
    };
    // drop `day` when its block is gone
    let h2 = Hits.resetSite(st.h, site, day + 90);
    let r2 = HitRevenue.retainSite(r1, site, func(d) = Hits.hasBlock(h2, site, d), day + 90);
    assert HitRevenue.size(r2, site, day) == 0;
    assert HitRevenue.size(r2, site, day + 1) == 1;
    // drop all days
    let h3 = Hits.resetSite(h2, site, day + 91);
    let r3 = HitRevenue.retainSite(r2, site, func(d) = Hits.hasBlock(h3, site, d), day + 91);
    assert HitRevenue.size(r3, site, day + 1) == 0;
    // deleteSite
    assert HitRevenue.size(HitRevenue.deleteSite(st.r, site), site, day) == 0;
    assert HitRevenue.size(HitRevenue.deleteSite(st.r, site), site, day + 1) == 0;
  });
});
