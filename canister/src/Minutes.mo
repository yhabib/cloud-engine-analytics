import Array "mo:core/Array";
import Int "mo:core/Int";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Types "Types";

/// Page views and visitors for each minute of the last 30 minutes, per site, for `realtime`.
/// Only counts are stored. Whether a visitor is new in a minute is decided by the caller
/// (from `Live.lastSeen`), so no visitor hashes are kept here.
module {
  /// Number of minutes kept and returned.
  public let window : Nat = 30;

  public type Counts = { views : Nat; visitors : Nat };

  /// site -> minute number -> counts.
  public type State = PureMap.Map<Text, PureMap.Map<Nat, Counts>>;

  public func empty() : State = PureMap.empty<Text, PureMap.Map<Nat, Counts>>();

  /// Minute number = floor(unix ms / 60000).
  public func minuteOf(nowNs : Int) : Nat = if (nowNs < 0) 0 else Int.abs(nowNs / 60_000_000_000);

  /// Count a page view in the current minute of `site` (and a visitor when `newVisitorInMinute`),
  /// and drop the minutes of that site that are 30 or more minutes old.
  public func record(s : State, site : Text, newVisitorInMinute : Bool, nowNs : Int) : State {
    let now = minuteOf(nowNs);
    var m = switch (PureMap.get(s, Text.compare, site)) {
      case (?m) m;
      case null PureMap.empty<Nat, Counts>();
    };
    m := PureMap.filter<Nat, Counts>(m, Nat.compare, func(k, _) = k + window > now);
    let c = switch (PureMap.get(m, Nat.compare, now)) {
      case (?c) c;
      case null ({ views = 0; visitors = 0 } : Counts);
    };
    m := PureMap.add(m, Nat.compare, now, { views = c.views + 1; visitors = c.visitors + (if (newVisitorInMinute) { 1 } else { 0 }) });
    PureMap.add(s, Text.compare, site, m);
  };

  /// Exactly 30 rows for the minutes now-29 .. now, ascending, zero rows included.
  public func rows(s : State, site : Text, nowNs : Int) : [Types.MinuteRow] {
    let now = minuteOf(nowNs);
    let m = PureMap.get(s, Text.compare, site);
    // Before minute 29 of the epoch there are no earlier minutes; count from 0 up.
    let first : Nat = if (now + 1 >= window) now + 1 - window else 0;
    let n = window;
    Array.tabulate<Types.MinuteRow>(n, func(i : Nat) : Types.MinuteRow {
      let k = first + i;
      let c = switch (m) {
        case (?m) PureMap.get(m, Nat.compare, k);
        case null null;
      };
      switch (c) {
        case (?c) ({ minute = k; views = c.views; visitors = c.visitors } : Types.MinuteRow);
        case null ({ minute = k; views = 0; visitors = 0 } : Types.MinuteRow);
      };
    });
  };

  public func deleteSite(s : State, site : Text) : State = PureMap.remove(s, Text.compare, site);

  /// Number of minutes stored for a site (for tests).
  public func size(s : State, site : Text) : Nat = switch (PureMap.get(s, Text.compare, site)) {
    case (?m) PureMap.size(m);
    case null 0;
  };
};
