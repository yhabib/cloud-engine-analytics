import Types "Types";

module {
  public func status() : Text {
    "ok";
  };

  let pageBytes : Nat = 65536;

  public func resources(isOwner : Bool, cycles : Nat, stablePages : Nat, memoryBytes : Nat) : ?Types.Resources {
    if (not isOwner) return null;
    ?{ cycles; stableMemoryBytes = stablePages * pageBytes; memoryBytes };
  };
};
