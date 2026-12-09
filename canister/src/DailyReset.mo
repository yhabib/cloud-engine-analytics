import Int "mo:core/Int";
import Durations "Durations";
import Engagement "Engagement";
import Hits "Hits";
import Live "Live";
import RateLimit "RateLimit";
import Store "Store";
import Visitor "Visitor";

/// The reset that runs at 00:00 UTC, so no visitor hash, session state or salt of a past
/// day is kept even when no beacon arrives. Pure: the caller stores the returned state.
module {
  public type State = {
    days : Store.State;
    live : Live.State;
    hits : Hits.State;
    durations : Durations.State;
    engagement : Engagement.State;
    salt : ?Visitor.Salt;
    visitorWindow : RateLimit.Window;
    siteWindow : RateLimit.Window;
  };

  let dayNs : Nat = 86_400_000_000_000;

  /// Resets everything keyed by visitor or by salt once `nowNs` is in a later UTC day.
  /// Idempotent; a salt of today is kept.
  public func run(s : State, nowNs : Int) : State {
    let today = Visitor.dayOf(nowNs);
    let minute = RateLimit.minuteOf(nowNs);
    {
      days = Store.resetDay(s.days, today);
      live = Live.resetDay(s.live, today);
      hits = Hits.resetDay(s.hits, today);
      durations = Durations.prune(s.durations, today);
      engagement = Engagement.prune(s.engagement, today);
      salt = switch (s.salt) { case (?x) { if (x.day < today) null else s.salt }; case null null };
      visitorWindow = RateLimit.roll(s.visitorWindow, minute);
      siteWindow = RateLimit.roll(s.siteWindow, minute);
    };
  };

  /// Nanoseconds from `nowNs` to the next 00:00 UTC (between 1 and one day).
  public func nsUntilNextDay(nowNs : Int) : Nat {
    if (nowNs < 0) return dayNs;
    (Visitor.dayOf(nowNs) + 1) * dayNs - Int.abs(nowNs);
  };
};
