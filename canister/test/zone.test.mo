import { suite; test } "mo:test";
import Array "mo:core/Array";
import Int "mo:core/Int";
import Text "mo:core/Text";
import Errors "../src/Errors";
import Types "../src/Types";
import Zone "../src/Zone";

func o(from : Int, minutes : Int) : Types.ZoneOffset = { from; minutes };
let ns : Int = 1_000_000_000;
let hour : Int = 3600;
let dayNs : Int = 86_400 * ns;

// Unix seconds of 2026-03-29T01:00:00Z and 2026-10-25T01:00:00Z
let springZ : Int = 1_774_746_000;
let autumnZ : Int = 1_792_890_000;
let zurich = [o(0, 60), o(springZ, 120), o(autumnZ, 60)];
let utc = [o(0, 0)];

func rep(n : Nat) : Text = Text.join(Array.tabulate<Text>(n, func _ = "a").vals(), "");
func entries(n : Nat) : [Types.ZoneOffset] = Array.tabulate<Types.ZoneOffset>(n, func i = o(i, 0));
func isErr(r : { #ok; #err : Text }, t : Text) : Bool = switch (r) { case (#err m) m == t; case _ false };
func isOk(r : { #ok; #err : Text }) : Bool = switch (r) { case (#ok) true; case _ false };

suite("offsetAt", func() {
  test("single entry, before and after it", func() {
    assert Zone.offsetAt(utc, 0) == 0;
    assert Zone.offsetAt([o(100, 90)], 50) == 90;
    assert Zone.offsetAt([o(100, 90)], 100) == 90;
    assert Zone.offsetAt([o(100, 90)], 1_000_000) == 90;
  });
  test("empty list", func() { assert Zone.offsetAt([], 123) == 0 });
  test("changes of Zurich", func() {
    assert Zone.offsetAt(zurich, springZ - 1) == 60;
    assert Zone.offsetAt(zurich, springZ) == 120;
    assert Zone.offsetAt(zurich, autumnZ - 1) == 120;
    assert Zone.offsetAt(zurich, autumnZ) == 60;
    assert Zone.offsetAt(zurich, -5) == 60;
  });
  test("after the last entry the last offset stays", func() {
    assert Zone.offsetAt(zurich, autumnZ + 100 * 365 * 86_400) == 60;
  });
  test("half and quarter hours", func() {
    let lordHowe = [o(0, 660), o(1_775_314_800, 630)]; // 2026-04-04T15:00:00Z
    assert Zone.offsetAt(lordHowe, 1_775_314_799) == 660;
    assert Zone.offsetAt(lordHowe, 1_775_314_800) == 630;
    assert Zone.offsetAt([o(0, 345)], 5) == 345;
  });
});

suite("dayOf", func() {
  test("UTC", func() {
    assert Zone.dayOf(utc, 0) == 0;
    assert Zone.dayOf(utc, 86_399) == 0;
    assert Zone.dayOf(utc, 86_400) == 1;
  });
  test("the local day stays the same across both Zurich changes", func() {
    assert Zone.dayOf(zurich, springZ - 1) == springZ / 86_400;
    assert Zone.dayOf(zurich, springZ) == springZ / 86_400;
    assert Zone.dayOf(zurich, autumnZ - 1) == autumnZ / 86_400;
    assert Zone.dayOf(zurich, autumnZ) == autumnZ / 86_400;
  });
  test("negative offset around local midnight", func() {
    let z = [o(0, -300)];
    // local midnight of day 1 is 05:00Z on day 1... i.e. second 86_400 + 18_000
    assert Zone.dayOf(z, 86_400 + 18_000 - 1) == 0;
    assert Zone.dayOf(z, 86_400 + 18_000) == 1;
  });
  test("negative seconds round down", func() {
    assert Zone.dayOf(utc, -1) == -1;
    assert Zone.dayOf(utc, -86_400) == -1;
    assert Zone.dayOf(utc, -86_401) == -2;
    assert Zone.dayOf([o(-1_000_000, -300)], -1) == -1;
  });
  test("Kathmandu", func() {
    // 18:14:59Z is 23:59:59 local, 18:15:00Z is the next day
    assert Zone.dayOf([o(0, 345)], 86_400 + 18 * 3600 + 14 * 60 + 59) == 1;
    assert Zone.dayOf([o(0, 345)], 86_400 + 18 * 3600 + 15 * 60) == 2;
  });
});

suite("nsToNextMidnight", func() {
  test("UTC", func() {
    assert Zone.nsToNextMidnight(utc, 0) == 86_400 * 1_000_000_000;
    assert Zone.nsToNextMidnight(utc, 86_399 * ns) == 1_000_000_000;
    assert Zone.nsToNextMidnight(utc, 86_400 * ns - 1) == 1;
  });
  test("fractions of a second", func() {
    assert Zone.nsToNextMidnight(utc, 5 * ns + 123) == Int.abs(86_400 * ns - 5 * ns - 123);
  });
  test("negative offset and negative time", func() {
    let z = [o(0, -300)];
    assert Zone.nsToNextMidnight(z, (86_400 + 18_000 - 1) * ns) == 1_000_000_000;
    assert Zone.nsToNextMidnight(z, (86_400 + 18_000) * ns) == 86_400 * 1_000_000_000;
    assert Zone.nsToNextMidnight(utc, -1) == 1;
    assert Zone.nsToNextMidnight(utc, -86_400 * ns) == 86_400 * 1_000_000_000;
  });
  test("30 and 45 minute offsets", func() {
    // Kathmandu: midnight at 18:15Z
    let k = [o(0, 345)];
    assert Zone.nsToNextMidnight(k, (18 * hour + 14 * 60) * ns) == 60 * 1_000_000_000;
    // Lord Howe after the change: +10:30
    let lh = [o(0, 660), o(1_775_314_800, 630)];
    let t : Int = 1_790_000_000;
    let local = t + 630 * 60;
    let expected = (local / 86_400 + 1) * 86_400 - local;
    assert Zone.nsToNextMidnight(lh, t * ns) == Int.abs(expected * ns);
  });
  test("a 23 hour day (Zurich, 2026-03-29)", func() {
    // local midnight of 2026-03-29 is 2026-03-28T23:00Z; of 03-30 is 03-29T22:00Z
    let m28 = springZ - 2 * hour;
    assert Zone.nsToNextMidnight(zurich, m28 * ns) == Int.abs(23 * hour * ns);
    assert Zone.nsToNextMidnight(zurich, (m28 - 1) * ns) == 1_000_000_000;
    // just before the change, the midnight is computed with the new offset
    assert Zone.nsToNextMidnight(zurich, (springZ - 1) * ns) == Int.abs((21 * hour + 1) * ns);
    assert Zone.nsToNextMidnight(zurich, springZ * ns) == Int.abs(21 * hour * ns);
  });
  test("a 25 hour day (Zurich, 2026-10-25)", func() {
    // local midnight of 2026-10-25 is 2026-10-24T22:00Z; of 10-26 is 10-25T23:00Z
    let m25 = autumnZ - 3 * hour;
    assert Zone.nsToNextMidnight(zurich, m25 * ns) == Int.abs(25 * hour * ns);
    assert Zone.nsToNextMidnight(zurich, (autumnZ - 1) * ns) == Int.abs((22 * hour + 1) * ns);
    assert Zone.nsToNextMidnight(zurich, autumnZ * ns) == Int.abs(22 * hour * ns);
    assert Zone.dayOf(zurich, m25) == Zone.dayOf(zurich, m25 - 1) + 1;
    assert Zone.dayOf(zurich, m25 + 25 * hour) == Zone.dayOf(zurich, m25) + 1;
  });
  test("a change right before the midnight is taken into account", func() {
    // +0 until second 80_000, then +120: the day 0 ends at 79_200 if the new offset applied,
    // but at 80_000 the day is already 1 local day... the change is the first instant of a new day
    let z = [o(0, 0), o(80_000, 480)];
    assert Zone.dayOf(z, 79_999) == 0;
    assert Zone.dayOf(z, 80_000) == 1;
    assert Zone.nsToNextMidnight(z, 79_000 * ns) == Int.abs(1_000 * ns);
  });
  test("a time after the last entry", func() {
    let t : Int = autumnZ + 400 * 86_400;
    assert Zone.nsToNextMidnight(zurich, t * ns) > 0;
    assert Zone.dayOf(zurich, t + Int.abs(Zone.nsToNextMidnight(zurich, t * ns) / ns)) == Zone.dayOf(zurich, t) + 1;
  });
});

suite("validate", func() {
  let now : Int = 1_800_000_000;
  let ok1 = [o(0, 60)];
  test("zone length", func() {
    assert isErr(Zone.validate("", ok1, now), Errors.invalidTimeZone);
    assert isOk(Zone.validate("a", ok1, now));
    assert isOk(Zone.validate(rep(64), ok1, now));
    assert isErr(Zone.validate(rep(65), ok1, now), Errors.invalidTimeZone);
  });
  test("the zone is checked before the offsets", func() {
    assert isErr(Zone.validate("", [], now), Errors.invalidTimeZone);
  });
  test("number of entries", func() {
    assert isErr(Zone.validate("z", [], now), Errors.invalidOffsets);
    assert isOk(Zone.validate("z", entries(1), now));
    assert isOk(Zone.validate("z", entries(48), now));
    assert isErr(Zone.validate("z", entries(49), now), Errors.invalidOffsets);
  });
  test("from is strictly ascending", func() {
    assert isErr(Zone.validate("z", [o(0, 0), o(0, 60)], now), Errors.invalidOffsets);
    assert isErr(Zone.validate("z", [o(5, 0), o(3, 60)], now), Errors.invalidOffsets);
    assert isOk(Zone.validate("z", [o(0, 0), o(1, 60)], now));
  });
  test("minutes range", func() {
    assert isErr(Zone.validate("z", [o(0, -841)], now), Errors.invalidOffsets);
    assert isOk(Zone.validate("z", [o(0, -840)], now));
    assert isOk(Zone.validate("z", [o(0, 840)], now));
    assert isErr(Zone.validate("z", [o(0, 841)], now), Errors.invalidOffsets);
    assert isErr(Zone.validate("z", [o(0, 0), o(1, 841)], now), Errors.invalidOffsets);
  });
  test("the first from is not in the future", func() {
    assert isOk(Zone.validate("z", [o(now, 0)], now));
    assert isErr(Zone.validate("z", [o(now + 1, 0)], now), Errors.invalidOffsets);
  });
});
