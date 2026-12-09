import Bench "mo:bench";
import Array "mo:core/Array";
import Blob "mo:core/Blob";
import Debug "mo:core/Debug";
import InternetComputer "mo:core/InternetComputer";
import Nat "mo:core/Nat";
import Nat64 "mo:core/Nat64";
import Nat8 "mo:core/Nat8";
import VarArray "mo:core/VarArray";
import Runtime "mo:core/Runtime";
import Geo "../src/Geo";

// One country() call on a table of 400000 IPv4 and 400000 IPv6 records.
module {
  /// Most instructions one country() call may use, measured in a message of its own after one untimed
  /// warm-up call. The first access to each 64 KiB heap page in a message is charged extra, so the
  /// warm-up touches the same pages first and the measured call shows the cost of the lookup itself.
  let limit : Nat64 = 200_000;
  let records : Nat = 400_000;

  // byte j of the big-endian value v of len bytes
  func byteOf(v : Nat, len : Nat, j : Nat) : Nat8 = Nat8.fromNat((v / (256 ** (len - 1 - j))) % 256);

  public func init() : Bench.Bench {
    let bench = Bench.Bench();
    bench.name("Geo lookup");
    bench.description("A table of 400000 IPv4 records (starts i * 10000) and 400000 IPv6 records (starts i * 2^40), countries alternating US and DE");
    let batch : Nat = 25_000;
    let batches = records / batch;
    bench.rows(Array.concat(Array.tabulate<Text>(batches, func(i) = "fill " # Nat.toText(i + 1)), ["build", "ipv4", "ipv6"]));
    bench.cols(["1 lookup"]);

    var table : Geo.Table = Geo.empty;
    var v4Bytes = VarArray.repeat<Nat8>(0, 6 * records);
    var v6Bytes = VarArray.repeat<Nat8>(0, 10 * records);
    var filled = 0;

    func cc(i : Nat) : [Nat8] = if (i % 2 == 0) [85, 83] else [68, 69]; // US, DE

    bench.runner(func(row, _col) {
      if (row == "build") {
        if (filled != records) Runtime.trap("the fill is not complete");
        table := { version = "bench"; v4 = Blob.fromVarArray(v4Bytes); v6 = Blob.fromVarArray(v6Bytes) };
        v4Bytes := [var];
        v6Bytes := [var];
        let i = Geo.info(table);
        if (i.ipv4Records != records or i.ipv6Records != records) Runtime.trap("unexpected table");
      } else if (row == "ipv4") {
        if (table.v4.size() == 0) Runtime.trap("the setup is not done");
        // record 200000 starts at 2000000000 and is "US"; the address is inside it
        var result : ?Text = null;
        ignore Geo.country(table, "119.53.148.100"); // warm-up, not measured
        let n = InternetComputer.countInstructions(func() { result := Geo.country(table, "119.53.148.100") });
        Debug.print("geo ipv4: " # Nat64.toText(n) # " instructions");
        if (result != ?"US") Runtime.trap("unexpected country for ipv4");
        if (n > limit) Runtime.trap("geo ipv4 used " # Nat64.toText(n) # " instructions, more than " # Nat64.toText(limit));
      } else if (row == "ipv6") {
        if (table.v6.size() == 0) Runtime.trap("the setup is not done");
        // record 200001 starts at 200001 * 2^40 and is "DE"
        var result : ?Text = null;
        ignore Geo.country(table, "30d:4100:0:0:0:0:0:1"); // warm-up, not measured
        let n = InternetComputer.countInstructions(func() { result := Geo.country(table, "30d:4100:0:0:0:0:0:1") });
        Debug.print("geo ipv6: " # Nat64.toText(n) # " instructions");
        if (result != ?"DE") Runtime.trap("unexpected country for ipv6");
        if (n > limit) Runtime.trap("geo ipv6 used " # Nat64.toText(n) # " instructions, more than " # Nat64.toText(limit));
      } else {
        var i = filled;
        let stop = Nat.min(filled + batch, records);
        while (i < stop) {
          let c = cc(i);
          for (j in Nat.range(0, 4)) { v4Bytes[6 * i + j] := byteOf(i * 10_000, 4, j) };
          v4Bytes[6 * i + 4] := c[0];
          v4Bytes[6 * i + 5] := c[1];
          for (j in Nat.range(0, 8)) { v6Bytes[10 * i + j] := byteOf(i * 2 ** 40, 8, j) };
          v6Bytes[10 * i + 8] := c[0];
          v6Bytes[10 * i + 9] := c[1];
          i += 1;
        };
        filled := stop;
      };
    });
    bench;
  };
};
