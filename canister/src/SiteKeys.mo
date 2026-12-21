import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";

/// The session state has one map for all sites, with keys that start with `site # "\n"`.
/// This module removes the keys of one site. `PureMap.filter` builds the whole map again, which
/// costs too much at the midnight reset of a busy day, so the map is built again only as far as
/// needed: not at all when no key or each key is of the site, and else by the smaller side.
module {
  /// A test for the keys of `site`. It is two text comparisons: a key has the prefix
  /// `site # "\n"` exactly when it is in the range from `site # "\n"` up to, not including,
  /// `site # "\u{0B}"` (the character after the line feed).
  public func ofSite(site : Text) : Text -> Bool {
    let low = site # "\n";
    let high = site # "\u{0B}";
    func(k) = Text.compare(k, low) != #less and Text.compare(k, high) == #less;
  };

  /// `m` without the keys of `site`.
  public func dropMap<V>(m : PureMap.Map<Text, V>, site : Text) : PureMap.Map<Text, V> {
    let mine = ofSite(site);
    var count = 0;
    for (k in PureMap.keys(m)) { if (mine(k)) count += 1 };
    let size = PureMap.size(m);
    if (count == 0) return m;
    if (count == size) return PureMap.empty();
    if (count * 2 > size) return PureMap.filter<Text, V>(m, Text.compare, func(k, _) = not mine(k));
    var r = m;
    for (k in PureMap.keys(m)) { if (mine(k)) r := PureMap.remove(r, Text.compare, k) };
    r;
  };

  /// `s` without the keys of `site`.
  public func dropSet(s : PureSet.Set<Text>, site : Text) : PureSet.Set<Text> {
    let mine = ofSite(site);
    var count = 0;
    for (k in PureSet.values(s)) { if (mine(k)) count += 1 };
    let size = PureSet.size(s);
    if (count == 0) return s;
    if (count == size) return PureSet.empty();
    if (count * 2 > size) return PureSet.filter<Text>(s, Text.compare, func(k) = not mine(k));
    var r = s;
    for (k in PureSet.values(s)) { if (mine(k)) r := PureSet.remove(r, Text.compare, k) };
    r;
  };
}
