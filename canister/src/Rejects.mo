import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Store "Store";

module {
  /// Site ID -> UTC day number -> count.
  public type State = PureMap.Map<Text, PureMap.Map<Nat, Nat>>;

  public func empty() : State = PureMap.empty<Text, PureMap.Map<Nat, Nat>>();

  public func record(s : State, site : Text, today : Nat) : State {
    let days = switch (PureMap.get(s, Text.compare, site)) {
      case (?ds) ds;
      case null PureMap.empty<Nat, Nat>();
    };
    let oldest = Store.oldestDay(today);
    var kept = days;
    // Entries are ordered by day, so only the expired prefix needs pruning.
    label expired for ((day, _) in PureMap.entries(days)) {
      if (day >= oldest) break expired;
      kept := PureMap.remove(kept, Nat.compare, day);
    };
    let count = switch (PureMap.get(kept, Nat.compare, today)) {
      case (?n) n;
      case null 0;
    };
    PureMap.add(s, Text.compare, site, PureMap.add(kept, Nat.compare, today, count + 1));
  };

  public func total(s : State, site : Text, from : Nat, to : Nat) : Nat {
    if (from > to) return 0;
    let ?days = PureMap.get(s, Text.compare, site) else return 0;
    var sum = 0;
    label range for ((day, count) in PureMap.entries(days)) {
      if (day > to) break range;
      if (day >= from) sum += count;
    };
    sum;
  };

  public func deleteSite(s : State, site : Text) : State = PureMap.remove(s, Text.compare, site);
}
