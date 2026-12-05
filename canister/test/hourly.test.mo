import { suite; test } "mo:test";
import Nat "mo:core/Nat";
import Hourly "../src/Hourly";
import Store "../src/Store";
import Types "../src/Types";

let hourNs : Int = 3_600_000_000_000;
let minNs : Int = 60_000_000_000;
let big = Store.maxVisitorsPerDay;

func hit() : Types.Hit = {
  name = Types.pageview; path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};

type Both = (Store.State, Hourly.State);
func rec(b : Both, site : Text, v : Text, ns : Int) : Both {
  let (s, c) = Store.recordCounted(b.0, site, v, ns, hit(), big);
  (s, Hourly.record(b.1, site, ns, c));
};
func start() : Both = (Store.empty(), Hourly.empty());
func at(h : Nat, m : Nat) : Int = h * hourNs + m * minNs;
func rows(b : Both, site : Text, from : Nat, to : Nat, now : Nat) : [Types.HourRow] = Hourly.rows(b.1, site, from, to, now);
func sum(r : [Types.HourRow]) : Types.Count {
  var c : Types.Count = { views = 0; sessions = 0; visitors = 0; bounces = 0 };
  for (x in r.vals()) c := { views = c.views + x.views; sessions = c.sessions + x.sessions; visitors = c.visitors + x.visitors; bounces = c.bounces + x.bounces };
  c;
};
func dayTotal(b : Both, site : Text, d : Nat) : Types.Count {
  let r = Store.days(b.0, site, d, d);
  assert r.size() == 1;
  r[0].1.total;
};

suite("Hourly", func() {
  var b = start();
  var r : [Types.HourRow] = [];

  test("UTC day change: the visitor seen on both days counts once in each day", func() {
    // 1. UTC day change: 23:xx and 00:xx; the visitor seen on both days counts once in each day
    b := start();
    b := rec(b, "a", "v", at(23, 50)); // day 0, hour 23
    b := rec(b, "a", "v", at(24, 10)); // day 1, hour 24: 20 minutes later, same session by time
    r := rows(b, "a", 0, 100, 24);
    assert r.size() == 2;
    assert r[0].hour == 23 and r[1].hour == 24;
    assert r[0].visitors == 1 and r[1].visitors == 1;
    assert r[0].views == 1 and r[1].views == 1;
    assert r[0].sessions == 1 and r[0].bounces == 1;
    // the day change starts a new session (state of the day is dropped), a bounce in each day
    assert r[1].sessions == 1 and r[1].bounces == 1;
  });

  test("one visitor in several hours of one day is counted once, in the first hour", func() {
    // 2. one visitor in several hours of one day: counted once, in the first hour
    b := start();
    b := rec(b, "a", "v", at(48, 5));
    b := rec(b, "a", "v", at(49, 5)); // new session (60 min), a bounce
    b := rec(b, "a", "v", at(49, 10)); // second view of that session: bounce removed from hour 49
    b := rec(b, "a", "v", at(50, 0));
    b := rec(b, "a", "w", at(50, 1));
    b := rec(b, "a", "w", at(55, 1)); // new session; bounce
    r := rows(b, "a", 0, 1000, 60);
    assert r.size() == 4;
    assert r[0].hour == 48 and r[0].visitors == 1 and r[0].sessions == 1 and r[0].bounces == 1;
    assert r[1].hour == 49 and r[1].visitors == 0 and r[1].sessions == 1 and r[1].bounces == 0 and r[1].views == 2;
    assert r[2].hour == 50 and r[2].visitors == 1 and r[2].views == 2;
    let t = sum(r);
    let d = dayTotal(b, "a", 2);
    assert t.views == d.views and t.sessions == d.sessions and t.visitors == d.visitors and t.bounces == d.bounces;
    assert t.visitors == 2;
  });

  test("bounce removal in a later hour", func() {
    // 3. bounce removal in a later hour: session starts at 10:50, second view at 11:10
    b := start();
    b := rec(b, "a", "v", at(10, 50));
    b := rec(b, "a", "v", at(11, 10));
    r := rows(b, "a", 0, 100, 11);
    assert r[0].hour == 10 and r[0].sessions == 1 and r[0].bounces == 0;
    assert r[1].hour == 11 and r[1].sessions == 0 and r[1].views == 1;
  });

  test("bounce whose start hour was already dropped changes nothing", func() {
    // 4. bounce whose start hour was already dropped: nothing happens, nothing below 0
    b := start();
    b := rec(b, "a", "v", at(10, 50));
    let counted = Store.recordCounted(b.0, "a", "v", at(11, 10), hit(), big).1;
    assert counted.bounceRemovedFrom == ?(at(10, 50));
    let h2 = Hourly.record(b.1, "a", at(10 + 192, 0), counted);
    assert Hourly.rows(h2, "a", 0, 1000, 10 + 192).size() == 1; // only the new hour
    assert Hourly.rows(h2, "a", 0, 1000, 10 + 192)[0].bounces == 0;
  });

  test("hours older than 192 hours are dropped from the state and not returned", func() {
    // 5. hours older than 192 hours are dropped from the state and not returned
    b := start();
    b := rec(b, "a", "v", at(1000, 0));
    b := rec(b, "other", "v", at(1000, 0));
    b := rec(b, "a", "v", at(1191, 0)); // 1000 + 192 > 1191: still kept
    assert rows(b, "a", 0, 5000, 1191).size() == 2;
    assert rows(b, "a", 0, 5000, 1192).size() == 1; // not returned although stored
    assert rows(b, "a", 0, 5000, 1192)[0].hour == 1191;
    b := rec(b, "a", "w", at(1192, 0)); // drops hour 1000 of "a" from the state
    assert rows(b, "a", 0, 5000, 1191).size() == 2; // hour 1000 is gone, even when asked with an old now
    assert rows(b, "a", 0, 5000, 1191)[0].hour == 1191;
    assert rows(b, "other", 0, 5000, 1191).size() == 1; // other sites are only pruned on their own record
  });

  test("deleteSite removes only that site", func() {
    // 6. deleteSite
    let del = Hourly.deleteSite(b.1, "a");
    assert Hourly.rows(del, "a", 0, 5000, 1192).size() == 0;
    assert Hourly.rows(del, "other", 0, 5000, 1191).size() == 1;
  });

  test("range filtering and order", func() {
    // 7. range filtering and order
    b := start();
    for (h in [30, 10, 20, 15, 25].vals()) b := rec(b, "a", Nat.toText(h), at(h, 0));
    r := rows(b, "a", 0, 100, 30);
    assert r.size() == 5 and r[0].hour == 10 and r[4].hour == 30;
    r := rows(b, "a", 15, 25, 30);
    assert r.size() == 3 and r[0].hour == 15 and r[1].hour == 20 and r[2].hour == 25;
    assert rows(b, "a", 26, 29, 30).size() == 0;
    assert rows(b, "a", 25, 15, 30).size() == 0;
    assert rows(b, "missing", 0, 100, 30).size() == 0;
  });

  test("over the cap: a view only, custom events count nothing", func() {
    // 8. over the cap: a view only; custom events count nothing
    var s = Store.empty();
    let (s1, c1) = Store.recordCounted(s, "a", "v1", at(5, 0), hit(), 1);
    let (_, c2) = Store.recordCounted(s1, "a", "v2", at(5, 1), hit(), 1);
    assert c1.views == 1 and c1.sessions == 1 and c1.visitors == 1 and c1.bounceAdded;
    assert c2.views == 1 and c2.sessions == 0 and c2.visitors == 0 and not c2.bounceAdded and c2.bounceRemovedFrom == null;
    let (_, c3) = Store.recordCounted(s, "a", "v1", at(5, 0), { hit() with name = "signup" }, big);
    assert c3.views == 0;
    assert Hourly.rows(Hourly.record(Hourly.empty(), "a", at(5, 0), c3), "a", 0, 100, 5).size() == 0;
  });
});
