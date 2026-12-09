import Bench "mo:bench";
import Array "mo:core/Array";
import Debug "mo:core/Debug";
import InternetComputer "mo:core/InternetComputer";
import Nat "mo:core/Nat";
import Nat64 "mo:core/Nat64";
import Result "mo:core/Result";
import Runtime "mo:core/Runtime";
import FilteredStats "../src/FilteredStats";
import HitProps "../src/HitProps";
import Hits "../src/Hits";
import Types "../src/Types";

// Measured event_props: 1396058872 instructions
// (the `event_props` row below: 90 days, Hits.maxScanRows rows, 8 properties on each event row, the path and event filters)
module {
  /// Most instructions the `filtered_stats` call of the widest range may use.
  let limit : Nat64 = 2_000_000_000;

  let days : Nat = 90;
  let today : Nat = 20_000;
  let dayNs : Int = 86_400_000_000_000;
  let secNs : Int = 1_000_000_000;
  let batchSize : Nat = 5_000;
  let keys : Nat = 1000;
  let visitorsPerDay : Nat = 200;
  let site = "s";

  // Multipliers coprime to 1000: row j holds key (j * m + d) % 1000 in dimension d, so any 1000
  // rows in a row cover all the keys of every dimension.
  let mult : [Nat] = [1, 3, 7, 9, 11, 13, 17, 19, 21, 23, 27];

  public func init() : Bench.Bench {
    let bench = Bench.Bench();
    bench.name("Filtered stats scan");
    bench.description("One site, 90 daily blocks holding Hits.maxScanRows rows in total, 1000 keys in each dimension and 1000 event names each day, a path filter and an event filter of 64 keys each");

    let total = Hits.maxScanRows;
    let batches = (total + batchSize - 1) / batchSize;
    bench.rows(Array.concat(Array.tabulate<Text>(batches, func(i) = "fill " # Nat.toText(i + 1)), ["scan", "scan recut", "conversions", "event_props", "scan without filter"]));
    bench.cols(["90 days"]);

    func names(prefix : Text) : [Text] = Array.tabulate<Text>(keys, func(i) = prefix # Nat.toText(i));
    let dimKeys : [[Text]] = [names("/p"), names("ref"), names("src"), names("med"), names("cmp"), names("r"), names("dev"), names("br"), names("os"), names("lang"), names("tz")];
    let eventNames = names("ev");
    let eventValues = names("val");

    let perDay = total / days;
    let extra = total % days;

    var hits = Hits.empty();
    var side = HitProps.empty();
    var day = 0; // index of the block being filled
    var j = 0; // row index in that block
    var written = 0;

    func rowsOfDay(d : Nat) : Nat = perDay + (if (d < extra) 1 else 0);

    func write() {
      let n = rowsOfDay(day);
      let isEvent = j % 4 == 3;
      let k = func(d : Nat) : Text = dimKeys[d][(j * mult[d] + d) % keys];
      // page views number the visitors in turn and open a new session of each visitor every 1000 views
      let pvIdx = j - j / 4;
      let visitor = if isEvent "v" # Nat.toText(((j / 4) * 7) % visitorsPerDay) else "v" # Nat.toText(pvIdx % visitorsPerDay);
      let input : Hits.Input = {
        path = k(0); referrer = k(1); utmSource = k(2); utmMedium = k(3); utmCampaign = k(4); ref = k(5);
        device = k(6); browser = k(7); os = k(8); language = k(9); timeZone = k(10);
        eventName = if isEvent eventNames[((j / 4) * 7) % keys] else "";
        eventValue = if (isEvent and (j / 4) % 3 != 0) eventValues[(j / 4) % 50] else "";
      };
      let nowNs : Int = (today + 1 - days + day) * dayNs + (j * 86_399 / (n + 1)) * secNs;
      // each event row gets 8 properties; the values of each name cycle through 500 texts
      let props = if isEvent Array.tabulate<(Text, Text)>(8, func(q) = ("prop" # Nat.toText(q), "pv" # Nat.toText(((j / 4) * (q + 3)) % 500))) else [];
      let dayNo = Nat.fromInt(nowNs / dayNs);
      let (h0, p0) = Hits.resetDayWithProps(hits, side, dayNo);
      let (h1, p1) = Hits.recordWithProps(h0, p0, site, visitor, nowNs, dayNo, dayNo * 86_400, input, not isEvent and (pvIdx % 1000) < visitorsPerDay, Hits.maxRowsPerDay, props);
      hits := h1;
      side := p1;
      written += 1;
      j += 1;
      if (j >= n) { j := 0; day += 1 };
    };

    func filters() : [Types.Filter] = [
      { dimension = "path"; keys = Array.tabulate<Text>(64, func(i) = "/p" # Nat.toText(i * 15)) },
      { dimension = "event"; keys = Array.tabulate<Text>(64, func(i) = "ev" # Nat.toText(i * 15)) },
    ];

    // 20 goals: 10 event names of the fill, 5 exact path keys and 5 path prefixes
    func goals() : [Types.Goal] = Array.tabulate<Types.Goal>(20, func(i) {
      let kind : Types.GoalKind = if (i < 10) #event("ev" # Nat.toText(i * 7 + 3))
      else if (i < 15) #path("/p" # Nat.toText((i - 10) * 31 + 1))
      else #path("/p" # Nat.toText(i - 15) # "*");
      { name = "g" # Nat.toText(i); kind; currency = null };
    });

    bench.runner(func(row, _col) {
      if (row == "conversions") {
        if (written != total) Runtime.trap("the fill is not complete");
        let nowNs : Int = today * dayNs + 3_600 * secNs;
        var result : ?Result.Result<Types.Conversions, Text> = null;
        // the same call as `conversions` in main.mo
        let n = InternetComputer.countInstructions(func() {
          result := ?FilteredStats.conversions(hits, site, today + 1 - days, today, filters(), goals(), nowNs, Hits.maxScanRows);
        });
        switch result {
          case (?(#ok r)) {
            var some = false;
            for (g in r.goals.vals()) { if (g.conversions != 0) some := true };
            if (r.goals.size() != 20 or not some) Runtime.trap("unexpected result of conversions");
            Debug.print("conversions over " # Nat.toText(total) # " rows: " # Nat64.toText(n) # " instructions");
          };
          case _ Runtime.trap("conversions failed");
        };
        if (n > limit) Runtime.trap("conversions used " # Nat64.toText(n) # " instructions, more than " # Nat64.toText(limit));
      } else if (row == "event_props") {
        if (written != total) Runtime.trap("the fill is not complete");
        let nowNs : Int = today * dayNs + 3_600 * secNs;
        var result : ?Result.Result<Types.EventProps, Text> = null;
        // the same call as `event_props` in main.mo
        let n = InternetComputer.countInstructions(func() {
          result := ?FilteredStats.eventProps(hits, side, site, today + 1 - days, today, "ev400", filters(), goals(), nowNs, Hits.maxScanRows);
        });
        switch result {
          case (?(#ok r)) {
            if (r.props.size() != 8) Runtime.trap("unexpected result of event_props " # Nat.toText(r.props.size()));
            Debug.print("event_props over " # Nat.toText(total) # " rows: " # Nat64.toText(n) # " instructions");
          };
          case _ Runtime.trap("event_props failed");
        };
        if (n > limit) Runtime.trap("event_props used " # Nat64.toText(n) # " instructions, more than " # Nat64.toText(limit));
      } else if (row == "scan without filter") {
        // information only: every row matches, so the scan does the most work
        let nowNs : Int = today * dayNs + 3_600 * secNs;
        let n = InternetComputer.countInstructions(func() {
          ignore FilteredStats.compute(hits, site, today + 1 - days, today, [], [], nowNs, Hits.maxScanRows);
        });
        Debug.print("filtered_stats without filter over " # Nat.toText(total) # " rows: " # Nat64.toText(n) # " instructions");
      } else if (row == "scan recut") {
        if (written != total) Runtime.trap("the fill is not complete");
        var result : ?Result.Result<Types.FilteredStats, Text> = null;
        let n = InternetComputer.countInstructions(func() {
          result := ?FilteredStats.recutOn(hits, site, today + 1 - days, today, filters(), goals(), [{ from = 0; minutes = 780 }], today, Hits.maxScanRows);
        });
        switch result {
          case (?(#ok r)) {
            if (r.total.views == 0) Runtime.trap("unexpected result of the recut scan");
            Debug.print("filtered_stats recut over " # Nat.toText(total) # " rows: " # Nat64.toText(n) # " instructions");
          };
          case _ Runtime.trap("the recut scan failed");
        };
        if (n > limit) Runtime.trap("filtered_stats recut used " # Nat64.toText(n) # " instructions, more than " # Nat64.toText(limit));
      } else if (row == "scan") {
        if (written != total) Runtime.trap("the fill is not complete");
        let nowNs : Int = today * dayNs + 3_600 * secNs;
        var result : ?Result.Result<Types.FilteredStats, Text> = null;
        // the same call as `filtered_stats` in main.mo
        let n = InternetComputer.countInstructions(func() {
          result := ?FilteredStats.compute(hits, site, today + 1 - days, today, filters(), goals(), nowNs, Hits.maxScanRows);
        });
        switch result {
          case (?(#ok r)) {
            if (r.days.size() != days or r.total.views == 0 or r.total.views * 4 > total) Runtime.trap("unexpected result of the scan");
            var secs : Nat = 0;
            for (x in r.durations.vals()) { secs += x.seconds };
            if (r.durations.size() != days or secs == 0) Runtime.trap("unexpected durations of the scan");
            Debug.print("filtered_stats over " # Nat.toText(total) # " rows: " # Nat64.toText(n) # " instructions (" # Nat.toText(r.total.views) # " matching page views)");
          };
          case _ Runtime.trap("the scan failed");
        };
        if (n > limit) Runtime.trap("filtered_stats used " # Nat64.toText(n) # " instructions, more than " # Nat64.toText(limit));
      } else {
        var k = 0;
        while (k < batchSize and written < total) { write(); k += 1 };
      };
    });
    bench;
  };
};
