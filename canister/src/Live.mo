import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Sites "Sites";
import Visitor "Visitor";

/// A small window of recent visitors per site, for the "here now" count.
/// Separate from `Store`: it holds only the last minutes and is dropped at the
/// end of the day of the site (each local midnight), because the visitor hash changes every day.
module {
  /// 5 minutes in nanoseconds.
  public let windowNs : Int = 300_000_000_000;

  // The site rate limit is 3000 beacons per minute (`Beacon.siteLimitPerMinute`).
  // 5 minutes span up to 6 minute buckets, so at most 6 * 3000 = 18000 beacons
  // are accepted in the window. 20000 holds all of them.
  public let maxPerSite : Nat = 20_000;

  /// site -> visitor hash -> time (ns) of that visitor's last page view.
  public type State = { sites : PureMap.Map<Text, PureMap.Map<Text, Int>>; day : Nat };

  public func empty() : State = { sites = PureMap.empty<Text, PureMap.Map<Text, Int>>(); day = 0 };

  /// If `today > s.day`, drops every visitor and moves to `today`; otherwise `s` unchanged.
  public func resetDay(s : State, today : Nat) : State {
    if (today > s.day) { { sites = PureMap.empty<Text, PureMap.Map<Text, Int>>(); day = today } } else s;
  };

  public func record(s : State, site : Text, visitor : Text, nowNs : Int) : State {
    recordOn(resetDay(s, Visitor.dayOf(nowNs)), site, visitor, nowNs);
  };

  /// `record` without the day-change step; other sites are kept.
  public func recordOn(base : State, site : Text, visitor : Text, nowNs : Int) : State {
    var m = switch (PureMap.get(base.sites, Text.compare, site)) {
      case (?m) m;
      case null PureMap.empty<Text, Int>();
    };
    if (PureMap.get(m, Text.compare, visitor) == null and PureMap.size(m) >= maxPerSite) {
      m := PureMap.filter<Text, Int>(m, Text.compare, func(_, t) = nowNs - t < windowNs);
      if (PureMap.size(m) >= maxPerSite) return base;
    };
    m := PureMap.add(m, Text.compare, visitor, nowNs);
    { base with sites = PureMap.add(base.sites, Text.compare, site, m) };
  };

  public func count(s : State, site : Text, nowNs : Int) : Nat {
    let ?m = PureMap.get(s.sites, Text.compare, site) else return 0;
    let today = Visitor.dayOf(nowNs);
    var n = 0;
    for ((_, t) in PureMap.entries(m)) {
      if (nowNs - t < windowNs and Visitor.dayOf(t) == today) n += 1;
    };
    n;
  };

  /// The visitors of `site` with `nowNs - t < windowNs` and `t >= startNs`.
  public func countSince(s : State, site : Text, nowNs : Int, startNs : Int) : Nat {
    let ?m = PureMap.get(s.sites, Text.compare, site) else return 0;
    var n = 0;
    for ((_, t) in PureMap.entries(m)) {
      if (nowNs - t < windowNs and t >= startNs) n += 1;
    };
    n;
  };

  /// Time (ns) of the last page view of `visitor` on `site`, or null if there is none today.
  public func lastSeen(s : State, site : Text, visitor : Text) : ?Int {
    let ?m = PureMap.get(s.sites, Text.compare, site) else return null;
    PureMap.get(m, Text.compare, visitor);
  };

  public func deleteSite(s : State, site : Text) : State {
    { s with sites = PureMap.remove(s.sites, Text.compare, site) };
  };

  public func read(s : State, sites : [Sites.Site], publicList : [Text], site : Text, isOwner : Bool, nowNs : Int) : ?Nat {
    if (not Sites.canRead(sites, publicList, site, isOwner)) return null;
    ?count(s, site, nowNs);
  };
};
