import Bench "mo:bench";
import Array "mo:core/Array";
import Char "mo:core/Char";
import Nat32 "mo:core/Nat32";
import Text "mo:core/Text";
import Debug "mo:core/Debug";
import Nat "mo:core/Nat";
import Runtime "mo:core/Runtime";
import Prim "mo:⛔";
import HitProps "../src/HitProps";
import Hits "../src/Hits";

// Measured: about 25 heap bytes per row (24-byte version-4 rows with a country, chunk overhead included)
module {
  /// Target maximum heap bytes per stored row, chunk overhead included.
  let maxBytesPerRow : Nat = 50;

  let totalRows : Nat = 1_000_000;
  let batches : Nat = 20;
  let batchSize : Nat = 50_000;
  let day : Nat = 20_000;
  let dayNs : Int = 86_400_000_000_000;
  let minNs : Int = 60_000_000_000;

  public func init() : Bench.Bench {
    let bench = Bench.Bench();
    bench.name("Hits row heap size");
    bench.description("One site, one day, 1_000_000 rows (1000 paths, 50 referrers, 250 countries, 1000 events, 1000 values, 100000 visitors)");

    let batchNames = Array.tabulate<Text>(batches, func(i) = "batch " # Nat.toText(i + 1));
    bench.rows(Array.concat(["setup"], Array.concat(batchNames, ["resetDay", "gc1", "measure", "drop", "gc2", "verify"])));
    bench.cols(["1M rows"]);

    let site = "s";
    var hits = Hits.empty();
    var heapWithHits : Nat = 0;
    var written : Nat = 0;

    let paths = Array.tabulate<Text>(1000, func(i) = "/p" # Nat.toText(i));
    let referrers = Array.tabulate<Text>(50, func(i) = "ref" # Nat.toText(i) # ".example");
    let utmSources = Array.tabulate<Text>(20, func(i) = "src" # Nat.toText(i));
    let utmMediums = ["organic", "cpc", "email", "social", "(none)"];
    let utmCampaigns = Array.tabulate<Text>(20, func(i) = "cmp" # Nat.toText(i));
    let refs = Array.tabulate<Text>(20, func(i) = "r" # Nat.toText(i));
    let devices = ["desktop", "mobile", "tablet"];
    let browsers = ["chrome", "firefox", "safari", "edge"];
    let oses = ["linux", "macos", "windows", "ios", "android"];
    let languages = ["en", "fr", "de", "es", "ja", "zh"];
    let timeZones = ["UTC", "America/New_York", "Europe/Paris", "Asia/Tokyo"];
    let countries = Array.tabulate<Text>(250, func(i) = Text.fromChar(Char.fromNat32(Nat32.fromNat(65 + i / 26))) # Text.fromChar(Char.fromNat32(Nat32.fromNat(65 + i % 26))));
    let eventNames = Array.tabulate<Text>(1000, func(i) = "ev" # Nat.toText(i));
    let eventValues = Array.tabulate<Text>(1000, func(i) = "val" # Nat.toText(i));

    bench.runner(func(row, _col) {
      switch (row) {
        case "setup" {};
        case "resetDay" {
          // Drop the current-day visitor map so the heap holds only the stored block.
          hits := Hits.resetDay(hits, day + 1);
        };
        case ("gc1" or "gc2") {
          // Trigger a full incremental GC cycle so mops bench's waitForGcPause
          // completes reclamation before the next measurement cell.
          for (_ in Nat.range(0, 8000)) {
            ignore Array.tabulate<Nat>(10_000, func(i) = i);
          };
        };
        case "measure" {
          let ds = Hits.days(hits, site);
          if (ds.size() != 1 or ds[0].rows != totalRows or ds[0].full) {
            Runtime.trap("unexpected block state");
          };
          heapWithHits := Prim.rts_heap_size();
        };
        case "drop" {
          hits := Hits.empty();
        };
        case "verify" {
          let heapAfterDrop = Prim.rts_heap_size();
          if (heapAfterDrop >= heapWithHits) Runtime.trap("GC did not reclaim the dropped state: the measure is void");
          let usedBytes : Nat = heapWithHits - heapAfterDrop;
          let tenthsPerRow = (usedBytes * 10) / totalRows;
          Debug.print(
            "Hits 1M rows: "
              # Nat.toText(usedBytes)
              # " heap bytes ("
              # Nat.toText(tenthsPerRow / 10)
              # "."
              # Nat.toText(tenthsPerRow % 10)
              # " bytes/row)",
          );
          if (usedBytes > totalRows * maxBytesPerRow) {
            Runtime.trap(
              "heap size per row exceeded "
                # Nat.toText(maxBytesPerRow)
                # " bytes: "
                # Nat.toText(usedBytes / totalRows)
                # " bytes/row",
            );
          };
        };
        case _ {
          let base = written;
          for (k in Nat.range(0, batchSize)) {
            let i = base + k;
            let isEvent = (i % 4 == 3);
            let visitorIdx = i % 100_000;
            let isFirstVisit = i < 100_000;
            let input : Hits.Input = {
              path = paths[i % 1000];
              referrer = referrers[i % 50];
              utmSource = utmSources[i % 20];
              utmMedium = utmMediums[i % 5];
              utmCampaign = utmCampaigns[i % 20];
              ref = refs[i % 20];
              device = devices[i % 3];
              browser = browsers[i % 4];
              os = oses[i % 5];
              language = languages[i % 6];
              timeZone = timeZones[i % 4];
              eventName = if isEvent eventNames[i % 1000] else "";
              eventValue = if isEvent eventValues[(i / 4) % 1000] else "";
            };
            let nowNs = day * dayNs + (i % 1440) * minNs;
            let (h, _) = Hits.recordWithCountry(
              hits,
              HitProps.empty(),
              site,
              "v" # Nat.toText(visitorIdx),
              nowNs,
              day,
              day * 86_400,
              input,
              countries[i % 250],
              not isEvent and isFirstVisit,
              totalRows,
              [],
            );
            hits := h;
          };
          written += batchSize;
        };
      };
    });
    bench;
  };
};
