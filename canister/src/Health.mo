import Runtime "mo:core/Runtime";
import Types "Types";

module {
  public func status() : Text {
    "ok";
  };

  public func version() : Text {
    Runtime.trap("not implemented");
  };

  let pageBytes : Nat = 65536;

  public func resources(isOwner : Bool, cycles : Nat, stablePages : Nat, memoryBytes : Nat) : ?Types.Resources {
    if (not isOwner) return null;
    ?{ cycles; stableMemoryBytes = stablePages * pageBytes; memoryBytes };
  };
};
