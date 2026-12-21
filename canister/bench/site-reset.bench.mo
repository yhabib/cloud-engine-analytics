import Bench "mo:bench";
import Array "mo:core/Array";
import InternetComputer "mo:core/InternetComputer";
import Nat "mo:core/Nat";
import Nat64 "mo:core/Nat64";
import Runtime "mo:core/Runtime";
import Store "../src/Store";
import Types "../src/Types";

// Measured with the session state of 20000 visitors of one day (one page view each):
//   reset of another site: 1458316018 instructions, reset of the site itself: 1198504828.
// Before SiteKeys (a PureMap.filter with Text.startsWith over each map) it was 20298698290.
module {
  /// Most instructions one midnight reset may use here. A message has 40 billion.
  let limit : Nat64 = 2_500_000_000;
  let batch : Nat = 2_000;
  let batches : Nat = 10;

  public func init() : Bench.Bench {
    let bench = Bench.Bench();
    bench.name("Store.resetSite");
    bench.description("The midnight reset with the session state of 20000 visitors of one day");
    let fills = Array.tabulate<Text>(batches, func(i) = "fill " # Nat.toText(i + 1));
    bench.rows(Array.concat(fills, ["reset of another site", "reset of the site"]));
    bench.cols(["instructions"]);

    var s = Store.empty();
    var n = 0;
    func fill() {
      for (_ in Nat.range(0, batch)) {
        // The visitor key of the canister is 64 hex digits; the number goes first so that keys differ early.
        let v = Nat.toText((n * 7919) % 1_000_003) # "x0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
        let hit : Types.Hit = {
          name = Types.pageview; path = "/p" # Nat.toText(n % 900); referrer = "r" # Nat.toText(n % 90) # ".example";
          utmSource = "s" # Nat.toText(n % 50); utmMedium = "m" # Nat.toText(n % 5); utmCampaign = "c" # Nat.toText(n % 20);
          ref = "f" # Nat.toText(n % 20); device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "Europe/Zurich";
        };
        s := Store.recordCounted(s, "site", v, 1_000_000_000 * n, hit, Store.maxVisitorsPerDay).0;
        n += 1;
      };
    };
    func measure(site : Text) {
      if (n != batch * batches) Runtime.trap("the fill is not complete");
      let used = InternetComputer.countInstructions(func() { ignore Store.resetSite(s, site, 1) });
      if (used > limit) Runtime.trap("the reset used " # Nat64.toText(used) # " instructions, more than " # Nat64.toText(limit));
    };
    bench.runner(func(row, _col) {
      switch (row) {
        case "reset of another site" measure("other");
        case "reset of the site" measure("site");
        case _ fill();
      };
    });
    bench;
  };
};
