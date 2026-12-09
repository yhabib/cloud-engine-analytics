// Measured: 4.98 heap bytes per property
//
// The heap of the side list of the custom properties (`HitProps`) of one block, per stored
// property, with 1_000_000 properties (250_000 event rows with 4 properties each).
import Bench "mo:bench";
import Array "mo:core/Array";
import Debug "mo:core/Debug";
import Nat "mo:core/Nat";
import Runtime "mo:core/Runtime";
import Prim "mo:⛔";
import HitProps "../src/HitProps";
import Hits "../src/Hits";

module {
  /// Target maximum heap bytes per stored property (the side list, chunk overhead included).
  let maxBytesPerProp : Nat = 8;

  let totalRows : Nat = 250_000;
  let propsPerRow : Nat = 4;
  let totalProps : Nat = 1_000_000;
  let batches : Nat = 5;
  let batchSize : Nat = 50_000;
  let gcRows : Nat = 16;
  let day : Nat = 20_000;
  let dayNs : Int = 86_400_000_000_000;
  let minNs : Int = 60_000_000_000;

  func gcName(phase : Text, i : Nat) : Text = "gc-" # phase # "-" # Nat.toText(i);

  public func init() : Bench.Bench {
    let bench = Bench.Bench();
    bench.name("Hit props heap size");
    bench.description("One site, one day, 1_000_000 properties (250_000 event rows with 4 properties; 4 names, 1000 values each)");

    let batchNames = Array.tabulate<Text>(batches, func(i) = "batch " # Nat.toText(i + 1));
    let gcBefore = Array.tabulate<Text>(gcRows, func(i) = gcName("before", i));
    let gcAfter = Array.tabulate<Text>(gcRows, func(i) = gcName("after", i));
    bench.rows(Array.flatten<Text>([["setup"], batchNames, gcBefore, ["drop"], gcAfter, ["verify"]]));
    bench.cols(["1M props"]);

    let site = "s";
    var hits = Hits.empty();
    var side = HitProps.empty();
    var written : Nat = 0;
    // The heap size at the start of a cell moves with the phase of the incremental GC, which runs
    // between the cells. The smallest value seen while the side list is held (the live data) is
    // compared with the smallest seen after it is dropped.
    var lowWith : Nat = 1_000_000_000_000;
    var lowAfter : Nat = 1_000_000_000_000;

    let names = ["plan", "currency", "coupon", "source"];
    let values = Array.tabulate<Text>(1000, func(i) = "value" # Nat.toText(i));
    let input : Hits.Input = {
      path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)";
      device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC"; eventName = "buy"; eventValue = "";
    };

    func isGc(row : Text, phase : Text) : Bool {
      for (i in Nat.range(0, gcRows)) { if (row == gcName(phase, i)) return true };
      false;
    };

    bench.runner(func(row, _col) {
      let heap = Prim.rts_heap_size();
      if (isGc(row, "before") or row == "drop") { if (heap < lowWith) lowWith := heap };
      if (isGc(row, "after") or row == "verify") { if (heap < lowAfter) lowAfter := heap };
      if (isGc(row, "before") or isGc(row, "after")) {
        // Garbage that makes the incremental GC run a full cycle before the next cell.
        for (_ in Nat.range(0, 2000)) {
          ignore Array.tabulate<Nat>(10_000, func(i) = i);
        };
      } else switch (row) {
        case "setup" {};
        case "drop" {
          if (HitProps.size(side, site, day) != totalProps) Runtime.trap("unexpected side list size");
          // Only the side list goes; the rows and the tables stay.
          side := HitProps.empty();
        };
        case "verify" {
          if (lowAfter >= lowWith) Runtime.trap("GC did not reclaim the dropped side list: the measure is void");
          let usedBytes : Nat = lowWith - lowAfter;
          let tenthsPerProp = (usedBytes * 10) / totalProps;
          Debug.print(
            "Hit props 1M properties: "
              # Nat.toText(usedBytes)
              # " heap bytes ("
              # Nat.toText(tenthsPerProp / 10)
              # "."
              # Nat.toText(tenthsPerProp % 10)
              # " bytes/property)",
          );
          if (usedBytes > totalProps * maxBytesPerProp) {
            Runtime.trap("heap size per property exceeded " # Nat.toText(maxBytesPerProp) # " bytes: " # Nat.toText(usedBytes / totalProps) # " bytes/property");
          };
        };
        case _ {
          let base = written;
          for (k in Nat.range(0, batchSize)) {
            let i = base + k;
            let props = Array.tabulate<(Text, Text)>(propsPerRow, func(j) = (names[j], values[(i / 4 + j * 7) % 1000]));
            let nowNs = day * dayNs + (i % 1440) * minNs;
            let (h, p) = Hits.recordWithProps(hits, side, site, "v" # Nat.toText(i % 1000), nowNs, day, day * 86_400, input, false, totalRows, props);
            hits := h;
            side := p;
          };
          written += batchSize;
        };
      };
    });
    bench;
  };
};
