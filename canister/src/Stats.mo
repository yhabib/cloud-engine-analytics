import Array "mo:core/Array";
import Iter "mo:core/Iter";
import Nat "mo:core/Nat";
import Order "mo:core/Order";
import Text "mo:core/Text";
import VarArray "mo:core/VarArray";
import PureMap "mo:core/pure/Map";
import Types "Types";

module {
  /// The most rows kept in each list of a result.
  public let maxRows : Nat = 100;

  /// The most event names in the per-day event series (`Stats.eventDays`).
  public let maxSeriesEvents : Nat = 10;

  type CountMap = PureMap.Map<Text, Types.KeyCount>;

  func add(a : Types.Count, b : Types.Count) : Types.Count = {
    views = a.views + b.views;
    sessions = a.sessions + b.sessions;
    visitors = a.visitors + b.visitors;
    bounces = a.bounces + b.bounces;
  };

  func addKey(a : Types.KeyCount, b : Types.KeyCount) : Types.KeyCount = {
    views = a.views + b.views;
    sessions = a.sessions + b.sessions;
    visitors = a.visitors + b.visitors;
  };

  func first<T>(xs : [T], n : Nat) : [T] = if (xs.size() <= n) xs else Array.sliceToArray(xs, 0, n);

  // Merges two arrays sorted by key in one linear pass, combining equal keys.
  func merge<V>(a : [(Text, V)], b : [(Text, V)], plus : (V, V) -> V) : [(Text, V)] {
    if (a.size() == 0) return b;
    if (b.size() == 0) return a;
    let na = a.size();
    let nb = b.size();
    let buf = VarArray.repeat<(Text, V)>(a[0], na + nb);
    var i = 0;
    var j = 0;
    var n = 0;
    while (i < na and j < nb) {
      let (ka, va) = a[i];
      let (kb, vb) = b[j];
      switch (Text.compare(ka, kb)) {
        case (#less) { buf[n] := (ka, va); i += 1 };
        case (#greater) { buf[n] := (kb, vb); j += 1 };
        case (#equal) { buf[n] := (ka, plus(va, vb)); i += 1; j += 1 };
      };
      n += 1;
    };
    while (i < na) { buf[n] := a[i]; i += 1; n += 1 };
    while (j < nb) { buf[n] := b[j]; j += 1; n += 1 };
    if (n == na + nb) VarArray.toArray<(Text, V)>(buf) else Array.tabulate<(Text, V)>(n, func k = buf[k]);
  };

  // Sums sorted arrays pairwise as a balanced tree.
  func mergeAll<V>(arrs : [[(Text, V)]], plus : (V, V) -> V) : [(Text, V)] {
    var level = arrs;
    if (level.size() == 0) return [];
    while (level.size() > 1) {
      let m = level.size();
      level := Array.tabulate<[(Text, V)]>(
        (m + 1) / 2,
        func i = if (2 * i + 1 < m) merge(level[2 * i], level[2 * i + 1], plus) else level[2 * i],
      );
    };
    level[0];
  };

  // Sums the counts of one dimension over all parts, sorted and cut to maxRows.
  func rows(maps : [CountMap]) : [Types.Row] {
    let merged = mergeAll<Types.KeyCount>(
      Array.map<CountMap, [(Text, Types.KeyCount)]>(maps, func m = Iter.toArray<(Text, Types.KeyCount)>(PureMap.entries(m))),
      addKey,
    );
    let all = Array.map<(Text, Types.KeyCount), Types.Row>(
      merged,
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
    let merged = mergeAll<Nat>(
      Array.map<PureMap.Map<Text, Nat>, [(Text, Nat)]>(maps, func m = Iter.toArray<(Text, Nat)>(PureMap.entries(m))),
      Nat.add,
    );
    let all = Array.map<(Text, Nat), Types.EventRow>(
      merged,
      // Placeholder: visitors is 0 until the storage task fills it.
      func((k, n)) = { name = k; count = n; visitors = 0 },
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
    computeParts(site, from, to, days, Array.map<(Nat, Types.Day), Types.Day>(days, func((_, d)) = d));
  };

  /// Like `compute`, but the dimension lists and events are summed from `parts`.
  /// `rejected` is always 0 here: the caller fills it in.
  public func computeParts(site : Text, from : Nat, to : Nat, days : [(Nat, Types.Day)], parts : [Types.Day]) : Types.Stats {
    var total : Types.Count = { views = 0; sessions = 0; visitors = 0; bounces = 0 };
    for ((_, d) in days.vals()) { total := add(total, d.total) };
    let ds = parts;
    {
      site = site;
      from = from;
      to = to;
      total = total;
      days = Array.map<(Nat, Types.Day), Types.DayRow>(
        days,
        func((n, d)) = { day = n; views = d.total.views; sessions = d.total.sessions; visitors = d.total.visitors; bounces = d.total.bounces },
      );
      paths = rows(Array.map<Types.Day, CountMap>(ds, func d = d.path));
      referrers = rows(Array.map<Types.Day, CountMap>(ds, func d = d.referrer));
      utmSources = rows(Array.map<Types.Day, CountMap>(ds, func d = d.utmSource));
      // These are intentionally empty until storage for these dimensions is added.
      utmMediums = [];
      utmCampaigns = [];
      refs = [];
      devices = rows(Array.map<Types.Day, CountMap>(ds, func d = d.device));
      browsers = rows(Array.map<Types.Day, CountMap>(ds, func d = d.browser));
      oses = rows(Array.map<Types.Day, CountMap>(ds, func d = d.os));
      languages = rows(Array.map<Types.Day, CountMap>(ds, func d = d.language));
      timeZones = rows(Array.map<Types.Day, CountMap>(ds, func d = d.timeZone));
      events = eventRows(Array.map<Types.Day, PureMap.Map<Text, Nat>>(ds, func d = d.events));
      // Placeholder: the series task fills eventDays.
      eventDays = [];
      rejected = 0;
      // The Stats task fills pages and exitPages.
      pages = [];
      exitPages = [];
    };
  };
};
