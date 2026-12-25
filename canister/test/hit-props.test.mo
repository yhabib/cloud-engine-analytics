// @testmode wasi
import { suite; test } "mo:test";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import HitProps "../src/HitProps";
import Hits "../src/Hits";

let day : Nat = 20_000;
let ns : Int = 1_000_000_000;
let base : Hits.Input = {
  path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)";
  device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC"; eventName = ""; eventValue = "";
};
let event : Hits.Input = { base with eventName = "buy" };
let site = "s";

type St = { h : Hits.State; p : HitProps.State };
func start() : St = { h = Hits.empty(); p = HitProps.empty() };

func put(st : St, d : Nat, input : Hits.Input, props : [(Text, Text)], maxRows : Nat) : St {
  let (h, p) = Hits.recordWithProps(st.h, st.p, site, "v", (d * 86_400 + 60) * ns, d, d * 86_400, input, false, maxRows, props);
  { h; p };
};

func block(st : St, d : Nat) : Hits.Block {
  let r = Hits.blocksIn(st.h, site, d, d);
  assert r.size() == 1;
  r[0].block;
};

// All entries of the block of day `d` as (row, name, value) texts.
func entries(st : St, d : Nat) : [(Nat, Text, Text)] {
  let b = block(st, d);
  let c = Hits.propColumns(b, HitProps.get(st.p, site, d));
  let names = Hits.propNames(b);
  Array.tabulate<(Nat, Text, Text)>(c.rows.size(), func(i) = (c.rows[i], names[c.names[i]], Hits.propValues(b, c.names[i])[c.values[i]]));
};

func nameOf(i : Nat) : Text = "n" # Nat.toText(i);

suite("HitProps", func() {
  test("page views store none, even with props", func() {
    let st = put(start(), day, base, [("a", "1")], 100);
    assert HitProps.size(st.p, site, day) == 0;
    assert entries(st, day).size() == 0;
    assert Hits.propNames(block(st, day)).size() == 1;
  });

  test("up to 8 props of an event row are stored and read back as text", func() {
    let props = Array.tabulate<(Text, Text)>(8, func(i) = (nameOf(i), "v" # Nat.toText(i)));
    var st = put(start(), day, base, [], 100);
    st := put(st, day, event, props, 100);
    st := put(st, day, event, [("n0", "other")], 100);
    let e = entries(st, day);
    assert e.size() == 9;
    for (i in Nat.range(0, 8)) assert e[i] == (1, nameOf(i), "v" # Nat.toText(i));
    assert e[8] == (2, "n0", "other");
    let b = block(st, day);
    assert Hits.hasProps(b) and b.version == 4;
    assert Hits.propNameId(b, "n3") == ?4;
    assert Hits.propNameId(b, "zz") == null;
    assert Hits.propValueId(b, 1, "other") == ?2;
    assert Hits.propValueId(b, 1, "nope") == null;
    assert Hits.propValues(b, 1) == ["", "v0", "other"];
  });

  test("the 33rd name is dropped, a known name is still stored", func() {
    var st = start();
    for (i in Nat.range(0, 33)) st := put(st, day, event, [(nameOf(i), "x")], 100);
    st := put(st, day, event, [("n5", "y"), ("n40", "z")], 100);
    let e = entries(st, day);
    assert e.size() == 33;
    assert e[32] == (33, "n5", "y");
    assert Hits.propNames(block(st, day)).size() == Hits.maxPropNames + 1;
    assert Hits.propNameId(block(st, day), nameOf(32)) == null;
    assert block(st, day).count == 34;
  });

  test("the 1001st value becomes (other) and later new values reuse it", func() {
    var st = start();
    for (i in Nat.range(0, 1001)) st := put(st, day, event, [("k", "v" # Nat.toText(i))], 5000);
    st := put(st, day, event, [("k", "late")], 5000);
    st := put(st, day, event, [("k", "v7")], 5000);
    let e = entries(st, day);
    assert e.size() == 1003;
    assert e[999].2 == "v999";
    assert e[1000].2 == "(other)";
    assert e[1001].2 == "(other)";
    assert e[1002].2 == "v7";
    let b = block(st, day);
    assert Hits.propValues(b, 1).size() == 1002;
    assert Hits.propValueId(b, 1, "(other)") == ?1001;
  });

  test("a version-1 block has none and stays readable", func() {
    let st0 = put(start(), day, base, [], 100);
    let v1 : Hits.Block = Hits.withVersion(block(st0, day), 1);
    let ds = PureMap.add(PureMap.empty<Nat, Hits.Block>(), Nat.compare, day, v1);
    let h1 : Hits.State = { st0.h with sites = PureMap.add(PureMap.empty<Text, PureMap.Map<Nat, Hits.Block>>(), Text.compare, site, ds) };
    let st = put({ st0 with h = h1 }, day, event, [("a", "1")], 100);
    assert not Hits.hasProps(block(st, day));
    assert HitProps.size(st.p, site, day) == 0;
    assert Hits.propNames(block(st, day)).size() == 1;
    assert Hits.propColumns(block(st, day), HitProps.get(st.p, site, day)).rows.size() == 0;
    let rows = Hits.rowsOf(st.h, site, day);
    assert rows.size() == 2 and rows[1].eventName == "buy";
  });

  test("a full block stores none", func() {
    var st = put(start(), day, event, [("a", "1")], 1);
    st := put(st, day, event, [("b", "2")], 1);
    assert block(st, day).full;
    assert entries(st, day).size() == 1;
    assert Hits.propNameId(block(st, day), "b") == null;
  });

  test("recordOn and recordWithProps agree on the rows", func() {
    let a = Hits.recordOn(Hits.empty(), site, "v", (day * 86_400 + 60) * ns, day, day * 86_400, event, false, 100);
    let b = put(start(), day, event, [("a", "1")], 100);
    assert Hits.rowsOf(a, site, day).size() == Hits.rowsOf(b.h, site, day).size();
    assert Hits.rowsOf(a, site, day)[0].eventName == Hits.rowsOf(b.h, site, day)[0].eventName;
  });

  test("retention and delete drop the side list; a past day is frozen", func() {
    var st = put(start(), day, event, [("a", "1")], 100);
    st := put(st, day + 1, event, [("a", "2")], 100);
    // day + 1 is today: day is frozen; both stay
    var p = HitProps.retainSite(st.p, site, func(d) = Hits.hasBlock(st.h, site, d), day + 1);
    assert HitProps.size(p, site, day) == 1;
    assert HitProps.size(p, site, day + 1) == 1;
    switch (HitProps.get(p, site, day)) { case (?x) assert x.active.size() == 0 and x.chunks.size() == 1; case null assert false };
    switch (HitProps.get(p, site, day + 1)) { case (?x) assert x.active.size() > 0; case null assert false };
    // the block of `day` is pruned by the retention window
    let (h, p2) = Hits.resetDayWithProps(st.h, p, day + 90);
    assert Hits.days(h, site).size() == 1;
    assert HitProps.size(p2, site, day) == 0;
    assert HitProps.size(p2, site, day + 1) == 1;
    let (h3, p3) = Hits.resetDayWithProps(h, p2, day + 91);
    assert Hits.days(h3, site).size() == 0;
    assert HitProps.size(p3, site, day + 1) == 0;
    // delete
    assert HitProps.size(HitProps.deleteSite(st.p, site), site, day) == 0;
  });

  test("frozen chunks and the active buffer both decode", func() {
    var st = start();
    let n = 13_000 * 2 + 7;
    for (i in Nat.range(0, n)) st := put(st, day, event, [("k", "v" # Nat.toText(i % 3))], 1_000_000);
    assert HitProps.size(st.p, site, day) == n;
    switch (HitProps.get(st.p, site, day)) {
      case (?x) assert x.chunks.size() == 2 and x.active.size() > 0;
      case null assert false;
    };
    func check(st : St) {
      let c = Hits.propColumns(block(st, day), HitProps.get(st.p, site, day));
      assert c.rows.size() == n;
      var i = 0;
      while (i < n) {
        assert c.rows[i] == i and c.names[i] == 1 and c.values[i] == (i % 3) + 1;
        i += 1;
      };
    };
    check(st);
    // frozen: the active buffer goes into a trimmed chunk
    let p = HitProps.retainSite(st.p, site, func(_) = true, day + 1);
    switch (HitProps.get(p, site, day)) {
      case (?x) assert x.chunks.size() == 3 and x.active.size() == 0;
      case null assert false;
    };
    check({ st with p });
  });
});
