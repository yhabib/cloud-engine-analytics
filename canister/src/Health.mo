import Types "Types";
import Version "Version";

module {
  public func status() : Text {
    "ok";
  };

  public func version() : Text {
    Version.version;
  };

  let pageBytes : Nat = 65536;

  // The wasm_memory_limit (3 GiB) and the wasm_memory_threshold (256 MiB) of canister/canister.yaml.
  public let memoryLimitBytes : Nat = 3221225472;
  public let memoryReserveBytes : Nat = 268435456;

  // True while the heap plus the reserve reaches the limit: beacons are refused then.
  public func lowMemory(heapBytes : Nat, limitBytes : Nat, reserveBytes : Nat) : Bool {
    heapBytes + reserveBytes >= limitBytes;
  };

  public func resources(isOwner : Bool, cycles : Nat, stablePages : Nat, memoryBytes : Nat, heapBytes : Nat) : ?Types.Resources {
    if (not isOwner) return null;
    ?{
      cycles;
      stableMemoryBytes = stablePages * pageBytes;
      memoryBytes;
      memoryLimitBytes = ?memoryLimitBytes;
      lowMemory = ?lowMemory(heapBytes, memoryLimitBytes, memoryReserveBytes);
    };
  };
};
