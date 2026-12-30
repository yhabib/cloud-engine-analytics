import Bench "mo:bench";
import Array "mo:core/Array";
import Blob "mo:core/Blob";
import InternetComputer "mo:core/InternetComputer";
import Nat "mo:core/Nat";
import Nat64 "mo:core/Nat64";
import PureMap "mo:core/pure/Map";
import Runtime "mo:core/Runtime";
import Text "mo:core/Text";
import VarArray "mo:core/VarArray";
import Countries "../src/Countries";
import Durations "../src/Durations";
import HitProps "../src/HitProps";
import HitRevenue "../src/HitRevenue";
import Hits "../src/Hits";
import Live "../src/Live";
import SiteReset "../src/SiteReset";
import Store "../src/Store";
import Types "../src/Types";

// Measured (one page view for each visitor, through the calls of `http_request_update`):
//   2 x 20000: one site 4649052 instructions, all sites 9059472.
//   5 x 20000: one site 4904494 instructions, all sites 22566811.
// With one session map for all sites (v0.2.2), measured in a PocketIC canister, where a message has 40 billion:
//   2 x 20000: one site 21.8 billion, all sites in one message: over 40 billion, a trap.
//   5 x 20000: one site 30.6 billion, all sites in one message: a trap.
//   2 x 100000: one site: a trap. Now it is 8 million, and 17 million for both sites.
module {
  /// Most instructions the reset of all sites may use here.
  let limit : Nat64 = 100_000_000;
  let batches : Nat = 20;
  let day : Nat = 20_000;
  // Sites and visitors of each site, one page view each.
  let sizes : [(Text, Nat, Nat)] = [("2 x 20000", 2, 20_000), ("5 x 20000", 5, 20_000)];

  public func init() : Bench.Bench {
    let bench = Bench.Bench();
    bench.name("SiteReset.run with several busy sites");
    bench.description("The midnight reset when each site has the same number of visitors that day");
    let fills = Array.tabulate<Text>(batches, func(i) = "fill " # Nat.toText(i + 1));
    bench.rows(Array.concat(fills, ["reset of one site", "reset of all sites"]));
    bench.cols(Array.map<(Text, Nat, Nat), Text>(sizes, func(c) = c.0));

    let empty : SiteReset.State = {
      days = Store.empty(); countries = Countries.empty(); live = Live.empty(); hits = Hits.empty(); hitProps = HitProps.empty();
      hitRevenue = HitRevenue.empty(); durations = Durations.empty(); salts = PureMap.empty();
    };
    let states = VarArray.repeat<SiteReset.State>(empty, sizes.size());
    let counts = VarArray.repeat<Nat>(0, sizes.size());

    func siteId(i : Nat) : Text = "site-" # Nat.toText(i);

    // One page view, with the calls of `http_request_update`.
    func view(s : SiteReset.State, site : Text, n : Nat) : SiteReset.State {
      // The visitor key of the canister is 64 hex digits; the number goes first so that keys differ early.
      let v = Nat.toText((n * 7919) % 1_000_003) # "x0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
      let now = (day * 86_400 + n / 2) * 1_000_000_000;
      let hit : Types.Hit = {
        name = Types.pageview; path = "/p" # Nat.toText(n % 900); referrer = "r" # Nat.toText(n % 90) # ".example";
        utmSource = "s" # Nat.toText(n % 50); utmMedium = "m" # Nat.toText(n % 5); utmCampaign = "c" # Nat.toText(n % 20);
        ref = "f" # Nat.toText(n % 20); device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "Europe/Zurich";
      };
      let (d1, counted) = Store.recordCountedOn(s.days, site, v, now, day, hit, Store.maxVisitorsPerDay);
      let (countries, days) = Countries.record(s.countries, d1, site, v, day, "CH", counted);
      let input : Hits.Input = { hit with eventName = ""; eventValue = "" };
      let (hits, hitProps, hitRevenue) = Hits.recordWithCountryRevenue(s.hits, s.hitProps, s.hitRevenue, site, v, now, day, day * 86_400, input, "CH", counted.sessions == 1, Hits.maxRowsPerDay, [], null);
      {
        days; countries; hits; hitProps; hitRevenue;
        live = Live.recordOn(s.live, site, v, now);
        durations = Durations.add(s.durations, site, day, counted.seconds);
        salts = PureMap.add(s.salts, Text.compare, site, { day; bytes = "" : Blob });
      };
    };
    func fill(c : Nat) {
      let (_, sites, visitors) = sizes[c];
      for (_ in Nat.range(0, visitors / batches)) {
        for (i in Nat.range(0, sites)) states[c] := view(states[c], siteId(i), counts[c]);
        counts[c] += 1;
      };
    };
    func measure(c : Nat, all : Bool) {
      let (_, sites, visitors) = sizes[c];
      if (counts[c] != visitors) Runtime.trap("the fill is not complete");
      let used = InternetComputer.countInstructions(func() {
        var s = states[c];
        for (i in Nat.range(0, if all sites else 1)) s := SiteReset.run(s, siteId(i), day + 1);
      });
      if (used > limit) Runtime.trap("the reset used " # Nat64.toText(used) # " instructions, more than " # Nat64.toText(limit));
    };
    bench.runner(func(row, col) {
      let ?c = Array.indexOf<Text>(Array.map<(Text, Nat, Nat), Text>(sizes, func(x) = x.0), Text.equal, col) else Runtime.trap("no such size");
      switch (row) {
        case "reset of one site" measure(c, false);
        case "reset of all sites" measure(c, true);
        case _ fill(c);
      };
    });
    bench;
  };
};
