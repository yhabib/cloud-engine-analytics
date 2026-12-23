// @testmode wasi
import { suite; test } "mo:test";
import Nat "mo:core/Nat";
import Live "../src/Live";
import Sites "../src/Sites";

let dayNs : Int = 86_400_000_000_000;
let minNs : Int = 60_000_000_000;
let secNs : Int = 1_000_000_000;
let t0 : Int = 100 * dayNs + 10 * 60 * minNs;

func fill(n : Nat, t : Int) : Live.State {
  var x = Live.empty();
  for (i in Nat.range(0, n)) { x := Live.record(x, "a", "v" # Nat.toText(i), t) };
  x;
};

suite("Live", func() {
  test("empty state has zero count and sites are separate", func() {
    assert Live.count(Live.empty(), "a", t0) == 0;
    let s = Live.record(Live.empty(), "a", "v1", t0);
    assert Live.count(s, "a", t0) == 1;
    assert Live.count(s, "b", t0) == 0;
  });

  test("many views of one visitor count once and two visitors count two", func() {
    var s = Live.empty();
    for (i in Nat.range(0, 10)) { s := Live.record(s, "a", "v1", t0 + i * 20 * secNs) };
    assert Live.count(s, "a", t0 + 4 * minNs) == 1;
    s := Live.record(s, "a", "v2", t0 + 100 * secNs);
    assert Live.count(s, "a", t0 + 4 * minNs) == 2;
  });

  test("visitors expire after 5 minutes and a new view refreshes them", func() {
    var s = Live.record(Live.empty(), "a", "v1", t0);
    assert Live.count(s, "a", t0 + 4 * minNs + 59 * secNs) == 1;
    assert Live.count(s, "a", t0 + 5 * minNs) == 0;
    assert Live.count(s, "a", t0 + 6 * minNs) == 0;
    s := Live.record(s, "a", "v1", t0 + 4 * minNs);
    assert Live.count(s, "a", t0 + 8 * minNs) == 1;
  });

  test("day change clears previous day visitors", func() {
    let late : Int = 100 * dayNs + 23 * 60 * minNs + 59 * minNs;
    var s = Live.record(Live.empty(), "a", "v1", late);
    assert Live.count(s, "a", late) == 1;
    assert Live.count(s, "a", late + 2 * minNs) == 0;
    s := Live.record(s, "a", "v2", late + 2 * minNs);
    assert Live.count(s, "a", late + 2 * minNs) == 1;
    s := Live.record(Live.empty(), "a", "v1", late);
    s := Live.record(s, "b", "v9", late + 2 * minNs);
    assert Live.count(s, "a", late + 2 * minNs) == 0;
    assert s.day == 101;
    assert Live.count(Live.record(s, "a", "v3", late + 3 * minNs), "a", late + 3 * minNs) == 1;
  });

  test("cap limits active visitors per site while allowing refreshes and expired room", func() {
    var f = fill(Live.maxPerSite, t0);
    assert Live.count(f, "a", t0) == Live.maxPerSite;
    f := Live.record(f, "a", "new", t0 + minNs);
    assert Live.count(f, "a", t0 + minNs) == Live.maxPerSite;
    // an existing visitor can still refresh
    f := Live.record(f, "a", "v0", t0 + 2 * minNs);
    assert Live.count(f, "a", t0 + 2 * minNs) == Live.maxPerSite;
    // expired entries make room
    f := fill(Live.maxPerSite, t0);
    f := Live.record(f, "a", "new", t0 + 5 * minNs);
    assert Live.count(f, "a", t0 + 5 * minNs) == 1;
  });

  test("deleteSite removes all live visitors for that site", func() {
    var s = Live.record(Live.empty(), "a", "v1", t0);
    s := Live.deleteSite(s, "a");
    assert Live.count(s, "a", t0) == 0;
  });

  test("read enforces public and admin access rules", func() {
    let s = Live.record(Live.record(Live.empty(), "pub", "v1", t0), "priv", "v1", t0);
    let sites : [Sites.Site] = [
      { id = "pub"; origins = ["https://a.example"] },
      { id = "priv"; origins = ["https://b.example"] },
    ];
    let publicList = ["pub"];
    assert Live.read(s, sites, publicList, "pub", false, t0) == ?1;
    assert Live.read(s, sites, publicList, "pub", true, t0) == ?1;
    assert Live.read(s, sites, publicList, "priv", true, t0) == ?1;
    assert Live.read(s, sites, publicList, "priv", false, t0) == null;
    assert Live.read(s, sites, publicList, "nope", true, t0) == null;
    assert Live.read(s, sites, publicList, "nope", false, t0) == null;
  });

  test("lastSeen returns time of the last page view per site and visitor", func() {
    var s = Live.record(Live.empty(), "a", "v1", t0);
    assert Live.lastSeen(s, "a", "v1") == ?t0;
    assert Live.lastSeen(s, "a", "v2") == null;
    assert Live.lastSeen(s, "b", "v1") == null;
    s := Live.record(s, "a", "v1", t0 + 30 * secNs);
    assert Live.lastSeen(s, "a", "v1") == ?(t0 + 30 * secNs);
    s := Live.record(s, "a", "v2", t0 + dayNs);
    assert Live.lastSeen(s, "a", "v1") == null;
  });
});
