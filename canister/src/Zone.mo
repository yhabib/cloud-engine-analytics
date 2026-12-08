// Time zone arithmetic over the offset tables the dashboard sends. Pure: no state, no clock.
import Errors "Errors";
import Int "mo:core/Int";
import Result "mo:core/Result";
import Text "mo:core/Text";
import Types "Types";

module {
  public let maxOffsets : Nat = 48;
  let maxZoneName : Nat = 64;
  let maxMinutes : Int = 840;
  let secondsPerDay : Int = 86_400;
  let nsPerSecond : Int = 1_000_000_000;

  func floorDiv(a : Int, b : Int) : Int {
    let q = a / b;
    if (a - q * b < 0) q - 1 else q;
  };

  // The minutes of the last entry whose `from` <= seconds; the first entry's minutes before it; 0 for no entries.
  public func offsetAt(offsets : [Types.ZoneOffset], seconds : Int) : Int {
    if (offsets.size() == 0) return 0;
    if (seconds < offsets[0].from) return offsets[0].minutes;
    // invariant: offsets[lo].from <= seconds, and every index >= hi has from > seconds
    var lo : Nat = 0;
    var hi : Nat = offsets.size();
    while (hi > lo + 1) {
      let mid = (lo + hi) / 2;
      if (offsets[mid].from <= seconds) lo := mid else hi := mid;
    };
    offsets[lo].minutes;
  };

  // The local day number of a Unix second, rounded down for negative values.
  public func dayOf(offsets : [Types.ZoneOffset], seconds : Int) : Int {
    floorDiv(seconds + offsetAt(offsets, seconds) * 60, secondsPerDay);
  };

  // The first Unix second whose local day is >= day.
  public func startOf(offsets : [Types.ZoneOffset], day : Int) : Int {
    if (offsets.size() == 0) return day * secondsPerDay;
    var best : ?Int = null;
    func consider(c : Int) {
      if (dayOf(offsets, c) >= day) {
        switch (best) {
          case (?b) if (b <= c) return;
          case null {};
        };
        best := ?c;
      };
    };
    for (o in offsets.vals()) {
      let c = day * secondsPerDay - o.minutes * 60;
      if (offsetAt(offsets, c) == o.minutes) consider(c);
      consider(o.from);
    };
    switch (best) {
      case (?c) c;
      case null day * secondsPerDay;
    };
  };

  // Nanoseconds from nowNs to the first instant after it whose local day is greater. Always >= 1.
  public func nsToNextMidnight(offsets : [Types.ZoneOffset], nowNs : Int) : Nat {
    let s = floorDiv(nowNs, nsPerSecond);
    let d = dayOf(offsets, s);
    var best : ?Int = null;
    func consider(c : Int) {
      if (c > s and dayOf(offsets, c) > d) {
        switch (best) {
          case (?b) if (b <= c) return;
          case null {};
        };
        best := ?c;
      };
    };
    // the local midnight of a following day, valid when the offset in force there is the one used
    var k : Int = 1;
    while (best == null and k <= 3) {
      for (o in offsets.vals()) {
        let c = (d + k) * secondsPerDay - o.minutes * 60;
        if (offsetAt(offsets, c) == o.minutes) consider(c);
      };
      k += 1;
    };
    // an offset change can move the day on its own
    for (o in offsets.vals()) consider(o.from);
    let target = switch (best) {
      case (?c) c;
      case null (d + 1) * secondsPerDay - offsetAt(offsets, s) * 60; // not reachable with a sane table
    };
    let diff = target * nsPerSecond - nowNs;
    if (diff < 1) 1 else Int.abs(diff);
  };

  // Checks (c) and (d) of the contract, in that order.
  public func validate(zone : Text, offsets : [Types.ZoneOffset], nowSeconds : Int) : Result.Result<(), Text> {
    let n = zone.size();
    if (n < 1 or n > maxZoneName) return #err(Errors.invalidTimeZone);
    if (offsets.size() < 1 or offsets.size() > maxOffsets) return #err(Errors.invalidOffsets);
    if (offsets[0].from > nowSeconds) return #err(Errors.invalidOffsets);
    var i = 0;
    while (i < offsets.size()) {
      let m = offsets[i].minutes;
      if (m < -maxMinutes or m > maxMinutes) return #err(Errors.invalidOffsets);
      if (i > 0 and offsets[i].from <= offsets[i - 1].from) return #err(Errors.invalidOffsets);
      i += 1;
    };
    #ok;
  };
};
