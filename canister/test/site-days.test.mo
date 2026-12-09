import { suite; test } "mo:test";
import Int "mo:core/Int";
import SiteDays "../src/SiteDays";
import Types "../src/Types";
import Zone "../src/Zone";

func o(from : Int, minutes : Int) : Types.ZoneOffset = { from; minutes };

let ns : Int = 1_000_000_000;
let hour : Int = 3_600;
let day : Int = 86_400;

let plus13 = [o(0, 780)];
let minus8 = [o(0, -480)];

// Unix seconds of 2026-03-29T01:00:00Z and 2026-10-25T01:00:00Z
let springZ : Int = 1_774_746_000;
let autumnZ : Int = 1_792_890_000;
let zurich = [o(0, 60), o(springZ, 120), o(autumnZ, 60)];

func unwrap(e : ?SiteDays.Entry) : SiteDays.Entry = switch (e) {
  case (?x) x;
  case null { assert false; { day = 0; start = 0; since = 0; local = 0 } };
};

suite("SiteDays", func() {
  test("new entry and floor", func() {
    let s0 = SiteDays.empty();
    assert SiteDays.get(s0, "a") == null;

    let d : Nat = 20_000;
    let nowSec = Zone.startOf(plus13, d) + 500;
    let e = SiteDays.current(s0, "a", plus13, nowSec * ns, 0);
    assert e == { day = d; start = Zone.startOf(plus13, d); since = d; local = d };

    // floor above local day holds the day and sets start = nowSec
    let floor : Nat = 20_005;
    let eFloor = SiteDays.current(s0, "a", plus13, nowSec * ns, floor);
    assert eFloor == { day = floor; start = nowSec; since = floor; local = d };

    // One nanosecond before the epoch rounds down to second -1 and clamps the day to 0.
    let eNeg = SiteDays.current(s0, "a", [], -1, 0);
    assert eNeg == { day = 0; start = -1; since = 0; local = -1 };
  });

  test("current and advance around local midnight for UTC+13 and UTC-8", func() {
    let d : Nat = 20_000;

    // UTC+13
    let m13 = Zone.startOf(plus13, d + 1);
    let (s1, r1) = SiteDays.advance(SiteDays.empty(), "a", plus13, (m13 - 10) * ns, 0);
    assert r1;
    assert unwrap(SiteDays.get(s1, "a")) == { day = d; start = Zone.startOf(plus13, d); since = d; local = d };

    // 1 second before local midnight: same local day, no reset
    assert SiteDays.current(s1, "a", plus13, (m13 - 1) * ns, 0).day == d;
    let (s2, r2) = SiteDays.advance(s1, "a", plus13, (m13 - 1) * ns, 0);
    assert not r2;
    assert unwrap(SiteDays.get(s2, "a")).day == d;

    // The day changes at midnight, and advancing one second later resets the site.
    let after13 : SiteDays.Entry = { day = d + 1; start = m13; since = d; local = d + 1 };
    assert SiteDays.current(s2, "a", plus13, m13 * ns, 0) == after13;
    assert SiteDays.current(s2, "a", plus13, (m13 + 1) * ns, 0) == after13;
    let (s3, r3) = SiteDays.advance(s2, "a", plus13, (m13 + 1) * ns, 0);
    assert r3;
    assert unwrap(SiteDays.get(s3, "a")) == after13;

    // second advance in the same local day gives false
    let (s4, r4) = SiteDays.advance(s3, "a", plus13, (m13 + 2) * ns, 0);
    assert not r4;
    assert unwrap(SiteDays.get(s4, "a")) == after13;

    // UTC-8
    let m8 = Zone.startOf(minus8, d + 1);
    let (u1, ur1) = SiteDays.advance(SiteDays.empty(), "b", minus8, (m8 - 1) * ns, 0);
    assert ur1;
    assert unwrap(SiteDays.get(u1, "b")) == { day = d; start = Zone.startOf(minus8, d); since = d; local = d };

    assert SiteDays.current(u1, "b", minus8, (m8 - 1) * ns, 0).day == d;
    let (u2, ur2) = SiteDays.advance(u1, "b", minus8, (m8 - 1) * ns, 0);
    assert not ur2;
    let (_, beforeReset8) = SiteDays.advance(u2, "b", minus8, m8 * ns - 1, 0);
    assert not beforeReset8;

    let after8 : SiteDays.Entry = { day = d + 1; start = m8; since = d; local = d + 1 };
    assert SiteDays.current(u2, "b", minus8, m8 * ns, 0) == after8;
    assert SiteDays.current(u2, "b", minus8, (m8 + 1) * ns, 0) == after8;
    let (u3, ur3) = SiteDays.advance(u2, "b", minus8, (m8 + 1) * ns, 0);
    assert ur3;
    assert unwrap(SiteDays.get(u3, "b")) == after8;

    let (_, ur4) = SiteDays.advance(u3, "b", minus8, (m8 + 100) * ns, 0);
    assert not ur4;
  });

  test("zone change forward (UTC-8 -> UTC+13)", func() {
    // 00:00 UTC of day 20_000: UTC-8 is day 19_999, UTC+13 is day 20_000
    let nowSec : Int = 20_000 * day;
    let (s1, _) = SiteDays.advance(SiteDays.empty(), "a", minus8, nowSec * ns, 0);
    assert unwrap(SiteDays.get(s1, "a")).day == 19_999;

    let (s2, reset) = SiteDays.setZone(s1, "a", minus8, plus13, false, nowSec * ns, 0);
    assert reset;
    assert unwrap(SiteDays.get(s2, "a")) == { day = 20_000; start = nowSec; since = 20_000; local = 20_000 };
  });

  test("zone change back (UTC+13 -> UTC-8) holds the day until the new zone passes it", func() {
    // 00:00 UTC of day 20_000: UTC+13 is day 20_000, UTC-8 is day 19_999
    let nowSec : Int = 20_000 * day;
    let (s1, _) = SiteDays.advance(SiteDays.empty(), "a", plus13, nowSec * ns, 0);
    let e1 = unwrap(SiteDays.get(s1, "a"));
    assert e1.day == 20_000;

    let (s2, r2) = SiteDays.setZone(s1, "a", plus13, minus8, false, nowSec * ns, 0);
    assert r2;
    assert unwrap(SiteDays.get(s2, "a")) == { day = 20_000; start = e1.start; since = 20_001; local = 19_999 };

    // Before UTC-8 midnight of day 20_000: no reset, day still 20_000
    let m20000 = Zone.startOf(minus8, 20_000);
    let (s3, r3) = SiteDays.advance(s2, "a", minus8, (m20000 - 1) * ns, 0);
    assert not r3;
    assert unwrap(SiteDays.get(s3, "a")).day == 20_000;

    // At UTC-8 midnight of day 20_000: reset is true, day is still held at 20_000, start unchanged, local advances
    let (s4, r4) = SiteDays.advance(s3, "a", minus8, m20000 * ns, 0);
    assert r4;
    assert unwrap(SiteDays.get(s4, "a")) == { day = 20_000; start = e1.start; since = 20_001; local = 20_000 };

    // At UTC-8 midnight of day 20_001: new zone passes held day, day grows to 20_001
    let m20001 = Zone.startOf(minus8, 20_001);
    let (s5, r5) = SiteDays.advance(s4, "a", minus8, m20001 * ns, 0);
    assert r5;
    assert unwrap(SiteDays.get(s5, "a")) == { day = 20_001; start = m20001; since = 20_001; local = 20_001 };
  });

  test("sameZone = true with new offsets keeps since", func() {
    let nowSec : Int = 20_000 * day;
    let (s1, _) = SiteDays.advance(SiteDays.empty(), "a", plus13, nowSec * ns, 0);
    let (s2, _) = SiteDays.setZone(s1, "a", plus13, minus8, false, nowSec * ns, 0);
    assert unwrap(SiteDays.get(s2, "a")).since == 20_001;

    // Refreshing offsets for the same zone keeps since = 20_001
    let extendedMinus8 = [o(0, -480), o(20_100 * day, -420)];
    let (s3, r3) = SiteDays.setZone(s2, "a", minus8, extendedMinus8, true, (nowSec + 60) * ns, 0);
    assert not r3;
    assert unwrap(SiteDays.get(s3, "a")).since == 20_001;

    // Even when crossing a local midnight, sameZone = true keeps since
    let m20001 = Zone.startOf(extendedMinus8, 20_001);
    let (s4, r4) = SiteDays.setZone(s3, "a", minus8, extendedMinus8, true, m20001 * ns, 0);
    assert r4;
    assert unwrap(SiteDays.get(s4, "a")) == { day = 20_001; start = m20001; since = 20_001; local = 20_001 };
  });

  test("23-hour and 25-hour DST days", func() {
    // 23-hour day (spring forward)
    let springDay : Nat = Int.abs(springZ / day);
    let springStart = Zone.startOf(zurich, springDay);
    let springNext = Zone.startOf(zurich, springDay + 1);
    assert springNext - springStart == 23 * hour;

    let (s1, r1) = SiteDays.advance(SiteDays.empty(), "z", zurich, (springStart + 10) * ns, 0);
    assert r1;
    assert unwrap(SiteDays.get(s1, "z")) == { day = springDay; start = springStart; since = springDay; local = springDay };

    let (s2, r2) = SiteDays.advance(s1, "z", zurich, (springNext - 1) * ns, 0);
    assert not r2;
    let (s3, r3) = SiteDays.advance(s2, "z", zurich, springNext * ns, 0);
    assert r3;
    assert unwrap(SiteDays.get(s3, "z")) == { day = springDay + 1; start = springNext; since = springDay; local = springDay + 1 };

    // 25-hour day (autumn fall back)
    let autumnDay : Nat = Int.abs(autumnZ / day);
    let autumnStart = Zone.startOf(zurich, autumnDay);
    let autumnNext = Zone.startOf(zurich, autumnDay + 1);
    assert autumnNext - autumnStart == 25 * hour;

    let (a1, ar1) = SiteDays.advance(SiteDays.empty(), "z", zurich, (autumnStart + 10) * ns, 0);
    assert ar1;
    assert unwrap(SiteDays.get(a1, "z")) == { day = autumnDay; start = autumnStart; since = autumnDay; local = autumnDay };

    let (a2, ar2) = SiteDays.advance(a1, "z", zurich, (autumnNext - 1) * ns, 0);
    assert not ar2;
    let (a3, ar3) = SiteDays.advance(a2, "z", zurich, autumnNext * ns, 0);
    assert ar3;
    assert unwrap(SiteDays.get(a3, "z")) == { day = autumnDay + 1; start = autumnNext; since = autumnDay; local = autumnDay + 1 };
  });

  test("remove", func() {
    let nowSec : Int = 20_000 * day;
    let (s1, _) = SiteDays.advance(SiteDays.empty(), "a", plus13, nowSec * ns, 0);
    let (s2, _) = SiteDays.advance(s1, "b", minus8, nowSec * ns, 0);
    let s3 = SiteDays.remove(s2, "a");
    assert SiteDays.get(s3, "a") == null;
    assert SiteDays.get(s3, "b") != null;
  });

  test("nextDelay", func() {
    // empty list gives time to 00:00 UTC
    let t0 : Int = 20_000 * day + 6 * hour;
    assert SiteDays.nextDelay([], t0 * ns) == Int.abs(18 * hour * ns);

    // 00:00 UTC: UTC+13 is 13:00 (11h left), UTC-8 is 16:00 (8h left) -> 8h
    let t1 : Int = 20_000 * day;
    assert SiteDays.nextDelay([plus13, minus8], t1 * ns) == Int.abs(8 * hour * ns);

    // 10:00 UTC: UTC+13 is 23:00 (1h left), UTC-8 is 02:00 (22h left) -> 1h
    let t2 : Int = 20_000 * day + 10 * hour;
    assert SiteDays.nextDelay([plus13, minus8], t2 * ns) == Int.abs(1 * hour * ns);

    // always >= 1, even 1 ns before midnight
    let m13 = Zone.startOf(plus13, 20_001);
    assert SiteDays.nextDelay([plus13, minus8], m13 * ns - 1) == 1;
    assert SiteDays.nextDelay([], (20_001 * day) * ns - 1) == 1;
  });
});
