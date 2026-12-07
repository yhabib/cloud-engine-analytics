import Bench "mo:bench";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Runtime "mo:core/Runtime";
import Prim "mo:⛔";
import Hits "../src/Hits";

module {
  /// Many small blocks (1 row each): creating a block must not allocate a large fixed buffer
  /// (the old 65_320-element `[var Nat8]` took about 360 KB for each block). The limit counts all
  /// allocation, garbage of map updates included, so it is deliberately loose.
  let maxBytesPerBlock : Nat = 150_000;
  let maxBytesPerHotHit : Nat = 5_000;
  let sites : Nat = 300;
  let dayNs : Int = 86_400_000_000_000;

  public func init() : Bench.Bench {
    let bench = Bench.Bench();
    bench.name("Hits small blocks allocation");
    bench.description("300 sites with 1 row each on a past day (buffers frozen by resetDay); allocation for each block must stay small");
    bench.rows(["record", "resetDay", "hot record", "check"]);
    bench.cols(["300 blocks"]);

    var hits = Hits.empty();
    let allocBefore = Prim.rts_total_allocation();
    let input : Hits.Input = {
      path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)";
      ref = "(none)"; device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
      eventName = ""; eventValue = "";
    };

    bench.runner(func(row, _col) {
      switch (row) {
        case "record" {
          for (i in Nat.range(0, sites)) {
            hits := Hits.record(hits, "site" # Nat.toText(i), "v", 5 * dayNs, input, true, Hits.maxRowsPerDay);
          };
        };
        case "resetDay" { hits := Hits.resetDay(hits, 6) };
        case "hot record" {
          // Hot path: hits on the current day with many sites and past blocks kept must not
          // walk or rebuild the map of all blocks (it cost about 100 KB for each hit).
          // The first pass creates the day-6 blocks; only the second pass is measured.
          for (i in Nat.range(0, 100)) {
            hits := Hits.record(hits, "site" # Nat.toText(i), "w", 6 * dayNs, input, true, Hits.maxRowsPerDay);
          };
          let before = Prim.rts_total_allocation();
          for (i in Nat.range(0, 100)) {
            hits := Hits.record(hits, "site" # Nat.toText(i), "w", 6 * dayNs, input, true, Hits.maxRowsPerDay);
          };
          let perHit = (Prim.rts_total_allocation() - before) / 100;
          if (perHit > maxBytesPerHotHit) Runtime.trap("allocated bytes per hot record too large: " # Nat.toText(perHit));
        };
        case _ {
          let used : Nat = Prim.rts_total_allocation() - allocBefore;
          if (Hits.days(hits, "site0").size() != 2) Runtime.trap("missing block");
          if (used > sites * maxBytesPerBlock) {
            Runtime.trap("allocated bytes per block too large: " # Nat.toText(used / sites));
          };
        };
      };
    });
    bench;
  };
};
