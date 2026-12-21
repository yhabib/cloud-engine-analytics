import { suite; test } "mo:test";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import SiteKeys "../src/SiteKeys";

func keysOf(m : PureMap.Map<Text, Nat>) : Text = Text.join(PureMap.keys(m), ",");
func mapOf(keys : [Text]) : PureMap.Map<Text, Nat> {
  var m = PureMap.empty<Text, Nat>();
  for (k in keys.vals()) m := PureMap.add(m, Text.compare, k, 1);
  m;
};
func setOf(keys : [Text]) : PureSet.Set<Text> {
  var s = PureSet.empty<Text>();
  for (k in keys.vals()) s := PureSet.add(s, Text.compare, k);
  s;
};
// The reference: what the filter with Text.startsWith gives.
func reference(keys : [Text], site : Text) : Text =
  keysOf(PureMap.filter<Text, Nat>(mapOf(keys), Text.compare, func(k, _) = not Text.startsWith(k, #text(site # "\n"))));
func same(keys : [Text], site : Text) : Bool {
  let want = reference(keys, site);
  keysOf(SiteKeys.dropMap(mapOf(keys), site)) == want and Text.join(PureSet.values(SiteKeys.dropSet(setOf(keys), site)), ",") == want;
};

suite("SiteKeys", func() {
  test("ofSite is true only for a key that starts with the site and a line feed", func() {
    let mine = SiteKeys.ofSite("ab");
    assert mine("ab\n");
    assert mine("ab\nv");
    assert mine("ab\nv\npath\n/");
    assert mine("ab\n\u{10FFFF}");
    assert not mine("ab");
    assert not mine("a");
    assert not mine("");
    assert not mine("ab-c\nv");
    assert not mine("abc\nv");
    assert not mine("ab\u{0B}v");
    assert not mine("ab\tv");
    assert not mine("aa\nv");
    assert not mine("b\nv");
  });

  test("no key of the site: the same map", func() {
    assert same(["b\nv1", "c\nv2"], "a");
    assert same([], "a");
  });

  test("each key is of the site: empty", func() {
    assert same(["a\nv1", "a\nv2", "a\nv2\npath\n/"], "a");
    assert PureMap.isEmpty(SiteKeys.dropMap(mapOf(["a\nv1"]), "a"));
  });

  test("the site holds the smaller part or the larger part of the keys", func() {
    let small = ["a\nv1", "a-b\nv1", "ab\nv1", "b\nv1", "b\nv2", "c\nv1"];
    assert same(small, "a");
    assert same(small, "b");
    assert same(small, "a-b");
    let large = ["a\nv1", "a\nv2", "a\nv3", "a\nv4", "ab\nv1", "b\nv1"];
    assert same(large, "a");
    assert same(large, "ab");
  });

  test("many keys of three sites", func() {
    var keys : [Text] = [];
    for (i in Nat.range(0, 300)) {
      let site = if (i % 7 == 0) "x" else if (i % 2 == 0) "x-1" else "y";
      keys := Array.concat(keys, [site # "\n" # Nat.toText(i * 37 % 1000)]);
    };
    assert same(keys, "x");
    assert same(keys, "x-1");
    assert same(keys, "y");
    assert same(keys, "z");
  });
});
