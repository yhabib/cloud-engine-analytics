// @testmode replica
import { suite; test } "mo:test/async";
import Array "mo:core/Array";
import Debug "mo:core/Debug";
import InternetComputer "mo:core/InternetComputer";
import Nat "mo:core/Nat";
import PureMap "mo:core/pure/Map";
import Text "mo:core/Text";
import Rollup "../src/Rollup";
import Stats "../src/Stats";
import Store "../src/Store";
import Types "../src/Types";

persistent actor {
  let today : Nat = 20789; // 2026-12-02
  let site = "s";
  let keys : Nat = 1000;
  let closesPerMessage : Nat = 2;

  var store : Store.State = Store.empty();
  var rollups : Rollup.State = Rollup.empty();

  // Views of key i on day d. Key 999 is the largest on every day.
  func views(d : Nat, i : Nat) : Nat = i + 1 + d % 5;

  func countMap(d : Nat) : PureMap.Map<Text, Types.KeyCount> {
    var m = PureMap.empty<Text, Types.KeyCount>();
    for (i in Nat.range(0, keys)) {
      let v = views(d, i);
      m := PureMap.add(m, Text.compare, "/k" # Nat.toText(i), { views = v; sessions = v / 2; visitors = v / 3; bounces = v / 4 });
    };
    m;
  };

  func eventMap(d : Nat) : PureMap.Map<Text, Types.KeyCount> {
    var m = PureMap.empty<Text, Types.KeyCount>();
    for (i in Nat.range(0, keys)) {
      let v = views(d, i);
      m := PureMap.add(m, Text.compare, "e" # Nat.toText(i), { views = v; sessions = 0; visitors = v / 3 });
    };
    m;
  };

  func dayTotal() : Types.Count = { views = 1000; sessions = 100; visitors = 10; bounces = 25 };

  // Fills the store: 396 days with the same 1000 keys everywhere. Days equal mod 5 share their maps.
  public func fill() : async () {
    let oldest = Store.oldestDay(today);
    assert oldest == 20394;
    let variants = Array.tabulate<Types.Day>(5, func v {
      let c = countMap(v);
      {
        total = dayTotal();
        path = c; referrer = c; utmSource = c; utmMedium = c; utmCampaign = c; ref = c;
        device = c; browser = c; os = c; language = c; timeZone = c;
        events = eventMap(v);
        pages = PureMap.empty<Text, Types.PageCount>();
      };
    });
    var days = PureMap.empty<Nat, Types.Day>();
    for (d in Nat.range(oldest, today + 1)) { days := PureMap.add(days, Nat.compare, d, variants[d % 5]) };
    store := { store with sites = PureMap.add(store.sites, Text.compare, site, days); day = today };
  };

  public func close() : async Bool {
    for (_ in Nat.range(0, closesPerMessage)) { rollups := Rollup.close(rollups, store, today) };
    rollups.upTo == today;
  };

  public func runTests() : async () {
    await suite("Stats over a year of rollups", func() : async () {
      await test("fills and closes rollups through yesterday", func() : async () {
        await fill();
        while (not (await close())) {};
        assert rollups.upTo == today;
      });

      await test("computes yearly totals and top rows within the instruction budget", func() : async () {
        let oldest = Store.oldestDay(today);
        var stats : ?Types.Stats = null;
        let n = Nat.fromNat64(InternetComputer.countInstructions(
          func() {
            let ds = Store.days(store, site, oldest, today);
            stats := ?Stats.computeParts(site, oldest, today, ds, Rollup.parts(rollups, site, oldest, today, ds));
          }
        ));
        Debug.print("stats over a year: " # Nat.toText(n) # " instructions");

        let ?s = stats else { assert false; return };
        assert s.days.size() == 396;
        assert s.total == { views = 396 * 1000; sessions = 396 * 100; visitors = 396 * 10; bounces = 396 * 25 };
        var expectedViews = 0;
        for (d in Nat.range(oldest, today + 1)) { expectedViews += views(d, 999) };
        for (rows in [s.paths, s.referrers, s.utmSources, s.devices, s.browsers, s.oses, s.languages, s.timeZones].vals()) {
          assert rows.size() == Stats.maxRows;
          assert rows[0].key == "/k999";
          assert rows[0].views == expectedViews;
        };
        assert s.events.size() == Stats.maxRows;
        assert s.events[0].name == "e999";
        assert s.events[0].count == expectedViews;

        // The series: the top maxSeriesEvents names on each of the stored days.
        assert s.eventDays.size() == Stats.maxSeriesEvents * 396;
        assert s.eventDays[0].day == oldest;
        assert s.eventDays[0].name == "e990";
        assert s.eventDays[0].count == views(oldest, 990);
        assert s.eventDays[0].visitors == views(oldest, 990) / 3;

        assert n < 2_000_000_000;
      });
    });
  };
};
