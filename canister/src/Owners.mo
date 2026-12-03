import Array "mo:core/Array";
import Principal "mo:core/Principal";
import Result "mo:core/Result";

module {
  /// Drops the anonymous principal and duplicates, keeping first-occurrence order.
  public func normalize(owners : [Principal]) : [Principal] {
    var seen : [Principal] = [];
    for (p in owners.vals()) {
      if (not Principal.isAnonymous(p) and not isOwner(seen, p)) {
        seen := Array.concat(seen, [p]);
      };
    };
    seen;
  };

  public func isOwner(owners : [Principal], p : Principal) : Bool {
    for (o in owners.vals()) {
      if (o == p) return true;
    };
    false;
  };

  /// Appends p unless already present; rejects the anonymous principal.
  public func add(owners : [Principal], p : Principal) : Result.Result<[Principal], Text> {
    if (Principal.isAnonymous(p)) return #err "invalid owner";
    if (isOwner(owners, p)) return #ok owners;
    #ok(Array.concat(owners, [p]));
  };

  /// Drops p, keeping order; unchanged if absent; rejects emptying the list.
  public func remove(owners : [Principal], p : Principal) : Result.Result<[Principal], Text> {
    if (not isOwner(owners, p)) return #ok owners;
    let rest = Array.filter<Principal>(owners, func(o) { o != p });
    if (rest.size() == 0) return #err "cannot remove the last owner";
    #ok rest;
  };
};
