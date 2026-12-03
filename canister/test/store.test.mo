import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Store "../src/Store";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;
let minNs : Int = 60_000_000_000;

func hit(path : Text) : Types.Hit = {
  name = Types.pageview; path; referrer = "(none)"; utmSource = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};
func event(name : Text) : Types.Hit = { hit("/") with name };

func day(s : Store.State, site : Text, d : Nat) : Types.Day {
  let r = Store.days(s, site, d, d);
  assert r.size() == 1;
  r[0].1;
};
func cnt(m : PureMap.Map<Text, Types.KeyCount>, k : Text) : Types.KeyCount {
  switch (PureMap.get(m, Text.compare, k)) { case (?c) c; case null { assert false; { views = 0; sessions = 0; visitors = 0 } } };
};
func eq(c : { views : Nat; sessions : Nat; visitors : Nat }, v : Nat, s : Nat, u : Nat) : Bool = c.views == v and c.sessions == s and c.visitors == u;

// first view
var s = Store.record(Store.empty(), "a", "v1", 0, hit("/x"));
assert eq(day(s, "a", 0).total, 1, 1, 1);
assert eq(cnt(day(s, "a", 0).path, "/x"), 1, 1, 1);
assert eq(cnt(day(s, "a", 0).timeZone, "UTC"), 1, 1, 1);
assert eq(cnt(day(s, "a", 0).referrer, "(none)"), 1, 1, 1);

// 10 minutes later: same session
s := Store.record(s, "a", "v1", 10 * minNs, hit("/x"));
assert eq(day(s, "a", 0).total, 2, 1, 1);
assert eq(cnt(day(s, "a", 0).path, "/x"), 2, 1, 1);
// 31 minutes after that: new session, same visitor
s := Store.record(s, "a", "v1", 41 * minNs, hit("/x"));
assert eq(day(s, "a", 0).total, 3, 2, 1);
assert eq(cnt(day(s, "a", 0).path, "/x"), 3, 2, 1);
// exactly the timeout counts as a new session
s := Store.record(s, "a", "v1", 71 * minNs, hit("/x"));
assert eq(day(s, "a", 0).total, 4, 3, 1);
// same visitor, new path: new visitor for that path only
s := Store.record(s, "a", "v1", 72 * minNs, hit("/y"));
assert eq(day(s, "a", 0).total, 5, 3, 1);
assert eq(cnt(day(s, "a", 0).path, "/y"), 1, 0, 1);
assert eq(cnt(day(s, "a", 0).device, "desktop"), 5, 3, 1);
// another visitor
s := Store.record(s, "a", "v2", 73 * minNs, hit("/x"));
assert eq(day(s, "a", 0).total, 6, 4, 2);
assert eq(cnt(day(s, "a", 0).path, "/x"), 5, 4, 2);

// two sites apart
s := Store.record(s, "b", "v1", 73 * minNs, hit("/x"));
assert eq(day(s, "b", 0).total, 1, 1, 1);
assert eq(day(s, "a", 0).total, 6, 4, 2);
assert Store.days(s, "zz", 0, 10).size() == 0;

// custom events
let before = day(s, "a", 0).total;
s := Store.record(s, "a", "v1", 80 * minNs, event("signup"));
s := Store.record(s, "a", "v1", 81 * minNs, event("signup"));
s := Store.record(s, "a", "v9", 82 * minNs, event("buy"));
assert day(s, "a", 0).total == before;
assert PureMap.get(day(s, "a", 0).events, Text.compare, "signup") == ?2;
assert PureMap.get(day(s, "a", 0).events, Text.compare, "buy") == ?1;
// events leave the session state alone: v9 is still new on first page view
s := Store.record(s, "a", "v9", 83 * minNs, hit("/x"));
assert eq(day(s, "a", 0).total, before.views + 1, before.sessions + 1, before.visitors + 1);

// "(other)" cap
var c = Store.empty();
for (i in Nat.range(0, Store.maxKeys + 1)) {
  c := Store.record(c, "a", "v", 0, hit("/p" # Nat.toText(i)));
};
let cd = day(c, "a", 0);
assert PureMap.size(cd.path) == Store.maxKeys + 1;
assert eq(cnt(cd.path, "(other)"), 1, 0, 1);
assert PureMap.get(cd.path, Text.compare, "/p" # Nat.toText(Store.maxKeys)) == null;
// an existing key still counts on its own
c := Store.record(c, "a", "v", 0, hit("/p0"));
assert PureMap.size(day(c, "a", 0).path) == Store.maxKeys + 1;
assert cnt(day(c, "a", 0).path, "/p0").views == 2;
// the visitor set uses the stored key: another visitor of an overflow path adds to (other)
c := Store.record(c, "a", "w", 0, hit("/zzz"));
assert eq(cnt(day(c, "a", 0).path, "(other)"), 2, 1, 2);
// events are capped as well
var e = Store.empty();
for (i in Nat.range(0, Store.maxKeys + 1)) { e := Store.record(e, "a", "v", 0, event("e" # Nat.toText(i))) };
assert PureMap.size(day(e, "a", 0).events) == Store.maxKeys + 1;
assert PureMap.get(day(e, "a", 0).events, Text.compare, "(other)") == ?1;

// new day clears the session state
var n = Store.record(Store.empty(), "a", "v", 5 * dayNs, hit("/"));
assert n.day == 5;
assert PureMap.size(n.last) == 1;
assert not PureSet.isEmpty(n.seen);
n := Store.record(n, "a", "v", 5 * dayNs + 5, hit("/"));
assert eq(day(n, "a", 5).total, 2, 1, 1);
n := Store.record(n, "a", "v", 6 * dayNs + 5, hit("/"));
assert n.day == 6;
assert PureMap.size(n.last) == 1;
assert eq(day(n, "a", 6).total, 1, 1, 1); // new session and new visitor on the new day
assert eq(day(n, "a", 5).total, 2, 1, 1);
// clock goes back: recorded into the earlier day, session state kept
n := Store.record(n, "a", "v", 5 * dayNs + 10, hit("/"));
assert n.day == 6;
assert day(n, "a", 5).total.views == 3;

// prune at the retention edge, directly
let today = 1000;
var p = Store.empty();
p := Store.record(p, "a", "v", (today - 396 : Nat) * dayNs, hit("/"));
p := Store.record(p, "a", "v", (today - 395 : Nat) * dayNs, hit("/"));
p := Store.record(p, "b", "v", (today - 400 : Nat) * dayNs, hit("/"));
// recording older days does not roll the session day backwards
let pr = Store.prune(p, today);
assert Store.days(pr, "a", 0, 2000).size() == 1;
assert Store.days(pr, "a", 0, 2000)[0].0 == today - 395;
assert PureMap.get(pr.sites, Text.compare, "b") == null;

// prune through record on a new day
var q = Store.record(Store.empty(), "a", "v", 100 * dayNs, hit("/"));
q := Store.record(q, "a", "v", 101 * dayNs, hit("/"));
q := Store.record(q, "a", "v", (100 + 395) * dayNs, hit("/"));
assert Store.days(q, "a", 0, 10_000).size() == 3;
assert Store.days(q, "a", 100, 100).size() == 1; // 100 + 396 > 495
q := Store.record(q, "a", "v", (100 + 396) * dayNs, hit("/"));
assert Store.days(q, "a", 100, 100).size() == 0;
assert Store.days(q, "a", 101, 101).size() == 1;
q := Store.record(q, "c", "v", (101 + 396) * dayNs, hit("/"));
assert Store.days(q, "a", 101, 101).size() == 0;
assert PureMap.get(q.sites, Text.compare, "a") != null;

// days() range
var r = Store.empty();
for (d in [3, 5, 7].vals()) { r := Store.record(r, "a", "v", d * dayNs, hit("/")) };
func nums(x : [(Nat, Types.Day)]) : [Nat] = Array.map<(Nat, Types.Day), Nat>(x, func(a) = a.0);
assert nums(Store.days(r, "a", 0, 100)) == [3, 5, 7];
assert nums(Store.days(r, "a", 3, 5)) == [3, 5];
assert nums(Store.days(r, "a", 4, 6)) == [5];
assert nums(Store.days(r, "a", 7, 7)) == [7];
assert nums(Store.days(r, "a", 8, 100)) == [];
assert nums(Store.days(r, "a", 7, 3)) == [];

// deleteSite
var dl = Store.record(Store.empty(), "a", "v", 0, hit("/"));
dl := Store.record(dl, "ab", "v", 0, hit("/"));
dl := Store.record(dl, "b", "v", 0, hit("/"));
dl := Store.deleteSite(dl, "a");
assert Store.days(dl, "a", 0, 10).size() == 0;
assert Store.days(dl, "ab", 0, 10).size() == 1;
assert Store.days(dl, "b", 0, 10).size() == 1;
assert PureMap.size(dl.last) == 2;
assert PureMap.get(dl.last, Text.compare, "a\nv") == null;
// a re-added visitor is new again
dl := Store.record(dl, "a", "v", 1, hit("/"));
assert eq(day(dl, "a", 0).total, 1, 1, 1);
assert Store.deleteSite(dl, "nope").day == dl.day;

// oldestDay
assert Store.oldestDay(0) == 0;
assert Store.oldestDay(394) == 0;
assert Store.oldestDay(395) == 0;
assert Store.oldestDay(396) == 1;
assert Store.oldestDay(1000) == 605;

// visitor cap per site and day
assert Store.maxVisitorsPerDay == 100_000;
var k = Store.recordCapped(Store.empty(), "a", "v1", 0, hit("/x"), 2);
k := Store.recordCapped(k, "a", "v2", 1 * minNs, hit("/x"), 2);
assert eq(day(k, "a", 0).total, 2, 2, 2);
let lastSize = PureMap.size(k.last);
let seenSize = PureSet.size(k.seen);
func hasSeenPrefix(st : Store.State, p : Text) : Bool {
  for (e in PureSet.values(st.seen)) { if (Text.startsWith(e, #text p)) return true };
  false;
};
for (i in Nat.range(0, 2)) {
  k := Store.recordCapped(k, "a", "v3", (2 + i) * minNs, hit("/z"), 2);
  assert eq(day(k, "a", 0).total, 3 + i, 2, 2);
  assert eq(cnt(day(k, "a", 0).path, "/z"), 1 + i, 0, 0);
  assert eq(cnt(day(k, "a", 0).path, "/x"), 2, 2, 2);
  assert eq(cnt(day(k, "a", 0).device, "desktop"), 3 + i, 2, 2);
  assert eq(cnt(day(k, "a", 0).timeZone, "UTC"), 3 + i, 2, 2);
  assert eq(cnt(day(k, "a", 0).referrer, "(none)"), 3 + i, 2, 2);
  assert PureMap.get(k.last, Text.compare, "a\nv3") == null;
  assert not hasSeenPrefix(k, "a\nv3\n");
  assert PureMap.size(k.last) == lastSize;
  assert PureSet.size(k.seen) == seenSize;
};
// v1 keeps getting sessions and path visitors after the cap
k := Store.recordCapped(k, "a", "v1", 40 * minNs, hit("/x"), 2);
assert eq(day(k, "a", 0).total, 5, 3, 2);
k := Store.recordCapped(k, "a", "v1", 41 * minNs, hit("/y"), 2);
assert eq(day(k, "a", 0).total, 6, 3, 2);
assert eq(cnt(day(k, "a", 0).path, "/y"), 1, 0, 1);
// the cap is per site
k := Store.recordCapped(k, "b", "v3", 42 * minNs, hit("/x"), 2);
assert eq(day(k, "b", 0).total, 1, 1, 1);
// custom events from a capped visitor
k := Store.recordCapped(k, "a", "v3", 43 * minNs, event("signup"), 2);
assert PureMap.get(day(k, "a", 0).events, Text.compare, "signup") == ?1;
// next day: v3 is new again
k := Store.recordCapped(k, "a", "v3", dayNs + minNs, hit("/z"), 2);
assert eq(day(k, "a", 1).total, 1, 1, 1);
assert PureMap.get(k.last, Text.compare, "a\nv3") != null;

// two sessions with one view each: two bounces
var bz = Store.record(Store.empty(), "a", "v", 0, hit("/"));
bz := Store.record(bz, "a", "w", 1, hit("/x"));
assert day(bz, "a", 0).total.bounces == 2;

// bouncing: emptied on a new day, and by deleteSite for that site only
var bn = Store.record(Store.empty(), "a", "v", 5 * dayNs, hit("/"));
bn := { bn with bouncing = PureSet.add(PureSet.add(PureSet.add(bn.bouncing, Text.compare, "a\nv"), Text.compare, "ab\nv"), Text.compare, "b\nv") };
assert PureSet.size(bn.bouncing) == 3;
let bsame = Store.record(bn, "z", "q", 5 * dayNs + 5, hit("/"));
assert PureSet.size(bsame.bouncing) == 4; // same day: kept
let bnext = Store.record(bn, "a", "v", 6 * dayNs, hit("/"));
assert PureSet.size(bnext.bouncing) == 1; // only the new day's own session
assert not PureSet.contains(bnext.bouncing, Text.compare, "ab\nv");
let bdel = Store.deleteSite(bn, "a");
assert not PureSet.contains(bdel.bouncing, Text.compare, "a\nv");
assert PureSet.contains(bdel.bouncing, Text.compare, "ab\nv");
assert PureSet.contains(bdel.bouncing, Text.compare, "b\nv");
assert PureSet.size(bdel.bouncing) == 2;

// deleteSite drops the bounce state: a later second view does not subtract
var bd = Store.record(Store.empty(), "a", "v", 0, hit("/"));
bd := Store.record(bd, "a", "w", 1, hit("/"));
assert day(bd, "a", 0).total.bounces == 2;
bd := Store.deleteSite(bd, "a");
assert PureSet.isEmpty(bd.bouncing);
bd := Store.record(bd, "a", "v", 2 * minNs, hit("/")); // new session (last is gone): a bounce
assert day(bd, "a", 0).total.bounces == 1;
bd := Store.record(bd, "a", "v", 3 * minNs, hit("/")); // second view
assert day(bd, "a", 0).total.bounces == 0;
bd := Store.record(bd, "a", "v", 4 * minNs, hit("/")); // third view: no change
assert day(bd, "a", 0).total.bounces == 0;
