import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Option "mo:core/Option";
import PureMap "mo:core/pure/Map";
import Result "mo:core/Result";
import Text "mo:core/Text";
import Types "Types";

module {
  /// Funnels per site ID, in the order they were set. A site without funnels has no entry.
  public type State = PureMap.Map<Text, [Types.Funnel]>;

  public let maxFunnels : Nat = 10;
  public let minSteps : Nat = 2;
  public let maxSteps : Nat = 8;

  public func empty() : State { PureMap.empty() };

  public func get(s : State, site : Text) : [Types.Funnel] {
    Option.get(PureMap.get(s, Text.compare, site), []);
  };

  /// Replaces the list of the site; an empty list removes the entry.
  public func set(s : State, site : Text, funnels : [Types.Funnel]) : State {
    if (funnels.size() == 0) PureMap.remove(s, Text.compare, site) else PureMap.add(s, Text.compare, site, funnels);
  };

  public func deleteSite(s : State, site : Text) : State {
    PureMap.remove(s, Text.compare, site);
  };

  /// The funnel of the site with this name (case-sensitive), if any.
  public func find(s : State, site : Text, name : Text) : ?Types.Funnel {
    Array.find<Types.Funnel>(get(s, site), func f { f.name == name });
  };

  /// Checks in this order: the count, then funnel by funnel in list order: name length, duplicate name, step count.
  public func validate(funnels : [Types.Funnel]) : Result.Result<(), Text> {
    if (funnels.size() > maxFunnels) return #err "too many funnels";
    var i = 0;
    for (f in funnels.vals()) {
      let n = f.name.size();
      if (n < 1 or n > 64) return #err("invalid funnel name: " # f.name);
      for (j in Nat.range(0, i)) {
        if (funnels[j].name == f.name) return #err("duplicate funnel name: " # f.name);
      };
      let k = f.steps.size();
      if (k < minSteps or k > maxSteps) return #err("invalid funnel steps: " # f.name);
      i += 1;
    };
    #ok;
  };
}
