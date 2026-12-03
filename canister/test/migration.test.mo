import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Migration "../src/Migration";
import Types "../src/Types";

func kc(v : Nat, s : Nat, u : Nat) : Types.KeyCount = { views = v; sessions = s; visitors = u };
func m(xs : [(Text, Types.KeyCount)]) : PureMap.Map<Text, Types.KeyCount> = PureMap.fromIter<Text, Types.KeyCount>(xs.vals(), Text.compare);
func ev(xs : [(Text, Nat)]) : PureMap.Map<Text, Nat> = PureMap.fromIter<Text, Nat>(xs.vals(), Text.compare);

func day(n : Nat) : Migration.DayV1 = {
  total = { views = 10 + n; sessions = 4 + n; visitors = 3 + n };
  path = m([("/a", kc(5 + n, 2, 2)), ("/b", kc(5, 2, 1))]);
  referrer = m([("(none)", kc(10 + n, 4 + n, 3 + n))]);
  utmSource = m([("(none)", kc(10 + n, 4 + n, 3 + n))]);
  device = m([("desktop", kc(6, 3, 2)), ("mobile", kc(4 + n, 1 + n, 1 + n))]);
  browser = m([("firefox", kc(10 + n, 4 + n, 3 + n))]);
  os = m([("linux", kc(10 + n, 4 + n, 3 + n))]);
  language = m([("en", kc(10 + n, 4 + n, 3 + n))]);
  timeZone = m([("UTC", kc(10 + n, 4 + n, 3 + n))]);
  events = ev([("signup", 2 + n), ("buy", 1)]);
};

func days(ns : [Nat]) : PureMap.Map<Nat, Migration.DayV1> {
  var r = PureMap.empty<Nat, Migration.DayV1>();
  for (n in ns.vals()) r := PureMap.add(r, Nat.compare, n, day(n));
  r;
};

func sites() : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV1>> {
  var r = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV1>>();
  r := PureMap.add(r, Text.compare, "a", days([100, 101, 103, 107]));
  r := PureMap.add(r, Text.compare, "b", days([101, 102]));
  r;
};

func same(o : Migration.DayV1, n : Types.Day) : Bool =
  o.total.views == n.total.views and o.total.sessions == n.total.sessions and o.total.visitors == n.total.visitors
  and n.total.bounces == 0
  and o.path == n.path and o.referrer == n.referrer and o.utmSource == n.utmSource
  and o.device == n.device and o.browser == n.browser and o.os == n.os
  and o.language == n.language and o.timeZone == n.timeZone and o.events == n.events;

// sameDays: every site and day of `o` is in `n` with the same values, and nothing else
func sameDays(o : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV1>>, n : PureMap.Map<Text, PureMap.Map<Nat, Types.Day>>) : Bool {
  if (PureMap.size(o) != PureMap.size(n)) return false;
  for ((site, ods) in PureMap.entries(o)) {
    let ?nds = PureMap.get(n, Text.compare, site) else return false;
    if (PureMap.size(ods) != PureMap.size(nds)) return false;
    for ((d, od) in PureMap.entries(ods)) {
      let ?nd = PureMap.get(nds, Nat.compare, d) else return false;
      if (not same(od, nd)) return false;
    };
  };
  true;
};

// empty values
let es = Migration.store(Migration.emptyStore());
assert PureMap.isEmpty(es.sites) and es.day == 0 and PureMap.isEmpty(es.last);
assert PureSet.isEmpty(es.seen) and PureSet.isEmpty(es.bouncing);
let er = Migration.rollups(Migration.emptyRollups());
assert PureMap.isEmpty(er.months) and er.upTo == 0;

// store
var last = PureMap.empty<Text, Int>();
last := PureMap.add(last, Text.compare, "a\nv1", 123);
last := PureMap.add(last, Text.compare, "b\nv2", 456);
var seen = PureSet.empty<Text>();
seen := PureSet.add(seen, Text.compare, "a\nv1\npath\n/a");
seen := PureSet.add(seen, Text.compare, "b\nv2\ntotal\n");
let old : Migration.StoreV1 = { sites = sites(); day = 107; last; seen };
let ns = Migration.store(old);
assert sameDays(old.sites, ns.sites);
assert ns.day == 107;
assert ns.last == old.last and PureMap.size(ns.last) == 2;
assert ns.seen == old.seen and PureSet.size(ns.seen) == 2;
assert PureSet.isEmpty(ns.bouncing);

// rollups
let oldR : Migration.RollupV1 = { months = sites(); upTo = 105 };
let nr = Migration.rollups(oldR);
assert sameDays(oldR.months, nr.months);
assert nr.upTo == 105;
