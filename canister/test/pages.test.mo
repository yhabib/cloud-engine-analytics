// @testmode wasi
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Store "../src/Store";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;
let minNs : Int = 60_000_000_000;

func hit(path : Text) : Types.Hit = {
  name = Types.pageview; path; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};
func event(name : Text) : Types.Hit = { hit("/") with name };

func record(s : Store.State, v : Text, t : Int, h : Types.Hit) : Store.State = Store.recordCounted(s, "a", v, t, h, Store.maxVisitorsPerDay).0;
func recordCapped(s : Store.State, v : Text, t : Int, h : Types.Hit, cap : Nat) : Store.State = Store.recordCounted(s, "a", v, t, h, cap).0;

func day(s : Store.State, d : Nat) : Types.Day {
  let r = Store.days(s, "a", d, d);
  assert r.size() == 1;
  r[0].1;
};
func pc(s : Store.State, d : Nat, k : Text) : (Nat, Nat) {
  switch (PureMap.get(day(s, d).pages, Text.compare, k)) { case (?c) (c.exits, c.bounces); case null (0, 0) };
};

// 1. one page view
var s = record(Store.empty(), "v", 0, hit("/a"));
assert pc(s, 0, "/a") == (1, 1);

// 2. /a then /b in one session
s := record(s, "v", minNs, hit("/b"));
assert pc(s, 0, "/a") == (0, 0);
assert pc(s, 0, "/b") == (1, 0);

// 3. /a, /b, /a
s := record(s, "v", 2 * minNs, hit("/a"));
assert pc(s, 0, "/a") == (1, 0);
assert pc(s, 0, "/b") == (0, 0);

// 4. two sessions of one visitor
var t = record(Store.empty(), "v", 0, hit("/a"));
t := record(t, "v", 31 * minNs, hit("/b"));
assert pc(t, 0, "/a") == (1, 1);
assert pc(t, 0, "/b") == (1, 1);

// 5. two visitors are independent
var u = record(Store.empty(), "v", 0, hit("/a"));
u := record(u, "w", minNs, hit("/a"));
u := record(u, "v", 2 * minNs, hit("/b"));
assert pc(u, 0, "/a") == (1, 1);
assert pc(u, 0, "/b") == (1, 0);

// 6. custom event and page view over the cap change nothing
var c = record(Store.empty(), "v", 0, hit("/a"));
let before = (day(c, 0).pages, Store.session(c, "a").lastPath);
c := record(c, "v", minNs, event("signup"));
assert day(c, 0).pages == before.0 and Store.session(c, "a").lastPath == before.1;
c := recordCapped(c, "new", 2 * minNs, hit("/z"), 1);
assert day(c, 0).pages == before.0 and Store.session(c, "a").lastPath == before.1;
assert pc(c, 0, "/a") == (1, 1);

// 7. sums equal the day totals for a mixed sequence
var m = Store.empty();
let seq : [(Text, Int, Text)] = [
  ("v1", 0, "/a"), ("v2", 1, "/a"), ("v1", 2, "/b"), ("v3", 3, "/c"), ("v1", 4, "/c"),
  ("v2", 40, "/b"), ("v2", 50, "/a"), ("v3", 100, "/a"), ("v1", 101, "/a"), ("v4", 102, "/b"),
];
for ((v, tm, p) in seq.vals()) { m := record(m, v, tm * minNs, hit(p)) };
var exits = 0;
var bounces = 0;
for ((_, pcnt) in PureMap.entries(day(m, 0).pages)) { exits += pcnt.exits; bounces += pcnt.bounces };
assert exits == day(m, 0).total.sessions;
assert bounces == day(m, 0).total.bounces;

// 8. day change: new session, nothing subtracted from the day before
var d = record(Store.empty(), "v", 0, hit("/a"));
d := record(d, "v", dayNs + minNs, hit("/b"));
assert Store.session(d, "a").lastPath.size() == 1;
assert pc(d, 0, "/a") == (1, 1);
assert pc(d, 1, "/b") == (1, 1);

// 9. full path map: a new path counts under "(other)"
var f = Store.empty();
var i = 0;
while (i < Store.maxKeys) { f := record(f, "v" # Nat.toText(i), 0, hit("/p" # Nat.toText(i))); i += 1 };
f := record(f, "x", minNs, hit("/new"));
assert pc(f, 0, "(other)") == (1, 1);
assert pc(f, 0, "/new") == (0, 0);
assert PureMap.get(Store.session(f, "a").lastPath, Text.compare, "a\nx") == ?"(other)";
