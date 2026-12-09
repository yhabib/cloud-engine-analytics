import Bench "mo:bench";
import Array "mo:core/Array";
import InternetComputer "mo:core/InternetComputer";
import Nat "mo:core/Nat";
import Nat64 "mo:core/Nat64";
import Runtime "mo:core/Runtime";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Countries "../src/Countries";
import Durations "../src/Durations";
import Engagement "../src/Engagement";
import Rollup "../src/Rollup";
import Stats "../src/Stats";
import Store "../src/Store";
import Types "../src/Types";

module {
  /// Most instructions the stats of a full year may use.
  let limit : Nat64 = 2_000_000_000;

  public func init() : Bench.Bench {
    let bench = Bench.Bench();
    bench.name("Stats for a year");
    bench.description("One site, 396 days, 1000 keys in each dimension and 1000 events each day");
    bench.rows(["fill", "close 1", "close 2", "close 3", "close 4", "close 5", "close 6", "close 7", "close 8", "close 9", "close 10", "close 11", "close 12", "stats", "compute"]);
    bench.cols(["year"]);

    let today = 20_000;
    let site = "s";
    var store = Store.empty();
    var months = Rollup.empty();
    var durations = Durations.empty();
    var engagement = Engagement.empty();
    var countries = Countries.empty();

    func dim(prefix : Text) : PureMap.Map<Text, Types.KeyCount> {
      var m = PureMap.empty<Text, Types.KeyCount>();
      for (i in Nat.range(0, 1000)) m := PureMap.add(m, Text.compare, prefix # Nat.toText(i), { views = i + 1; sessions = 1; visitors = 1 });
      m;
    };

    bench.runner(func(row, _col) {
      switch (row) {
        case "fill" {
          var ev = PureMap.empty<Text, Types.KeyCount>();
          for (i in Nat.range(0, 1000)) ev := PureMap.add(ev, Text.compare, "e" # Nat.toText(i), { views = i + 1; sessions = 0; visitors = 1 });
          var pg = PureMap.empty<Text, Types.PageCount>();
          for (i in Nat.range(0, 1000)) pg := PureMap.add(pg, Text.compare, "/p" # Nat.toText(i), { exits = i + 1; bounces = (i % 3) + 1 });
          let day : Types.Day = {
            total = { views = 1000; sessions = 1000; visitors = 1000; bounces = 0 };
            path = dim("/p"); referrer = dim("r"); utmSource = dim("u");
            utmMedium = dim("m"); utmCampaign = dim("c"); ref = dim("f");
            device = dim("d"); browser = dim("b"); os = dim("o"); language = dim("l"); timeZone = dim("t"); events = ev;
            pages = pg;
          };
          var ds = PureMap.empty<Nat, Types.Day>();
          for (d in Nat.range(Store.oldestDay(today), today + 1)) ds := PureMap.add(ds, Nat.compare, d, day);
          for (d in Nat.range(Store.oldestDay(today), today + 1)) durations := Durations.add(durations, site, d, 1000 + d);
          for (d in Nat.range(Store.oldestDay(today), today + 1)) {
            for (i in Nat.range(0, 1000)) engagement := Engagement.add(engagement, site, d, "/p" # Nat.toText(i), 10 + i, 20, true);
          };
          var cm = PureMap.empty<Text, Types.KeyCount>();
          for (i in Nat.range(0, 250)) cm := PureMap.add(cm, Text.compare, "C" # Nat.toText(i), { views = i + 1; sessions = 1; visitors = 1 });
          var cds = PureMap.empty<Nat, PureMap.Map<Text, Types.KeyCount>>();
          for (d in Nat.range(Store.oldestDay(today), today + 1)) cds := PureMap.add(cds, Nat.compare, d, cm);
          countries := PureMap.add(countries, Text.compare, site, cds);
          store := { store with sites = PureMap.add(store.sites, Text.compare, site, ds) };
        };
        case "stats" {
          let n = InternetComputer.countInstructions(func() {
            let f = Store.oldestDay(today);
            let ds = Store.days(store, site, f, today);
            ignore Durations.rows(durations, site, f, today);
            let parts = Stats.computeParts(site, f, today, ds, Rollup.parts(months, site, f, today, ds));
            ignore Stats.rows(Countries.maps(countries, site, f, today));
            ignore Engagement.rows(engagement, site, f, today, Array.map<Types.PageRow, Text>(parts.pages, func r = r.key));
          });
          if (n > limit) Runtime.trap("stats for a year used " # Nat64.toText(n) # " instructions, more than " # Nat64.toText(limit));
        };
        case "compute" {
          let f = Store.oldestDay(today);
          ignore Stats.compute(site, f, today, Store.days(store, site, f, today));
        };
        case _ {
          var n = 0;
          while (months.upTo < today and n < 11) { months := Rollup.close(months, store, today); n += 1 };
        };
      };
    });
    bench;
  };
};
