import Array "mo:core/Array";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Store "Store";
import Types "Types";

/// Engaged seconds, scroll depth and the number of first beacons per site, UTC day and path key.
module {
  public type Sums = { seconds : Nat; depth : Nat; count : Nat };
  /// Site ID -> UTC day -> path key -> sums.
  public type State = PureMap.Map<Text, PureMap.Map<Nat, PureMap.Map<Text, Sums>>>;

  public func empty() : State = PureMap.empty<Text, PureMap.Map<Nat, PureMap.Map<Text, Sums>>>();

  /// Adds `seconds` and `depth` to the sums of `site`, `day` and `path`; `count` goes up by 1 when `first`.
  public func add(s : State, site : Text, day : Nat, path : Text, seconds : Nat, depth : Nat, first : Bool) : State {
    let days = switch (PureMap.get(s, Text.compare, site)) {
      case (?d) d;
      case null PureMap.empty<Nat, PureMap.Map<Text, Sums>>();
    };
    let paths = switch (PureMap.get(days, Nat.compare, day)) {
      case (?p) p;
      case null PureMap.empty<Text, Sums>();
    };
    let old = switch (PureMap.get(paths, Text.compare, path)) {
      case (?o) o;
      case null ({ seconds = 0; depth = 0; count = 0 } : Sums);
    };
    let next : Sums = { seconds = old.seconds + seconds; depth = old.depth + depth; count = old.count + (if first 1 else 0) };
    PureMap.add(s, Text.compare, site, PureMap.add(days, Nat.compare, day, PureMap.add(paths, Text.compare, path, next)));
  };

  /// Drops the days before `Store.oldestDay(today)` and the sites left without a day.
  public func prune(s : State, today : Nat) : State {
    let oldest = Store.oldestDay(today);
    var out = s;
    for ((site, days) in PureMap.entries(s)) {
      var kept = days;
      // Entries are ordered by day, so only the expired prefix needs pruning.
      label expired for ((day, _) in PureMap.entries(days)) {
        if (day >= oldest) break expired;
        kept := PureMap.remove(kept, Nat.compare, day);
      };
      if (PureMap.isEmpty(kept)) {
        out := PureMap.remove(out, Text.compare, site);
      } else if (PureMap.size(kept) != PureMap.size(days)) {
        out := PureMap.add(out, Text.compare, site, kept);
      };
    };
    out;
  };

  public func deleteSite(s : State, site : Text) : State = PureMap.remove(s, Text.compare, site);

  /// For each of `keys`, in the given order, the sums over the days `from..to`; a key without
  /// an entry in the range has no row.
  public func rows(s : State, site : Text, from : Nat, to : Nat, keys : [Text]) : [Types.EngagementRow] {
    if (from > to) return [];
    let ?days = PureMap.get(s, Text.compare, site) else return [];
    let inRange = List.empty<PureMap.Map<Text, Sums>>();
    label range for ((day, paths) in PureMap.entries(days)) {
      if (day > to) break range;
      if (day >= from) List.add(inRange, paths);
    };
    let maps = List.toArray(inRange);
    let out = List.empty<Types.EngagementRow>();
    for (key in keys.vals()) {
      var seconds = 0;
      var depth = 0;
      var count = 0;
      var found = false;
      for (paths in maps.vals()) {
        switch (PureMap.get(paths, Text.compare, key)) {
          case (?v) { found := true; seconds += v.seconds; depth += v.depth; count += v.count };
          case null {};
        };
      };
      if found List.add(out, { key; seconds; depth; count });
    };
    List.toArray(out);
  };
}
