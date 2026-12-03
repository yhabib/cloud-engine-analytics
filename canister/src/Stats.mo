import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Order "mo:core/Order";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Types "Types";

module {
  /// The most rows kept in each list of a result.
  public let maxRows : Nat = 100;

  type CountMap = PureMap.Map<Text, Types.Count>;

  func add(a : Types.Count, b : Types.Count) : Types.Count = {
    views = a.views + b.views;
    sessions = a.sessions + b.sessions;
    visitors = a.visitors + b.visitors;
  };

  func first<T>(xs : [T], n : Nat) : [T] = if (xs.size() <= n) xs else Array.sliceToArray(xs, 0, n);

  // Sums the counts of one dimension over all days, sorted and cut to maxRows.
  func rows(maps : [CountMap]) : [Types.Row] {
    var acc = PureMap.empty<Text, Types.Count>();
    for (m in maps.vals()) {
      for ((k, c) in PureMap.entries(m)) {
        let sum = switch (PureMap.get(acc, Text.compare, k)) {
          case (?old) add(old, c);
          case null c;
        };
        acc := PureMap.add(acc, Text.compare, k, sum);
      };
    };
    let all = Array.map<(Text, Types.Count), Types.Row>(
      Array.fromIter<(Text, Types.Count)>(PureMap.entries(acc)),
      func((k, c)) = { key = k; views = c.views; sessions = c.sessions; visitors = c.visitors },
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

  func eventRows(maps : [PureMap.Map<Text, Nat>]) : [Types.EventRow] {
    var acc = PureMap.empty<Text, Nat>();
    for (m in maps.vals()) {
      for ((k, n) in PureMap.entries(m)) {
        let old = switch (PureMap.get(acc, Text.compare, k)) {
          case (?o) o;
          case null 0;
        };
        acc := PureMap.add(acc, Text.compare, k, old + n);
      };
    };
    let all = Array.map<(Text, Nat), Types.EventRow>(
      Array.fromIter<(Text, Nat)>(PureMap.entries(acc)),
      func((k, n)) = { name = k; count = n },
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

  /// The stats of `site` for the given stored days (ascending, already picked for `from`..`to`).
  public func compute(site : Text, from : Nat, to : Nat, days : [(Nat, Types.Day)]) : Types.Stats {
    let ds = Array.map<(Nat, Types.Day), Types.Day>(days, func((_, d)) = d);
    var total : Types.Count = { views = 0; sessions = 0; visitors = 0 };
    for (d in ds.vals()) { total := add(total, d.total) };
    {
      site = site;
      from = from;
      to = to;
      total = total;
      days = Array.map<(Nat, Types.Day), Types.DayRow>(
        days,
        func((n, d)) = { day = n; views = d.total.views; sessions = d.total.sessions; visitors = d.total.visitors },
      );
      paths = rows(Array.map<Types.Day, CountMap>(ds, func d = d.path));
      referrers = rows(Array.map<Types.Day, CountMap>(ds, func d = d.referrer));
      utmSources = rows(Array.map<Types.Day, CountMap>(ds, func d = d.utmSource));
      devices = rows(Array.map<Types.Day, CountMap>(ds, func d = d.device));
      browsers = rows(Array.map<Types.Day, CountMap>(ds, func d = d.browser));
      oses = rows(Array.map<Types.Day, CountMap>(ds, func d = d.os));
      languages = rows(Array.map<Types.Day, CountMap>(ds, func d = d.language));
      timeZones = rows(Array.map<Types.Day, CountMap>(ds, func d = d.timeZone));
      events = eventRows(Array.map<Types.Day, PureMap.Map<Text, Nat>>(ds, func d = d.events));
    };
  };
};
