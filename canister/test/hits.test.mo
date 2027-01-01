// @testmode wasi
import { suite; test } "mo:test";
import Int "mo:core/Int";
import Nat "mo:core/Nat";
import PureMap "mo:core/pure/Map";
import Text "mo:core/Text";
import Hits "../src/Hits";

let dayNs : Int = 86_400_000_000_000;
let minNs : Int = 60_000_000_000;
let secNs : Int = 1_000_000_000;

func pv(path : Text) : Hits.Input = {
  path;
  referrer = "(none)";
  utmSource = "(none)";
  utmMedium = "(none)";
  utmCampaign = "(none)";
  ref = "(none)";
  device = "desktop";
  browser = "firefox";
  os = "linux";
  language = "en";
  timeZone = "UTC";
  eventName = "";
  eventValue = "";
};

func ev(name : Text, value : Text) : Hits.Input = {
  pv("/") with
  eventName = name;
  eventValue = value;
};

suite("Hits", func() {
  test("constants match the specification", func() {
    assert Hits.maxRowsPerDay == 500_000;
    assert Hits.retentionDays == 90;
    assert Hits.maxEventIds == 1000;
  });

  suite("ids and lookup tables", func() {
    test("ids are assigned from 1 in first-use order and reused for the same key", func() {
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", 0, pv("/first"), true, Hits.maxRowsPerDay);
      s := Hits.record(s, "a", "v1", minNs, pv("/second"), false, Hits.maxRowsPerDay);
      s := Hits.record(s, "a", "v1", 2 * minNs, pv("/first"), false, Hits.maxRowsPerDay);

      let raw = Hits.rawRowsOf(s, "a", 0);
      assert raw.size() == 3;
      assert raw[0].path == 1;
      assert raw[1].path == 2;
      assert raw[2].path == 1;
      // page view has eventName 0 and eventValue 0
      assert raw[0].eventName == 0;
      assert raw[0].eventValue == 0;

      let rows = Hits.rowsOf(s, "a", 0);
      assert rows.size() == 3;
      assert rows[0].path == "/first";
      assert rows[1].path == "/second";
      assert rows[2].path == "/first";
      assert rows[0].eventName == "";
      assert rows[0].eventValue == "";
    });

    test("each block (site and day) has its own independent lookup tables", func() {
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", 10 * dayNs, pv("/alpha"), true, Hits.maxRowsPerDay);
      s := Hits.record(s, "a", "v1", 10 * dayNs + minNs, pv("/beta"), false, Hits.maxRowsPerDay);
      // different site, same day
      s := Hits.record(s, "b", "v1", 10 * dayNs, pv("/beta"), true, Hits.maxRowsPerDay);
      // same site, next day
      s := Hits.record(s, "a", "v1", 11 * dayNs, pv("/beta"), true, Hits.maxRowsPerDay);

      assert Hits.rawRowsOf(s, "a", 10)[1].path == 2;
      assert Hits.rawRowsOf(s, "b", 10)[0].path == 1;
      assert Hits.rawRowsOf(s, "a", 11)[0].path == 1;
      assert Hits.rowsOf(s, "b", 10)[0].path == "/beta";
      assert Hits.rowsOf(s, "a", 11)[0].path == "/beta";
    });

    test("empty eventName and eventValue get id 0 and are never in the table", func() {
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", 0, pv("/"), true, Hits.maxRowsPerDay);
      s := Hits.record(s, "a", "v1", minNs, ev("signup", ""), false, Hits.maxRowsPerDay);
      s := Hits.record(s, "a", "v1", 2 * minNs, ev("buy", "pro"), false, Hits.maxRowsPerDay);

      let raw = Hits.rawRowsOf(s, "a", 0);
      assert raw[0].eventName == 0 and raw[0].eventValue == 0;
      assert raw[1].eventName == 1 and raw[1].eventValue == 0;
      assert raw[2].eventName == 2 and raw[2].eventValue == 1;

      let rows = Hits.rowsOf(s, "a", 0);
      assert rows[0].eventName == "" and rows[0].eventValue == "";
      assert rows[1].eventName == "signup" and rows[1].eventValue == "";
      assert rows[2].eventName == "buy" and rows[2].eventValue == "pro";
    });

    test("1001st new event name and event value become (other)", func() {
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", 0, pv("/"), true, Hits.maxRowsPerDay);
      for (i in Nat.range(0, Hits.maxEventIds)) {
        s := Hits.record(s, "a", "v1", minNs, ev("e" # Nat.toText(i), "v" # Nat.toText(i)), false, Hits.maxRowsPerDay);
      };
      // 1001st distinct event name and value
      s := Hits.record(s, "a", "v1", 2 * minNs, ev("overflow-name-1", "overflow-val-1"), false, Hits.maxRowsPerDay);
      // 1002nd distinct event name and value share the same (other) id
      s := Hits.record(s, "a", "v1", 3 * minNs, ev("overflow-name-2", "overflow-val-2"), false, Hits.maxRowsPerDay);
      // existing event name and value still resolve to their original ids
      s := Hits.record(s, "a", "v1", 4 * minNs, ev("e0", "v0"), false, Hits.maxRowsPerDay);

      let raw = Hits.rawRowsOf(s, "a", 0);
      assert raw[1].eventName == 1 and raw[1].eventValue == 1;
      assert raw[1000].eventName == 1000 and raw[1000].eventValue == 1000;
      assert raw[1001].eventName == 1001 and raw[1001].eventValue == 1001;
      assert raw[1002].eventName == 1001 and raw[1002].eventValue == 1001;
      assert raw[1003].eventName == 1 and raw[1003].eventValue == 1;

      let rows = Hits.rowsOf(s, "a", 0);
      assert rows[1001].eventName == "(other)" and rows[1001].eventValue == "(other)";
      assert rows[1002].eventName == "(other)" and rows[1002].eventValue == "(other)";
      assert rows[1003].eventName == "e0" and rows[1003].eventValue == "v0";
    });
  });

  suite("minute field", func() {
    test("records start of day (0) and 23:59 (1439)", func() {
      var s = Hits.empty();
      let d = 20_000;
      let startNs = d * dayNs;
      s := Hits.record(s, "a", "v1", startNs, pv("/"), true, Hits.maxRowsPerDay);
      s := Hits.record(s, "a", "v1", startNs + 23 * 60 * minNs + 59 * minNs + 59 * secNs, pv("/"), false, Hits.maxRowsPerDay);

      let rows = Hits.rowsOf(s, "a", d);
      assert rows.size() == 2;
      assert rows[0].minute == 0;
      assert rows[1].minute == 1439;
    });

    test("clamps minute at 0 below start and at 1560 above max", func() {
      let startSec : Nat = 20_000 * 86_400;
      assert Hits.minuteOf(startSec, 0) == 0;
      assert Hits.minuteOf(startSec, -100) == 0;
      assert Hits.minuteOf(startSec, startSec * secNs) == 0;
      assert Hits.minuteOf(startSec, startSec * secNs + 1439 * minNs) == 1439;
      assert Hits.minuteOf(startSec, startSec * secNs + 1560 * minNs) == 1560;
      assert Hits.minuteOf(startSec, startSec * secNs + 2000 * minNs) == 1560;
    });
  });

  suite("visitor and session numbers", func() {
    test("assigns visitor numbers 1, 2, 3 in order of first page view and grows sessions only on newSession", func() {
      var s = Hits.empty();
      // v1 first view -> visitor 1, session 1
      s := Hits.record(s, "a", "v1", 0, pv("/1"), true, Hits.maxRowsPerDay);
      // v1 second view same session -> visitor 1, session 1
      s := Hits.record(s, "a", "v1", 5 * minNs, pv("/2"), false, Hits.maxRowsPerDay);
      // v2 first view -> visitor 2, session 1
      s := Hits.record(s, "a", "v2", 6 * minNs, pv("/1"), true, Hits.maxRowsPerDay);
      // v1 new session -> visitor 1, session 2
      s := Hits.record(s, "a", "v1", 40 * minNs, pv("/3"), true, Hits.maxRowsPerDay);
      // v3 first view -> visitor 3, session 1
      s := Hits.record(s, "a", "v3", 41 * minNs, pv("/1"), true, Hits.maxRowsPerDay);

      let rows = Hits.rowsOf(s, "a", 0);
      assert rows.size() == 5;
      assert rows[0].visitor == 1 and rows[0].session == 1;
      assert rows[1].visitor == 1 and rows[1].session == 1;
      assert rows[2].visitor == 2 and rows[2].session == 1;
      assert rows[3].visitor == 1 and rows[3].session == 2;
      assert rows[4].visitor == 3 and rows[4].session == 1;
    });

    test("unknown visitor without newSession gets 0/0 and is not registered", func() {
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", 0, pv("/1"), false, Hits.maxRowsPerDay);
      // still unknown, so a later page view with newSession gets visitor 1, session 1
      s := Hits.record(s, "a", "v1", minNs, pv("/2"), true, Hits.maxRowsPerDay);

      let rows = Hits.rowsOf(s, "a", 0);
      assert rows[0].visitor == 0 and rows[0].session == 0;
      assert rows[1].visitor == 1 and rows[1].session == 1;
    });

    test("event of unknown visitor gets 0/0 and event of known visitor gets their numbers", func() {
      var s = Hits.empty();
      // event before any page view -> 0/0, does not register visitor
      s := Hits.record(s, "a", "v1", 0, ev("click", "hero"), false, Hits.maxRowsPerDay);
      // page view registers v1 as visitor 1, session 1
      s := Hits.record(s, "a", "v1", minNs, pv("/"), true, Hits.maxRowsPerDay);
      // event of known visitor -> 1/1
      s := Hits.record(s, "a", "v1", 2 * minNs, ev("click", "cta"), false, Hits.maxRowsPerDay);
      // new session -> 1/2
      s := Hits.record(s, "a", "v1", 40 * minNs, pv("/pricing"), true, Hits.maxRowsPerDay);
      // event in session 2 -> 1/2
      s := Hits.record(s, "a", "v1", 41 * minNs, ev("buy", "pro"), false, Hits.maxRowsPerDay);

      let rows = Hits.rowsOf(s, "a", 0);
      assert rows.size() == 5;
      assert rows[0].visitor == 0 and rows[0].session == 0;
      assert rows[1].visitor == 1 and rows[1].session == 1;
      assert rows[2].visitor == 1 and rows[2].session == 1;
      assert rows[3].visitor == 1 and rows[3].session == 2;
      assert rows[4].visitor == 1 and rows[4].session == 2;
    });
  });

  suite("block row cap", func() {
    test("with maxRows = 3, the 4th hit stores no row and marks the block full without affecting others", func() {
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", 10 * dayNs, pv("/1"), true, 3);
      s := Hits.record(s, "a", "v1", 10 * dayNs + minNs, pv("/2"), false, 3);
      s := Hits.record(s, "a", "v2", 10 * dayNs + 2 * minNs, pv("/3"), true, 3);
      assert Hits.days(s, "a") == [{ day = 10; rows = 3; full = false }];

      // 4th hit hits the cap
      s := Hits.record(s, "a", "v3", 10 * dayNs + 3 * minNs, pv("/4"), true, 3);
      assert Hits.days(s, "a") == [{ day = 10; rows = 3; full = true }];
      assert Hits.rowsOf(s, "a", 10).size() == 3;

      // other site on same day is unaffected
      s := Hits.record(s, "b", "v1", 10 * dayNs, pv("/x"), true, 3);
      assert Hits.days(s, "b") == [{ day = 10; rows = 1; full = false }];

      // same site on next day is unaffected
      s := Hits.record(s, "a", "v1", 11 * dayNs, pv("/y"), true, 3);
      assert Hits.days(s, "a") == [
        { day = 10; rows = 3; full = true },
        { day = 11; rows = 1; full = false },
      ];
    });
  });

  suite("retention and daily reset", func() {
    test("a block of day d is kept on day d + 89 and dropped on day d + 90 by resetDay", func() {
      let d = 100;
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", d * dayNs, pv("/"), true, Hits.maxRowsPerDay);
      s := Hits.record(s, "b", "v1", (d + 1) * dayNs, pv("/"), true, Hits.maxRowsPerDay);

      s := Hits.resetDay(s, d + 89);
      assert Hits.days(s, "a") == [{ day = d; rows = 1; full = false }];
      assert Hits.days(s, "b") == [{ day = d + 1; rows = 1; full = false }];

      s := Hits.resetDay(s, d + 90);
      assert Hits.days(s, "a") == [];
      assert not PureMap.containsKey(s.sites, Text.compare, "a"); // empty site dropped
      assert Hits.days(s, "b") == [{ day = d + 1; rows = 1; full = false }];

      // idempotent
      let s2 = Hits.resetDay(s, d + 90);
      assert Hits.days(s2, "b") == [{ day = d + 1; rows = 1; full = false }];
    });

    test("retention is enforced by record on a later day", func() {
      let d = 100;
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", d * dayNs, pv("/"), true, Hits.maxRowsPerDay);
      s := Hits.record(s, "a", "v1", (d + 89) * dayNs, pv("/"), true, Hits.maxRowsPerDay);
      assert Hits.days(s, "a").size() == 2;

      s := Hits.record(s, "a", "v1", (d + 90) * dayNs, pv("/"), true, Hits.maxRowsPerDay);
      assert Hits.days(s, "a") == [
        { day = d + 89; rows = 1; full = false },
        { day = d + 90; rows = 1; full = false },
      ];
    });

    test("after resetDay to the next day, visitors start again from 1 while old block keeps its rows", func() {
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", 5 * dayNs, pv("/a"), true, Hits.maxRowsPerDay);
      s := Hits.record(s, "a", "v2", 5 * dayNs + minNs, pv("/b"), true, Hits.maxRowsPerDay);
      assert Hits.rowsOf(s, "a", 5)[1].visitor == 2;

      s := Hits.resetDay(s, 6);
      assert PureMap.isEmpty(s.visitors);
      // v2 is first on day 6 -> gets visitor 1, session 1
      s := Hits.record(s, "a", "v2", 6 * dayNs, pv("/c"), true, Hits.maxRowsPerDay);
      // old block keeps its rows unchanged
      let day5 = Hits.rowsOf(s, "a", 5);
      assert day5.size() == 2;
      assert day5[0].visitor == 1 and day5[0].path == "/a";
      assert day5[1].visitor == 2 and day5[1].path == "/b";

      let day6 = Hits.rowsOf(s, "a", 6);
      assert day6.size() == 1;
      assert day6[0].visitor == 1 and day6[0].session == 1 and day6[0].path == "/c";
    });
  });

  suite("splitV1", func() {
    test("each site keeps its visitor numbers, and the next page view continues them", func() {
      var s = Hits.empty();
      for (site in ["shop", "shop2"].vals()) {
        for (v in ["v1", "v2"].vals()) s := Hits.record(s, site, v, 5 * dayNs, pv("/"), true, Hits.maxRowsPerDay);
      };
      // The state as v0.2.2 stored it: one map for all sites.
      var visitors = PureMap.empty<Text, (Nat, Nat)>();
      for (m in PureMap.values(s.visitors)) for ((k, n) in PureMap.entries(m)) visitors := PureMap.add(visitors, Text.compare, k, n);
      assert PureMap.size(visitors) == 4;
      let (old, split) = Hits.splitV1({ s with visitors }, PureMap.empty());
      assert PureMap.isEmpty(old.visitors);
      assert PureMap.size(split) == 2;
      assert PureMap.get(Hits.numbers({ old with visitors = split }, "shop"), Text.compare, "shop\nv2") == ?(2, 1);
      s := Hits.record({ old with visitors = split }, "shop2", "v2", 5 * dayNs + minNs, pv("/x"), false, Hits.maxRowsPerDay);
      s := Hits.record(s, "shop2", "v3", 5 * dayNs + minNs, pv("/x"), true, Hits.maxRowsPerDay);
      let rows = Hits.rowsOf(s, "shop2", 5);
      assert rows[2].visitor == 2 and rows[2].session == 1;
      assert rows[3].visitor == 3;
      assert Hits.rowsOf(s, "shop", 5).size() == 2;
    });
  });

  suite("deleteSite", func() {
    test("drops only the blocks and visitor entries of the deleted site", func() {
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", 10 * dayNs, pv("/a"), true, Hits.maxRowsPerDay);
      s := Hits.record(s, "ab", "v1", 10 * dayNs, pv("/ab"), true, Hits.maxRowsPerDay);
      s := Hits.record(s, "b", "v1", 10 * dayNs, pv("/b"), true, Hits.maxRowsPerDay);

      s := Hits.deleteSite(s, "a");
      assert Hits.days(s, "a") == [];
      assert Hits.days(s, "ab") == [{ day = 10; rows = 1; full = false }];
      assert Hits.days(s, "b") == [{ day = 10; rows = 1; full = false }];
      assert PureMap.get(Hits.numbers(s, "a"), Text.compare, "a\nv1") == null;
      assert PureMap.get(Hits.numbers(s, "ab"), Text.compare, "ab\nv1") != null;
      assert PureMap.get(Hits.numbers(s, "b"), Text.compare, "b\nv1") != null;

      // re-recording on deleted site starts fresh from visitor 1
      s := Hits.record(s, "a", "v1", 10 * dayNs + minNs, pv("/new"), true, Hits.maxRowsPerDay);
      let rows = Hits.rowsOf(s, "a", 10);
      assert rows.size() == 1;
      assert rows[0].visitor == 1 and rows[0].session == 1 and rows[0].path == "/new";
    });
  });

  suite("packing round-trip and chunk boundary", func() {
    test("round-trips the largest field values and saturates out-of-range fields", func() {
      let maxRow : Hits.RawRow = {
        minute = 1560;
        path = 1001;
        referrer = 1001;
        utmSource = 1001;
        utmMedium = 1001;
        utmCampaign = 1001;
        ref = 1001;
        device = 1001;
        browser = 1001;
        os = 1001;
        language = 1001;
        timeZone = 1001;
        eventName = 1001;
        eventValue = 1001;
        visitor = 100_000;
        session = Hits.maxSession;
      };
      let (w0, w1, w2) = Hits.packRow(maxRow);
      assert Hits.unpackRow(w0, w1, w2) == maxRow;

      // values above max clamp/saturate without bleeding into neighbor fields
      let over : Hits.RawRow = { maxRow with minute = 9999; session = 9999 };
      let (ow0, ow1, ow2) = Hits.packRow(over);
      let unpacked = Hits.unpackRow(ow0, ow1, ow2);
      assert unpacked.minute == 1560;
      assert unpacked.session == Hits.maxSession;
      assert unpacked.visitor == 100_000;
      assert unpacked.path == 1001;
    });

    test("crossing a chunk boundary preserves all rows", func() {
      var s = Hits.empty();
      let n = 2900;
      for (i in Nat.range(0, n)) {
        s := Hits.record(s, "a", "v" # Nat.toText(i % 10), (i % 1440) * minNs, pv("/p" # Nat.toText(i % 5)), i < 10, Hits.maxRowsPerDay);
      };
      assert Hits.days(s, "a") == [{ day = 0; rows = n; full = false }];
      let rows = Hits.rowsOf(s, "a", 0);
      assert rows.size() == n;
      assert rows[0].path == "/p0" and rows[0].visitor == 1;
      // a version-4 chunk holds 2730 rows
      assert rows[2729].path == "/p4" and rows[2729].minute == 2729 % 1440;
      assert rows[2730].path == "/p0" and rows[2730].minute == 2730 % 1440;
      assert rows[2899].path == "/p4" and rows[2899].minute == 2899 % 1440;
    });

    test("new blocks are version 4 with 24-byte rows in chunks of 2730 rows; old versions read as before", func() {
      var s = Hits.empty();
      for (i in Nat.range(0, 2800)) {
        s := Hits.record(s, "a", "v" # Nat.toText(i % 10), (i % 1440) * minNs, pv("/p" # Nat.toText(i % 5)), i < 10, Hits.maxRowsPerDay);
      };
      let b = Hits.blocksIn(s, "a", 0, 0)[0].block;
      assert b.version == 4 and Hits.hasProps(b) and Hits.hasRevenue(b);
      assert b.chunks.size() == 1 and b.chunks[0].size() == 2730 * 24;
      assert b.active.size() >= 70 * 24;
      let old = Hits.withVersion(b, 2);
      assert old.version == 2 and old.chunks.size() == 0 and old.active.size() == 2800 * 23;
      let s2 : Hits.State = { s with sites = PureMap.add(PureMap.empty<Text, PureMap.Map<Nat, Hits.Block>>(), Text.compare, "a", PureMap.add(PureMap.empty<Nat, Hits.Block>(), Nat.compare, 0, old)) };
      assert Hits.rowsOf(s2, "a", 0) == Hits.rowsOf(s, "a", 0);
      assert Hits.rawRowsOf(s2, "a", 0) == Hits.rawRowsOf(s, "a", 0);
    });

    test("buffer growth and freezing on a past day keep all rows readable", func() {
      var s = Hits.empty();
      // 1, 9 and 2900 rows: before first growth, after one doubling, across a chunk boundary.
      for (n in [1, 9, 2900].vals()) {
        let site = "g" # Nat.toText(n);
        for (i in Nat.range(0, n)) {
          s := Hits.record(s, site, "v", (i % 1440) * minNs, pv("/p" # Nat.toText(i % 7)), i == 0, Hits.maxRowsPerDay);
        };
      };
      let before = [Hits.rowsOf(s, "g1", 0), Hits.rowsOf(s, "g9", 0), Hits.rowsOf(s, "g2900", 0)];
      s := Hits.resetDay(s, 1);
      s := Hits.resetDay(s, 1);
      assert Hits.rowsOf(s, "g1", 0) == before[0];
      assert Hits.rowsOf(s, "g9", 0) == before[1];
      assert Hits.rowsOf(s, "g2900", 0) == before[2];
      assert Hits.days(s, "g9") == [{ day = 0; rows = 9; full = false }];
    });
  });

  suite("read helpers", func() {
    func build() : Hits.State {
      var s = Hits.empty();
      s := Hits.record(s, "a", "v1", 3 * dayNs, pv("/x"), true, Hits.maxRowsPerDay);
      s := Hits.record(s, "a", "v1", 3 * dayNs + minNs, ev("signup", "pro"), false, Hits.maxRowsPerDay);
      s := Hits.record(s, "a", "v2", 5 * dayNs, pv("/y"), true, 1);
      s := Hits.record(s, "a", "v2", 5 * dayNs + minNs, pv("/y"), false, 1);
      s;
    };

    test("maxScanRows is the value set by the filtered-stats bench", func() {
      assert Hits.maxScanRows == 100_000;
    });

    test("firstDay is the oldest block day, null without blocks", func() {
      assert Hits.firstDay(build(), "a") == ?3;
      assert Hits.firstDay(build(), "b") == null;
      assert Hits.firstDay(Hits.empty(), "a") == null;
    });

    test("blocksIn gives day, count and full for the days of the range", func() {
      let s = build();
      let all = Hits.blocksIn(s, "a", 0, 100);
      assert all.size() == 2;
      assert all[0].day == 3 and all[0].count == 2 and not all[0].full;
      assert all[1].day == 5 and all[1].count == 1 and all[1].full;
      assert Hits.blocksIn(s, "a", 4, 5).size() == 1;
      assert Hits.blocksIn(s, "a", 6, 9).size() == 0;
      assert Hits.blocksIn(s, "b", 0, 100).size() == 0;
    });

    test("idOf, textOf and textsOf follow the lookup table", func() {
      let b = Hits.blocksIn(build(), "a", 3, 3)[0].block;
      assert Hits.idOf(b, Hits.dimPath, "/x") == ?1;
      assert Hits.idOf(b, Hits.dimPath, "/nope") == null;
      assert Hits.idOf(b, Hits.dimEventName, "signup") == ?1;
      assert Hits.textOf(b, Hits.dimEventValue, 1) == "pro";
      assert Hits.textOf(b, Hits.dimPath, 0) == "" and Hits.textOf(b, Hits.dimPath, 99) == "";
      assert Hits.tableSize(b, Hits.dimPath) == 2;
      assert Hits.textsOf(b, Hits.dimPath) == ["", "/x", "/"];
    });

    test("columns and field readers agree with rawRowsOf, across frozen chunks", func() {
      var s = Hits.empty();
      var i = 0;
      while (i < 6000) {
        s := Hits.record(s, "a", "v" # Nat.toText(i % 7), 2 * dayNs + Int.fromNat(i) * 1_000_000_000, if (i % 5 == 0) ev("e" # Nat.toText(i % 3), "x") else pv("/p" # Nat.toText(i % 11)), i % 4 == 0, Hits.maxRowsPerDay);
        i += 1;
      };
      let b = Hits.blocksIn(s, "a", 2, 2)[0].block;
      let cols = Hits.columns(b);
      let raw = Hits.rawRowsOf(s, "a", 2);
      assert cols.w0.size() == raw.size();
      i := 0;
      while (i < raw.size()) {
        let r = raw[i];
        let (w0, w1, w2) = (cols.w0[i], cols.w1[i], cols.w2[i]);
        assert Hits.minuteOfWord(w0) == r.minute and Hits.visitorOfWord(w0) == r.visitor and Hits.sessionOfWord(w0) == r.session;
        assert Hits.eventNameOfWord(w2) == r.eventName and Hits.eventValueOfWord(w2) == r.eventValue;
        let ids = [r.path, r.referrer, r.utmSource, r.utmMedium, r.utmCampaign, r.ref, r.device, r.browser, r.os, r.language, r.timeZone];
        var d = 0;
        while (d < 11) { assert Hits.dimOfWords(d, w0, w1, w2) == ids[d]; d += 1 };
        i += 1;
      };
    });
  });
});
