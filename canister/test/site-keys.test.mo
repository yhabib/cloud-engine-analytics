// @testmode wasi
import { suite; test } "mo:test";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import SiteKeys "../src/SiteKeys";

func mapOf(keys : [Text]) : PureMap.Map<Text, Nat> {
  var m = PureMap.empty<Text, Nat>();
  for (k in keys.vals()) m := PureMap.add(m, Text.compare, k, k.size());
  m;
};
func setOf(keys : [Text]) : PureSet.Set<Text> {
  var s = PureSet.empty<Text>();
  for (k in keys.vals()) s := PureSet.add(s, Text.compare, k);
  s;
};
func isOf(site : Text) : Text -> Bool = func(k) = Text.startsWith(k, #text(site # "\n"));

// The split gives exactly the sites of `sites`, each with the entries that a filter with
// Text.startsWith gives, in trees that are correct red-black trees with the correct size.
func correct(keys : [Text], sites : [Text]) : Bool {
  let m = mapOf(keys);
  let s = setOf(keys);
  let maps = SiteKeys.splitMap(m);
  let sets = SiteKeys.splitSet(s);
  if (PureMap.size(maps) != sites.size() or PureMap.size(sets) != sites.size()) return false;
  for (site in sites.vals()) {
    let ?mine = PureMap.get(maps, Text.compare, site) else return false;
    let ?own = PureMap.get(sets, Text.compare, site) else return false;
    PureMap.assertValid(mine, Text.compare);
    PureSet.assertValid(own, Text.compare);
    let want = PureMap.filter<Text, Nat>(m, Text.compare, func(k, _) = isOf(site)(k));
    if (not PureMap.equal(mine, want, Text.compare, Nat.equal)) return false;
    let wantSet = PureSet.filter<Text>(s, Text.compare, isOf(site));
    if (not PureSet.equal(own, wantSet, Text.compare)) return false;
    var n = 0;
    for ((k, v) in PureMap.entries(mine)) { if (v != k.size()) return false; n += 1 };
    if (n != PureMap.size(mine) or n != PureSet.size(own)) return false;
    // The tree takes new entries and gives old ones back.
    var grown = mine;
    for (i in Nat.range(0, 20)) grown := PureMap.add(grown, Text.compare, site # "\nnew" # Nat.toText(i), 1);
    for (k in PureMap.keys(mine)) grown := PureMap.remove(grown, Text.compare, k);
    PureMap.assertValid(grown, Text.compare);
    if (PureMap.size(grown) != 20) return false;
  };
  true;
};

suite("SiteKeys", func() {
  test("no entry: no site", func() {
    assert correct([], []);
  });

  test("one site keeps all entries", func() {
    assert correct(["a\nv1", "a\nv2", "a\nv2\npath\n/"], ["a"]);
  });

  test("a site ID that starts with another site ID is another site", func() {
    let keys = ["shop\nv1", "shop\nv2\npath\n/", "shop\n\u{10FFFF}", "shop-2\nv1", "shop0\nv1", "shop2\nv1", "shopa\nv1", "sho\nv1", "s\nv9"];
    assert correct(keys, ["shop", "shop-2", "shop0", "shop2", "shopa", "sho", "s"]);
  });

  test("a line feed in the part after the site stays there", func() {
    assert correct(["a\nv\npath\n/x\ny", "a\nv\npath\n/x", "b\n\n", "b\n"], ["a", "b"]);
  });

  test("a key without a line feed is a site of its own, and the split ends", func() {
    assert PureMap.size(SiteKeys.splitMap(mapOf(["a\nv", "b", "c\nv"]))) == 3;
    assert PureMap.size(SiteKeys.splitSet(setOf(["a\nv", "b", "c\nv"]))) == 3;
  });

  // The cut meets trees of many shapes: each number of keys and each place of the cut.
  test("each cut of small maps", func() {
    for (n in Nat.range(2, 40)) {
      for (cut in Nat.range(1, n)) {
        let keys = Array.tabulate<Text>(n, func(i) {
          let j = i * 41 % n; // another order of the inserts, when 41 and n have no common factor
          (if (j < cut) "a\n" else "b\n") # Nat.toText(100 + j);
        });
        assert correct(keys, ["a", "b"]);
      };
    };
  });

  test("many keys of sites of different sizes", func() {
    let sites = ["x", "x-1", "x1", "y", "z"];
    let keys = Array.tabulate<Text>(3000, func(i) {
      let site = if (i % 500 == 0) "x" else if (i % 7 == 0) "x-1" else if (i % 2 == 0) "x1" else if (i % 3 == 0) "z" else "y";
      site # "\n" # Nat.toText(i * 7919 % 100_003);
    });
    assert correct(keys, sites);
  });

  // Removals make other tree shapes than inserts.
  test("a map after many removals", func() {
    var m = PureMap.empty<Text, Nat>();
    for (i in Nat.range(0, 1000)) m := PureMap.add(m, Text.compare, (if (i % 3 == 0) "a\n" else "b\n") # Nat.toText(i * 37 % 1009), i);
    for (i in Nat.range(0, 1000)) if (i % 5 < 3) m := PureMap.remove(m, Text.compare, (if (i % 3 == 0) "a\n" else "b\n") # Nat.toText(i * 37 % 1009));
    let parts = SiteKeys.splitMap(m);
    var total = 0;
    for ((site, part) in PureMap.entries(parts)) {
      PureMap.assertValid(part, Text.compare);
      for (k in PureMap.keys(part)) assert isOf(site)(k);
      total += PureMap.size(part);
    };
    assert PureMap.size(parts) == 2 and total == PureMap.size(m);
  });
});
