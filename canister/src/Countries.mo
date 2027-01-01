import Iter "mo:core/Iter";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Store "Store";
import Types "Types";

/// Daily page views, sessions and visitors by country: site -> day of the site -> country key -> counts.
module {
  type Counts = PureMap.Map<Text, Types.KeyCount>;
  type Days = PureMap.Map<Nat, Counts>;

  public type State = PureMap.Map<Text, Days>;

  public func empty() : State = PureMap.empty<Text, Days>();

  /// Records one page view of `visitor` on `site` for day `today` with the country key `country`.
  /// Call it after `Store.recordCountedOn`, with the `Store.State` and the `Store.Counted` it returned.
  public func record(state : State, store : Store.State, site : Text, visitor : Text, today : Nat, country : Text, counted : Store.Counted) : (State, Store.State) {
    let ds = switch (PureMap.get(state, Text.compare, site)) { case (?x) x; case null PureMap.empty<Nat, Counts>() };
    let m = switch (PureMap.get(ds, Nat.compare, today)) { case (?x) x; case null PureMap.empty<Text, Types.KeyCount>() };
    let vkey = site # "\n" # visitor;
    let k = if (PureMap.size(m) >= Store.maxKeys and not PureMap.containsKey(m, Text.compare, country)) "(other)" else country;
    let c = switch (PureMap.get(m, Text.compare, k)) { case (?c) c; case null ({ views = 0; sessions = 0; visitors = 0 } : Types.KeyCount) };
    let session = Store.session(store, site);
    var next = store;
    let nc : Types.KeyCount = if (not PureMap.containsKey(session.last, Text.compare, vkey)) {
      // Over the visitor cap: a view only.
      { c with views = c.views + 1 };
    } else {
      let id = vkey # "\ncountry\n" # k;
      let was = PureSet.contains(session.seen, Text.compare, id) or Store.seenFull(session.seen);
      if (not was) next := Store.withSession(store, site, { session with seen = PureSet.add(session.seen, Text.compare, id) });
      { views = c.views + 1; sessions = c.sessions + counted.sessions; visitors = c.visitors + (if was 0 else 1) };
    };
    let nds = PureMap.add(ds, Nat.compare, today, PureMap.add(m, Text.compare, k, nc));
    (PureMap.add(state, Text.compare, site, nds), next);
  };

  /// Drops the days of `site` older than `Store.oldestDay(today)`, and the site when no day is left.
  public func pruneSite(state : State, site : Text, today : Nat) : State {
    let ?ds = PureMap.get(state, Text.compare, site) else return state;
    let oldest = Store.oldestDay(today);
    let kept = PureMap.filter<Nat, Counts>(ds, Nat.compare, func(d, _) = d >= oldest);
    if (PureMap.isEmpty(kept)) PureMap.remove(state, Text.compare, site) else PureMap.add(state, Text.compare, site, kept);
  };

  public func deleteSite(state : State, site : Text) : State = PureMap.remove(state, Text.compare, site);

  /// The country maps of `site` for the days in [from, to].
  public func maps(state : State, site : Text, from : Nat, to : Nat) : [Counts] {
    if (from > to) return [];
    switch (PureMap.get(state, Text.compare, site)) {
      case null [];
      case (?ds) Iter.toArray(Iter.map(Iter.filter(PureMap.entries(ds), func((d, _) : (Nat, Counts)) : Bool = d >= from and d <= to), func((_, m) : (Nat, Counts)) : Counts = m));
    };
  };
};
