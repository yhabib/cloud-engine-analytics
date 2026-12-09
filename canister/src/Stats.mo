import Array "mo:core/Array";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import VarArray "mo:core/VarArray";
import PureMap "mo:core/pure/Map";
import Store "Store";
import Types "Types";

module {
  /// The most rows kept in each list of a result.
  public let maxRows : Nat = 100;

  /// The most event names in the per-day event series (`Stats.eventDays`).
  public let maxSeriesEvents : Nat = 10;

  /// Limits a range to the stored days: `from` is raised to the oldest kept day and
  /// `to` lowered to today. The result has f > t when nothing is in range.
  public func clampRange(from : Nat, to : Nat, today : Nat) : (Nat, Nat) {
    (Nat.max(from, Store.oldestDay(today)), Nat.min(to, today));
  };

  type CountMap = PureMap.Map<Text, Types.KeyCount>;
  type Table = {
    keys : [var Text];
    views : [var Nat];
    sessions : [var Nat];
    visitors : [var Nat];
  };

  func emptyTable() : Table = { keys = [var]; views = [var]; sessions = [var]; visitors = [var] };

  func add(a : Types.Count, b : Types.Count) : Types.Count = {
    views = a.views + b.views;
    sessions = a.sessions + b.sessions;
    visitors = a.visitors + b.visitors;
    bounces = a.bounces + b.bounces;
  };

  func first<T>(xs : [T], n : Nat) : [T] = if (xs.size() <= n) xs else Array.sliceToArray(xs, 0, n);

  func toTable(m : CountMap) : Table {
    let n = PureMap.size(m);
    if (n == 0) return emptyTable();
    let keys = VarArray.repeat<Text>("", n);
    let views = VarArray.repeat<Nat>(0, n);
    let sessions = VarArray.repeat<Nat>(0, n);
    let visitors = VarArray.repeat<Nat>(0, n);
    var i = 0;
    PureMap.forEach<Text, Types.KeyCount>(m, func(k, c) {
      keys[i] := k;
      views[i] := c.views;
      sessions[i] := c.sessions;
      visitors[i] := c.visitors;
      i += 1;
    });
    { keys; views; sessions; visitors };
  };

  // Adds a sorted map into a sorted table in one linear pass, mutating `acc` in place for matching keys.
  func addMap(acc : Table, m : CountMap) : Table {
    let nm = PureMap.size(m);
    if (nm == 0) return acc;
    let na = acc.keys.size();
    if (na == 0) return toTable(m);
    var i = 0;
    var extraKeys : ?[var Text] = null;
    var extraViews : ?[var Nat] = null;
    var extraSessions : ?[var Nat] = null;
    var extraVisitors : ?[var Nat] = null;
    var en = 0;
    PureMap.forEach<Text, Types.KeyCount>(m, func(k, c) {
      var matched = false;
      label scan while (i < na) {
        switch (Text.compare(acc.keys[i], k)) {
          case (#less) { i += 1 };
          case (#equal) {
            acc.views[i] += c.views;
            acc.sessions[i] += c.sessions;
            acc.visitors[i] += c.visitors;
            i += 1;
            matched := true;
            break scan;
          };
          case (#greater) { break scan };
        };
      };
      if (not matched) {
        let ek = switch (extraKeys) { case (?x) x; case null { let x = VarArray.repeat<Text>("", nm); extraKeys := ?x; x } };
        let ev = switch (extraViews) { case (?x) x; case null { let x = VarArray.repeat<Nat>(0, nm); extraViews := ?x; x } };
        let es = switch (extraSessions) { case (?x) x; case null { let x = VarArray.repeat<Nat>(0, nm); extraSessions := ?x; x } };
        let eu = switch (extraVisitors) { case (?x) x; case null { let x = VarArray.repeat<Nat>(0, nm); extraVisitors := ?x; x } };
        ek[en] := k;
        ev[en] := c.views;
        es[en] := c.sessions;
        eu[en] := c.visitors;
        en += 1;
      };
    });
    if (en == 0) return acc;
    let ?ek = extraKeys else return acc;
    let ?ev = extraViews else return acc;
    let ?es = extraSessions else return acc;
    let ?eu = extraVisitors else return acc;
    let total = na + en;
    let keys = VarArray.repeat<Text>("", total);
    let views = VarArray.repeat<Nat>(0, total);
    let sessions = VarArray.repeat<Nat>(0, total);
    let visitors = VarArray.repeat<Nat>(0, total);
    var a = 0;
    var b = 0;
    var n = 0;
    while (a < na and b < en) {
      if (Text.compare(acc.keys[a], ek[b]) == #less) {
        keys[n] := acc.keys[a];
        views[n] := acc.views[a];
        sessions[n] := acc.sessions[a];
        visitors[n] := acc.visitors[a];
        a += 1;
      } else {
        keys[n] := ek[b];
        views[n] := ev[b];
        sessions[n] := es[b];
        visitors[n] := eu[b];
        b += 1;
      };
      n += 1;
    };
    while (a < na) {
      keys[n] := acc.keys[a];
      views[n] := acc.views[a];
      sessions[n] := acc.sessions[a];
      visitors[n] := acc.visitors[a];
      a += 1;
      n += 1;
    };
    while (b < en) {
      keys[n] := ek[b];
      views[n] := ev[b];
      sessions[n] := es[b];
      visitors[n] := eu[b];
      b += 1;
      n += 1;
    };
    { keys; views; sessions; visitors };
  };

  func mergeMaps(maps : [CountMap]) : Table {
    var acc = emptyTable();
    for (m in maps.vals()) { acc := addMap(acc, m) };
    acc;
  };

  // Sums the counts of one dimension over all parts, sorted and cut to maxRows.
  public func rows(maps : [CountMap]) : [Types.Row] = tableRows(mergeMaps(maps));

  func tableRows(t : Table) : [Types.Row] {
    let all = Array.tabulate<Types.Row>(
      t.keys.size(),
      func i = { key = t.keys[i]; views = t.views[i]; sessions = t.sessions[i]; visitors = t.visitors[i] },
    );
    let sorted = Array.sort<Types.Row>(
      all,
      func(a, b) = switch (Nat.compare(b.views, a.views)) {
        case (#equal) Text.compare(a.key, b.key);
        case o o;
      },
    );
    first(sorted, maxRows);
  };

  // Joins the merged path counts with the merged page counts (exits in `views`, bounces in
  // `sessions`) in one linear pass; both are sorted by key.
  func joinPages(paths : Table, pages : Table) : [Types.PageRow] {
    let np = paths.keys.size();
    let ng = pages.keys.size();
    let out = List.empty<Types.PageRow>();
    var i = 0;
    var j = 0;
    while (i < np) {
      let k = paths.keys[i];
      var exits = 0;
      var bounces = 0;
      label skip while (j < ng) {
        switch (Text.compare(pages.keys[j], k)) {
          case (#less) { j += 1 };
          case (#equal) {
            exits := pages.views[j];
            bounces := pages.sessions[j];
            j += 1;
            break skip;
          };
          case (#greater) { break skip };
        };
      };
      List.add(out, { key = k; views = paths.views[i]; sessions = paths.sessions[i]; exits; bounces });
      i += 1;
    };
    List.toArray(out);
  };

  func sortRows(all : [Types.PageRow], by : Types.PageRow -> Nat) : [Types.PageRow] = first(
    Array.sort<Types.PageRow>(
      all,
      func(a, b) = switch (Nat.compare(by(b), by(a))) {
        case (#equal) Text.compare(a.key, b.key);
        case o o;
      },
    ),
    maxRows,
  );

  func eventRows(maps : [CountMap]) : [Types.EventRow] {
    let t = mergeMaps(maps);
    let all = Array.tabulate<Types.EventRow>(
      t.keys.size(),
      func i = { name = t.keys[i]; count = t.views[i]; visitors = t.visitors[i] },
    );
    let sorted = Array.sort<Types.EventRow>(
      all,
      func(a, b) = switch (Nat.compare(b.count, a.count)) {
        case (#equal) Text.compare(a.name, b.name);
        case o o;
      },
    );
    first(sorted, maxRows);
  };

  // One row per stored day and per top event name that has an entry on that day, by day, then name.
  func eventDayRows(events : [Types.EventRow], days : [(Nat, Types.Day)]) : [Types.EventDayRow] {
    let names = Array.sort<Text>(
      Array.map<Types.EventRow, Text>(first(events, maxSeriesEvents), func r = r.name),
      Text.compare,
    );
    let out = List.empty<Types.EventDayRow>();
    for ((d, day) in days.vals()) {
      for (name in names.vals()) {
        switch (PureMap.get(day.events, Text.compare, name)) {
          case (?e) List.add(out, { day = d; name; count = e.views; visitors = e.visitors });
          case null {};
        };
      };
    };
    List.toArray(out);
  };

  /// The stats of `site` for the given stored days (ascending, already picked for `from`..`to`).
  public func compute(site : Text, from : Nat, to : Nat, days : [(Nat, Types.Day)]) : Types.Stats {
    computeParts(site, from, to, days, Array.map<(Nat, Types.Day), Types.Day>(days, func((_, d)) = d));
  };

  /// Like `compute`, but the dimension lists and events are summed from `parts`.
  /// `rejected` is always 0 here: the caller fills it in.
  public func computeParts(site : Text, from : Nat, to : Nat, days : [(Nat, Types.Day)], parts : [Types.Day]) : Types.Stats {
    var total : Types.Count = { views = 0; sessions = 0; visitors = 0; bounces = 0 };
    for ((_, d) in days.vals()) { total := add(total, d.total) };
    let ds = parts;
    let pathTable = mergeMaps(Array.map<Types.Day, CountMap>(ds, func d = d.path));
    let pageTable = mergeMaps(Array.map<Types.Day, CountMap>(
      ds,
      func d = PureMap.map<Text, Types.PageCount, Types.KeyCount>(d.pages, func(_, p) = { views = p.exits; sessions = p.bounces; visitors = 0 }),
    ));
    let joined = joinPages(pathTable, pageTable);
    let events = eventRows(Array.map<Types.Day, CountMap>(ds, func d = d.events));
    {
      site = site;
      from = from;
      to = to;
      total = total;
      days = Array.map<(Nat, Types.Day), Types.DayRow>(
        days,
        func((n, d)) = { day = n; views = d.total.views; sessions = d.total.sessions; visitors = d.total.visitors; bounces = d.total.bounces },
      );
      paths = tableRows(pathTable);
      referrers = rows(Array.map<Types.Day, CountMap>(ds, func d = d.referrer));
      utmSources = rows(Array.map<Types.Day, CountMap>(ds, func d = d.utmSource));
      utmMediums = rows(Array.map<Types.Day, CountMap>(ds, func d = d.utmMedium));
      utmCampaigns = rows(Array.map<Types.Day, CountMap>(ds, func d = d.utmCampaign));
      refs = rows(Array.map<Types.Day, CountMap>(ds, func d = d.ref));
      devices = rows(Array.map<Types.Day, CountMap>(ds, func d = d.device));
      browsers = rows(Array.map<Types.Day, CountMap>(ds, func d = d.browser));
      oses = rows(Array.map<Types.Day, CountMap>(ds, func d = d.os));
      languages = rows(Array.map<Types.Day, CountMap>(ds, func d = d.language));
      timeZones = rows(Array.map<Types.Day, CountMap>(ds, func d = d.timeZone));
      events = events;
      eventDays = eventDayRows(events, days);
      countries = []; // the caller fills it in
      durations = [];
      rejected = 0;
      engagement = [];
      pages = sortRows(joined, func r = r.views);
      exitPages = sortRows(Array.filter<Types.PageRow>(joined, func r = r.exits > 0), func r = r.exits);
    };
  };
};
