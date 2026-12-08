import { suite; test } "mo:test";
import Types "../src/Types";
import Zone "../src/Zone";

func o(from : Int, minutes : Int) : Types.ZoneOffset = { from; minutes };

let day : Int = 86_400;
let plus13 = [o(0, 780)];
let minus8 = [o(0, -480)];

// Unix seconds of 2026-03-29T01:00:00Z and 2026-10-25T01:00:00Z
let springZ : Int = 1_774_746_000;
let autumnZ : Int = 1_792_890_000;
let zurich = [o(0, 60), o(springZ, 120), o(autumnZ, 60)];

suite("Zone.startOf", func() {
  test("empty offsets uses UTC", func() {
    assert Zone.startOf([], 0) == 0;
    assert Zone.startOf([], 1) == day;
    assert Zone.startOf([], 20_000) == 20_000 * day;
    assert Zone.startOf([], -1) == -day;
  });

  test("UTC+13 and UTC-8 fixed offsets", func() {
    let d : Int = 20_000;
    let s13 = Zone.startOf(plus13, d);
    assert s13 == d * day - 780 * 60;
    assert Zone.dayOf(plus13, s13) == d;
    assert Zone.dayOf(plus13, s13 - 1) == d - 1;

    let sm8 = Zone.startOf(minus8, d);
    assert sm8 == d * day + 480 * 60;
    assert Zone.dayOf(minus8, sm8) == d;
    assert Zone.dayOf(minus8, sm8 - 1) == d - 1;

    // negative day
    let sn13 = Zone.startOf(plus13, -1);
    assert Zone.dayOf(plus13, sn13) == -1;
    assert Zone.dayOf(plus13, sn13 - 1) == -2;
  });

  test("23-hour and 25-hour DST days", func() {
    let springDay : Int = springZ / day;
    let springStart = Zone.startOf(zurich, springDay);
    let springNext = Zone.startOf(zurich, springDay + 1);
    assert springNext - springStart == 82_800;
    assert Zone.dayOf(zurich, springStart) == springDay;
    assert Zone.dayOf(zurich, springStart - 1) == springDay - 1;
    assert Zone.dayOf(zurich, springNext) == springDay + 1;
    assert Zone.dayOf(zurich, springNext - 1) == springDay;

    let autumnDay : Int = autumnZ / day;
    let autumnStart = Zone.startOf(zurich, autumnDay);
    let autumnNext = Zone.startOf(zurich, autumnDay + 1);
    assert autumnNext - autumnStart == 90_000;
    assert Zone.dayOf(zurich, autumnStart) == autumnDay;
    assert Zone.dayOf(zurich, autumnStart - 1) == autumnDay - 1;
    assert Zone.dayOf(zurich, autumnNext) == autumnDay + 1;
    assert Zone.dayOf(zurich, autumnNext - 1) == autumnDay;
  });

  test("non-monotone offset drop at local 00:30 returns the first midnight", func() {
    let d : Int = 20_000;
    let dropAt = d * day - 1_800; // 23:30 UTC (local 00:30 under +60), drops to UTC+0
    let z = [o(0, 60), o(dropAt, 0)];
    let s = Zone.startOf(z, d);
    assert s == d * day - 3_600;
    assert Zone.dayOf(z, s) == d;
    assert Zone.dayOf(z, s - 1) == d - 1;
    assert Zone.dayOf(z, dropAt) == d - 1;
    assert Zone.dayOf(z, d * day) == d;
  });

  test("offset jump across midnight uses o.from", func() {
    let z = [o(0, 0), o(80_000, 480)];
    assert Zone.startOf(z, 1) == 80_000;
    assert Zone.dayOf(z, 79_999) == 0;
    assert Zone.dayOf(z, 80_000) == 1;
  });
});
