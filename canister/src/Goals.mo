import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Option "mo:core/Option";
import PureMap "mo:core/pure/Map";
import Result "mo:core/Result";
import Text "mo:core/Text";
import Types "Types";

module {
  /// Goals per site ID, in the order they were set. A site without goals has no entry.
  public type State = PureMap.Map<Text, [Types.Goal]>;

  public let maxGoals : Nat = 20;

  public func empty() : State { PureMap.empty() };

  public func get(s : State, site : Text) : [Types.Goal] {
    Option.get(PureMap.get(s, Text.compare, site), []);
  };

  /// Replaces the list of the site; an empty list removes the entry.
  public func set(s : State, site : Text, goals : [Types.Goal]) : State {
    if (goals.size() == 0) PureMap.remove(s, Text.compare, site) else PureMap.add(s, Text.compare, site, goals);
  };

  public func deleteSite(s : State, site : Text) : State {
    PureMap.remove(s, Text.compare, site);
  };

  func validCurrency(c : Text) : Bool {
    var n = 0;
    for (ch in c.chars()) {
      if (ch < 'A' or ch > 'Z') return false;
      n += 1;
    };
    n == 3;
  };

  /// Checks in this order: the count, then goal by goal in list order: name length, duplicate name, currency.
  public func validate(goals : [Types.Goal]) : Result.Result<(), Text> {
    if (goals.size() > maxGoals) return #err "too many goals";
    var i = 0;
    for (g in goals.vals()) {
      let n = g.name.size();
      if (n < 1 or n > 64) return #err("invalid goal name: " # g.name);
      for (j in Nat.range(0, i)) {
        if (goals[j].name == g.name) return #err("duplicate goal name: " # g.name);
      };
      switch (g.currency) {
        case (?c) if (not validCurrency(c)) return #err("invalid goal currency: " # c);
        case null {};
      };
      i += 1;
    };
    #ok;
  };
}
