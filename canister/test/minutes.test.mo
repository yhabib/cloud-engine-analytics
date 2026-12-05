import { suite; test } "mo:test";
import Minutes "../src/Minutes";

let minNs : Int = 60_000_000_000;
let t0 : Int = 1_000_000 * minNs;

suite("Minutes", func() {
  var s = Minutes.empty();
  var r = Minutes.rows(s, "a", t0);

  test("30 rows, ascending, zeros", func() {
    // 1. 30 rows, ascending, zeros
    s := Minutes.empty();
    r := Minutes.rows(s, "a", t0);
    assert r.size() == 30;
    assert r[0].minute == 1_000_000 - 29;
    assert r[29].minute == 1_000_000;
    for (i in r.keys()) {
      assert r[i].views == 0 and r[i].visitors == 0;
      if (i > 0) assert r[i].minute == r[i - 1].minute + 1;
    };
  });

  test("views per minute; a visitor counts once per minute", func() {
    // 2. views per minute; a visitor counts once per minute
    s := Minutes.record(s, "a", true, t0);
    s := Minutes.record(s, "a", false, t0 + 10_000_000_000);
    s := Minutes.record(s, "a", false, t0 + 20_000_000_000);
    s := Minutes.record(s, "a", true, t0 + minNs);
    r := Minutes.rows(s, "a", t0 + minNs);
    assert r[29].views == 1 and r[29].visitors == 1;
    assert r[28].views == 3 and r[28].visitors == 1;
    assert r[27].views == 0;
  });

  test("window: 29 minutes ago is returned, 30 minutes ago is not and is dropped", func() {
    // 3. window: 29 minutes ago is returned, 30 minutes ago is not and is dropped
    s := Minutes.record(Minutes.empty(), "a", true, t0);
    s := Minutes.record(s, "a", true, t0 + 29 * minNs);
    assert Minutes.size(s, "a") == 2;
    r := Minutes.rows(s, "a", t0 + 29 * minNs);
    assert r[0].views == 1 and r[29].views == 1;
    r := Minutes.rows(s, "a", t0 + 30 * minNs);
    assert r[0].views == 0 and r[28].views == 1;
    s := Minutes.record(s, "a", true, t0 + 30 * minNs);
    assert Minutes.size(s, "a") == 2;
    r := Minutes.rows(s, "a", t0 + 30 * minNs);
    assert r.size() == 30 and r[0].minute == 1_000_001;
  });

  test("sites are separate, deleteSite", func() {
    // 4. sites are separate, deleteSite
    s := Minutes.record(Minutes.empty(), "a", true, t0);
    s := Minutes.record(s, "b", true, t0);
    s := Minutes.record(s, "b", false, t0);
    assert Minutes.rows(s, "a", t0)[29].views == 1;
    assert Minutes.rows(s, "b", t0)[29].views == 2;
    s := Minutes.deleteSite(s, "a");
    assert Minutes.rows(s, "a", t0)[29].views == 0;
    assert Minutes.rows(s, "b", t0)[29].views == 2;
  });

  test("near the epoch there are still 30 rows", func() {
    // 5. near the epoch there are still 30 rows
    assert Minutes.rows(Minutes.empty(), "a", 0).size() == 30;
  });
});
