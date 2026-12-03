import Nat "mo:core/Nat";
import Int "mo:core/Int";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";

module {
  /// Counts per key within one fixed one-minute window.
  public type Window = { minute : Nat; counts : PureMap.Map<Text, Nat> };

  let nsPerMinute : Nat = 60_000_000_000;

  /// A window for minute 0 with no counts.
  public func empty() : Window = { minute = 0; counts = PureMap.empty<Text, Nat>() };

  /// The minute number of a time in nanoseconds (0 for negative input).
  public func minuteOf(nowNs : Int) : Nat {
    if (nowNs < 0) 0 else Int.abs(nowNs) / nsPerMinute;
  };

  /// `w` if it is already for `minute`, else an empty window for `minute`.
  public func roll(w : Window, minute : Nat) : Window {
    if (w.minute == minute) w else ({ minute = minute; counts = PureMap.empty<Text, Nat>() });
  };

  /// The count for `key`, 0 if absent.
  public func count(w : Window, key : Text) : Nat {
    switch (PureMap.get(w.counts, Text.compare, key)) {
      case (?n) n;
      case null 0;
    };
  };

  /// A window where the count for `key` is one higher.
  public func increment(w : Window, key : Text) : Window {
    { w with counts = PureMap.add(w.counts, Text.compare, key, count(w, key) + 1) };
  };
}
