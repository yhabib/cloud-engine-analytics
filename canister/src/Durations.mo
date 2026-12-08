import List "mo:core/List";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Store "Store";
import Types "Types";

/// The sum of the session durations in seconds for each site and day.
module {
  /// Site ID -> day number -> seconds.
  public type State = PureMap.Map<Text, PureMap.Map<Nat, Nat>>;

  public func empty() : State = PureMap.empty<Text, PureMap.Map<Nat, Nat>>();

  /// Adds `seconds` to the sum of `site` and `day`; the day gets an entry even when it adds 0.
  public func add(s : State, site : Text, day : Nat, seconds : Nat) : State {
    let days = switch (PureMap.get(s, Text.compare, site)) {
      case (?ds) ds;
      case null PureMap.empty<Nat, Nat>();
    };
    let sum = switch (PureMap.get(days, Nat.compare, day)) {
      case (?n) n;
      case null 0;
    };
    PureMap.add(s, Text.compare, site, PureMap.add(days, Nat.compare, day, sum + seconds));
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

  /// Drops the days of `site` before `Store.oldestDay(today)`, and the site when none is left.
  public func pruneSite(s : State, site : Text, today : Nat) : State {
    let ?days = PureMap.get(s, Text.compare, site) else return s;
    let oldest = Store.oldestDay(today);
    let kept = PureMap.filter<Nat, Nat>(days, Nat.compare, func(d, _) = d >= oldest);
    if (PureMap.isEmpty(kept)) PureMap.remove(s, Text.compare, site) else PureMap.add(s, Text.compare, site, kept);
  };

  public func deleteSite(s : State, site : Text) : State = PureMap.remove(s, Text.compare, site);

  /// The days of `site` in `from..to` that have a sum, ascending.
  public func rows(s : State, site : Text, from : Nat, to : Nat) : [Types.DurationRow] {
    if (from > to) return [];
    let ?days = PureMap.get(s, Text.compare, site) else return [];
    let acc = List.empty<Types.DurationRow>();
    label range for ((day, seconds) in PureMap.entries(days)) {
      if (day > to) break range;
      if (day >= from) List.add(acc, { day; seconds });
    };
    List.toArray(acc);
  };
}
