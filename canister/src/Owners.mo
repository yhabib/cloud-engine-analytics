import Array "mo:core/Array";
import Principal "mo:core/Principal";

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
};
