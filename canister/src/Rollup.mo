import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Store "Store";
import Types "Types";

module {
  /// months: site -> month index -> rollup of the closed days of that UTC month.
  /// upTo: every day d < upTo is rolled up (if it was stored when it was rolled).
  public type State = {
    months : PureMap.Map<Text, PureMap.Map<Nat, Types.Day>>;
    upTo : Nat;
  };

  /// Most days rolled up by one call of `close`.
  public let maxDaysPerClose : Nat = 3;

  let other : Text = "(other)";
  let zero : Types.KeyCount = { views = 0; sessions = 0; visitors = 0 };
  let zeroTotal : Types.Count = { views = 0; sessions = 0; visitors = 0; bounces = 0 };

  public func empty() : State = {
    months = PureMap.empty<Text, PureMap.Map<Nat, Types.Day>>();
    upTo = 0;
  };

  func isLeap(y : Nat) : Bool = (y % 4 == 0 and y % 100 != 0) or y % 400 == 0;

  func monthLength(y : Nat, m : Nat) : Nat {
    switch (m) {
      case 1 { if (isLeap(y)) 29 else 28 };
      case 3 30;
      case 5 30;
      case 8 30;
      case 10 30;
      case _ 31;
    };
  };

  func yearLength(y : Nat) : Nat = if (isLeap(y)) 366 else 365;

  /// Month index of a day (January 1970 is 0).
  public func monthOf(day : Nat) : Nat {
    var y = 1970;
    var d = day;
    while (d >= yearLength(y)) { d -= yearLength(y); y += 1 };
    var m = 0;
    while (d >= monthLength(y, m)) { d -= monthLength(y, m); m += 1 };
    (y - 1970) * 12 + m;
  };

  /// First day number of a month.
  public func firstDay(month : Nat) : Nat {
    let year = 1970 + month / 12;
    var d = 0;
    var y = 1970;
    while (y < year) { d += yearLength(y); y += 1 };
    var m = 0;
    while (m < month % 12) { d += monthLength(year, m); m += 1 };
    d;
  };

  /// Last day number of a month.
  public func lastDay(month : Nat) : Nat {
    firstDay(month) + monthLength(1970 + month / 12, month % 12) - 1;
  };

  func addCount(a : Types.Count, b : Types.Count) : Types.Count = {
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

  func mergeCounts(a : PureMap.Map<Text, Types.KeyCount>, b : PureMap.Map<Text, Types.KeyCount>) : PureMap.Map<Text, Types.KeyCount> {
    if (PureMap.isEmpty(b)) return a;
    // When the keys match, sum values without rebuilding the search path for each key.
    if (PureMap.size(a) == PureMap.size(b)) {
      var sameKeys = true;
      let merged = PureMap.map<Text, Types.KeyCount, Types.KeyCount>(a, func(key, count) {
        switch (PureMap.get(b, Text.compare, key)) {
          case (?next) addKey(count, next);
          case null { sameKeys := false; count };
        };
      });
      if (sameKeys) return merged;
    };

    var m = a;
    for ((k, c) in PureMap.entries(b)) {
      let (key, old) = switch (PureMap.get(m, Text.compare, k)) {
        case (?count) (k, count);
        case null {
          // Same rule as Store: a new key in a full map goes to "(other)".
          if (PureMap.size(m) < Store.maxKeys) (k, zero) else {
            let overflow = switch (PureMap.get(m, Text.compare, other)) { case (?count) count; case null zero };
            (other, overflow);
          };
        };
      };
      m := PureMap.add(m, Text.compare, key, addKey(old, c));
    };
    m;
  };

  func emptyDay() : Types.Day = {
    total = zeroTotal;
    path = PureMap.empty<Text, Types.KeyCount>();
    referrer = PureMap.empty<Text, Types.KeyCount>();
    utmSource = PureMap.empty<Text, Types.KeyCount>();
    utmMedium = PureMap.empty<Text, Types.KeyCount>();
    utmCampaign = PureMap.empty<Text, Types.KeyCount>();
    ref = PureMap.empty<Text, Types.KeyCount>();
    device = PureMap.empty<Text, Types.KeyCount>();
    browser = PureMap.empty<Text, Types.KeyCount>();
    os = PureMap.empty<Text, Types.KeyCount>();
    language = PureMap.empty<Text, Types.KeyCount>();
    timeZone = PureMap.empty<Text, Types.KeyCount>();
    events = PureMap.empty<Text, Types.KeyCount>();
    pages = PureMap.empty<Text, Types.PageCount>();
  };

  // Sums the page counts; a key missing from the merged `path` map goes to "(other)", so both maps keep the same keys.
  func mergePages(path : PureMap.Map<Text, Types.KeyCount>, a : PureMap.Map<Text, Types.PageCount>, b : PureMap.Map<Text, Types.PageCount>) : PureMap.Map<Text, Types.PageCount> {
    var m = a;
    for ((k, c) in PureMap.entries(b)) {
      let key = if (PureMap.containsKey(path, Text.compare, k)) k else other;
      let old = switch (PureMap.get(m, Text.compare, key)) { case (?o) o; case null ({ exits = 0; bounces = 0 } : Types.PageCount) };
      m := PureMap.add(m, Text.compare, key, { exits = old.exits + c.exits; bounces = old.bounces + c.bounces });
    };
    m;
  };

  func addDay(r : Types.Day, d : Types.Day) : Types.Day {
    let path = mergeCounts(r.path, d.path);
    {
    total = addCount(r.total, d.total);
    path;
    referrer = mergeCounts(r.referrer, d.referrer);
    utmSource = mergeCounts(r.utmSource, d.utmSource);
    utmMedium = mergeCounts(r.utmMedium, d.utmMedium);
    utmCampaign = mergeCounts(r.utmCampaign, d.utmCampaign);
    ref = mergeCounts(r.ref, d.ref);
    device = mergeCounts(r.device, d.device);
    browser = mergeCounts(r.browser, d.browser);
    os = mergeCounts(r.os, d.os);
    language = mergeCounts(r.language, d.language);
    timeZone = mergeCounts(r.timeZone, d.timeZone);
    events = mergeCounts(r.events, d.events);
    pages = mergePages(path, r.pages, d.pages);
    };
  };

  /// Rolls up the next closed days (at most `maxDaysPerClose`) and drops rollups of months
  /// that ended before the oldest kept day. `today` and later days are never rolled up.
  public func close(r : State, store : Store.State, today : Nat) : State {
    let oldest = Store.oldestDay(today);
    let start = Nat.max(r.upTo, oldest);
    var months = r.months;
    var upTo = start;
    if (start < today) {
      let end = Nat.min(today, start + maxDaysPerClose);
      for ((site, _) in PureMap.entries(store.sites)) {
        var ms = switch (PureMap.get(months, Text.compare, site)) {
          case (?x) x;
          case null PureMap.empty<Nat, Types.Day>();
        };
        var changed = false;
        for ((d, day) in Store.days(store, site, start, end - 1).vals()) {
          let mo = monthOf(d);
          let cur = switch (PureMap.get(ms, Nat.compare, mo)) { case (?x) x; case null emptyDay() };
          ms := PureMap.add(ms, Nat.compare, mo, addDay(cur, day));
          changed := true;
        };
        if (changed) months := PureMap.add(months, Text.compare, site, ms);
      };
      upTo := end;
    };
    // Drop rollups of months that ended before the oldest kept day.
    var kept = PureMap.empty<Text, PureMap.Map<Nat, Types.Day>>();
    for ((site, ms) in PureMap.entries(months)) {
      let k = PureMap.filter<Nat, Types.Day>(ms, Nat.compare, func(mo, _) = lastDay(mo) >= oldest);
      if (not PureMap.isEmpty(k)) kept := PureMap.add(kept, Text.compare, site, k);
    };
    { months = kept; upTo };
  };

  /// Removes every rollup of `site`. `upTo` stays.
  public func deleteSite(r : State, site : Text) : State {
    { r with months = PureMap.remove(r.months, Text.compare, site) };
  };

  /// The values to sum for `site` over [from, to]; `days` is `Store.days(store, site, from, to)`.
  /// Every day of `days` is either in the result or covered by a rollup in the result.
  public func parts(r : State, site : Text, from : Nat, to : Nat, days : [(Nat, Types.Day)]) : [Types.Day] {
    if (from > to) return [];
    let ms = PureMap.get(r.months, Text.compare, site);
    var out : [Types.Day] = [];
    var mo = monthOf(from);
    let lastMonth = monthOf(to);
    while (mo <= lastMonth) {
      let first = firstDay(mo);
      let last = lastDay(mo);
      let rolledEnd = if (r.upTo == 0) 0 else Nat.min(last, r.upTo - 1);
      let fromRollup = r.upTo > first and from <= first and to >= rolledEnd;
      if (fromRollup) {
        switch (ms) {
          case (?m) switch (PureMap.get(m, Nat.compare, mo)) {
            case (?x) out := Array.concat(out, [x]);
            case null {};
          };
          case null {};
        };
      };
      for ((d, day) in days.vals()) {
        if (d >= first and d <= last and (not fromRollup or d >= r.upTo)) out := Array.concat(out, [day]);
      };
      mo += 1;
    };
    out;
  };
}
