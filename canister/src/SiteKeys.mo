import Nat "mo:core/Nat";
import Text "mo:core/Text";
import Types "mo:core/Types";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";

/// Up to v0.2.2, the session state had one map for all sites, with keys that start with
/// `site # "\n"`. This module splits such a map into one map for each site, for the upgrade.
///
/// The keys of one site are one range of the sorted keys, because each character of a site ID is
/// larger than the line feed. So the split cuts the red-black tree at the end of the range and uses
/// the parts again. It copies no key and makes only some new nodes for each site, so an upgrade of a
/// full canister needs almost no extra memory. The only walk over all entries counts them.
module {
  // The part of a key before the line feed.
  func siteOf(key : Text) : Text {
    let ?site = Text.split(key, #char '\n').next() else return key;
    site;
  };

  // --- maps ---

  type Tree<V> = Types.Pure.Map.Tree<Text, V>;

  func mapRed<V>(t : Tree<V>) : Bool = switch t { case (#red _) true; case _ false };

  func mapBlack<V>(t : Tree<V>) : Tree<V> = switch t { case (#red(l, k, v, r)) #black(l, k, v, r); case _ t };

  // The number of black nodes on each path from the root to a leaf.
  func mapHeight<V>(t : Tree<V>) : Nat = switch t {
    case (#leaf) 0;
    case (#red(l, _, _, _)) mapHeight(l);
    case (#black(l, _, _, _)) mapHeight(l) + 1;
  };

  func mapSize<V>(t : Tree<V>) : Nat = switch t {
    case (#leaf) 0;
    case (#red(l, _, _, r)) mapSize(l) + 1 + mapSize(r);
    case (#black(l, _, _, r)) mapSize(l) + 1 + mapSize(r);
  };

  // One tree of `l`, the entry and `r`, in this order. Both roots are black.
  func mapJoin<V>(l : Tree<V>, k : Text, v : V, r : Tree<V>) : Tree<V> {
    let hl = mapHeight(l);
    let hr = mapHeight(r);
    // Down the right side of the higher tree `t` to a black node of height `hr`. The new red node goes there.
    func right(t : Tree<V>, h : Nat) : Tree<V> {
      if (h == hr and not mapRed(t)) return #red(t, k, v, r);
      switch t {
        case (#red(a, xk, xv, b)) #red(a, xk, xv, right(b, h));
        case (#black(a, xk, xv, b)) switch (right(b, Nat.sub(h, 1))) {
          case (#red(c, yk, yv, #red(d, zk, zv, e))) #red(#black(a, xk, xv, c), yk, yv, #black(d, zk, zv, e));
          case n #black(a, xk, xv, n);
        };
        case (#leaf) #red(#leaf, k, v, r);
      };
    };
    func left(t : Tree<V>, h : Nat) : Tree<V> {
      if (h == hl and not mapRed(t)) return #red(l, k, v, t);
      switch t {
        case (#red(a, xk, xv, b)) #red(left(a, h), xk, xv, b);
        case (#black(a, xk, xv, b)) switch (left(a, Nat.sub(h, 1))) {
          case (#red(#red(c, yk, yv, d), zk, zv, e)) #red(#black(c, yk, yv, d), zk, zv, #black(e, xk, xv, b));
          case n #black(n, xk, xv, b);
        };
        case (#leaf) #red(l, k, v, #leaf);
      };
    };
    mapBlack(if (hl >= hr) right(l, hl) else left(r, hr));
  };

  // The entries with a key below `high`, and the other entries.
  func mapSplit<V>(t : Tree<V>, high : Text) : (Tree<V>, Tree<V>) {
    let (l, k, v, r) = switch t {
      case (#leaf) return (#leaf, #leaf);
      case (#red n) n;
      case (#black n) n;
    };
    if (Text.compare(k, high) == #less) {
      let (a, b) = mapSplit(r, high);
      (mapJoin(mapBlack(l), k, v, a), b);
    } else {
      let (a, b) = mapSplit(l, high);
      (a, mapJoin(b, k, v, mapBlack(r)));
    };
  };

  /// The entries of `m` by site. The keys do not change.
  public func splitMap<V>(m : PureMap.Map<Text, V>) : PureMap.Map<Text, PureMap.Map<Text, V>> {
    var out = PureMap.empty<Text, PureMap.Map<Text, V>>();
    var rest = m.root;
    loop {
      let ?(first, _) = PureMap.minEntry<Text, V>({ root = rest; size = 0 }) else return out;
      let site = siteOf(first);
      let (mine, others) = mapSplit(rest, site # "\u{0B}");
      // `mine` has at least `first`, so the loop ends.
      out := PureMap.add(out, Text.compare, site, { root = mine; size = mapSize(mine) });
      rest := others;
    };
  };

  // --- sets ---

  type Keys = Types.Pure.Set.Tree<Text>;

  func setRed(t : Keys) : Bool = switch t { case (#red _) true; case _ false };

  func setBlack(t : Keys) : Keys = switch t { case (#red(l, k, r)) #black(l, k, r); case _ t };

  // The number of black nodes on each path from the root to a leaf.
  func setHeight(t : Keys) : Nat = switch t {
    case (#leaf) 0;
    case (#red(l, _, _)) setHeight(l);
    case (#black(l, _, _)) setHeight(l) + 1;
  };

  func setSize(t : Keys) : Nat = switch t {
    case (#leaf) 0;
    case (#red(l, _, r)) setSize(l) + 1 + setSize(r);
    case (#black(l, _, r)) setSize(l) + 1 + setSize(r);
  };

  // One tree of `l`, the entry and `r`, in this order. Both roots are black.
  func setJoin(l : Keys, k : Text, r : Keys) : Keys {
    let hl = setHeight(l);
    let hr = setHeight(r);
    // Down the right side of the higher tree `t` to a black node of height `hr`. The new red node goes there.
    func right(t : Keys, h : Nat) : Keys {
      if (h == hr and not setRed(t)) return #red(t, k, r);
      switch t {
        case (#red(a, x, b)) #red(a, x, right(b, h));
        case (#black(a, x, b)) switch (right(b, Nat.sub(h, 1))) {
          case (#red(c, y, #red(d, z, e))) #red(#black(a, x, c), y, #black(d, z, e));
          case n #black(a, x, n);
        };
        case (#leaf) #red(#leaf, k, r);
      };
    };
    func left(t : Keys, h : Nat) : Keys {
      if (h == hl and not setRed(t)) return #red(l, k, t);
      switch t {
        case (#red(a, x, b)) #red(left(a, h), x, b);
        case (#black(a, x, b)) switch (left(a, Nat.sub(h, 1))) {
          case (#red(#red(c, y, d), z, e)) #red(#black(c, y, d), z, #black(e, x, b));
          case n #black(n, x, b);
        };
        case (#leaf) #red(l, k, #leaf);
      };
    };
    setBlack(if (hl >= hr) right(l, hl) else left(r, hr));
  };

  // The entries with a key below `high`, and the other entries.
  func setSplit(t : Keys, high : Text) : (Keys, Keys) {
    let (l, k, r) = switch t {
      case (#leaf) return (#leaf, #leaf);
      case (#red n) n;
      case (#black n) n;
    };
    if (Text.compare(k, high) == #less) {
      let (a, b) = setSplit(r, high);
      (setJoin(setBlack(l), k, a), b);
    } else {
      let (a, b) = setSplit(l, high);
      (a, setJoin(b, k, setBlack(r)));
    };
  };

  /// The elements of `s` by site. The elements do not change.
  public func splitSet(s : PureSet.Set<Text>) : PureMap.Map<Text, PureSet.Set<Text>> {
    var out = PureMap.empty<Text, PureSet.Set<Text>>();
    var rest = s.root;
    loop {
      let ?first = PureSet.min<Text>({ root = rest; size = 0 }) else return out;
      let site = siteOf(first);
      let (mine, others) = setSplit(rest, site # "\u{0B}");
      // `mine` has at least `first`, so the loop ends.
      out := PureMap.add(out, Text.compare, site, { root = mine; size = setSize(mine) });
      rest := others;
    };
  };
};
