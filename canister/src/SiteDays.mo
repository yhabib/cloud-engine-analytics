// Current day of each site in its time zone. Pure: no clock, no state.
import Int "mo:core/Int";
import Nat "mo:core/Nat";
import PureMap "mo:core/pure/Map";
import Text "mo:core/Text";
import Types "Types";
import Zone "Zone";

module {
  public type Entry = { day : Nat; start : Int; since : Nat; local : Int };
  public type State = PureMap.Map<Text, Entry>;

  let nsPerSecond : Int = 1_000_000_000;

  func floorDiv(a : Int, b : Int) : Int {
    let q = a / b;
    if (a - q * b < 0) q - 1 else q;
  };

  func clampNat(x : Int) : Nat {
    if (x < 0) 0 else Int.abs(x);
  };

  public func empty() : State { PureMap.empty() };

  public func get(s : State, site : Text) : ?Entry {
    PureMap.get(s, Text.compare, site);
  };

  public func current(s : State, site : Text, offsets : [Types.ZoneOffset], nowNs : Int, floor : Nat) : Entry {
    let nowSec = floorDiv(nowNs, nsPerSecond);
    let local = Zone.dayOf(offsets, nowSec);
    let localNat = clampNat(local);
    switch (PureMap.get(s, Text.compare, site)) {
      case null {
        let day = Nat.max(localNat, floor);
        let start = Int.min(Zone.startOf(offsets, day), nowSec);
        { day; start; since = day; local };
      };
      case (?e) {
        if (local > e.local) {
          let day = Nat.max(e.day, localNat);
          let start = if (day > e.day) Int.min(Zone.startOf(offsets, day), nowSec) else e.start;
          { day; start; since = e.since; local };
        } else {
          e;
        };
      };
    };
  };

  public func advance(s : State, site : Text, offsets : [Types.ZoneOffset], nowNs : Int, floor : Nat) : (State, Bool) {
    let nowSec = floorDiv(nowNs, nsPerSecond);
    let local = Zone.dayOf(offsets, nowSec);
    let reset = switch (PureMap.get(s, Text.compare, site)) {
      case null true;
      case (?e) local > e.local;
    };
    if (not reset) return (s, false);
    let entry = current(s, site, offsets, nowNs, floor);
    (PureMap.add(s, Text.compare, site, entry), true);
  };

  public func setZone(
    s : State,
    site : Text,
    oldOffsets : [Types.ZoneOffset],
    newOffsets : [Types.ZoneOffset],
    sameZone : Bool,
    nowNs : Int,
    floor : Nat,
  ) : (State, Bool) {
    if (sameZone) return advance(s, site, newOffsets, nowNs, floor);
    let nowSec = floorDiv(nowNs, nsPerSecond);
    let e0 = current(s, site, oldOffsets, nowNs, floor);
    let d = e0.day;
    let z = Zone.dayOf(newOffsets, nowSec);
    let entry : Entry = if (z > d) {
      let zNat = Int.abs(z);
      { day = zNat; start = nowSec; since = zNat; local = z };
    } else {
      { day = d; start = e0.start; since = d + 1; local = z };
    };
    (PureMap.add(s, Text.compare, site, entry), true);
  };

  public func remove(s : State, site : Text) : State {
    PureMap.remove(s, Text.compare, site);
  };

  public func nextDelay(offsetsList : [[Types.ZoneOffset]], nowNs : Int) : Nat {
    if (offsetsList.size() == 0) return Zone.nsToNextMidnight([], nowNs);
    var best = Zone.nsToNextMidnight(offsetsList[0], nowNs);
    var i = 1;
    while (i < offsetsList.size()) {
      let d = Zone.nsToNextMidnight(offsetsList[i], nowNs);
      if (d < best) best := d;
      i += 1;
    };
    best;
  };
};
