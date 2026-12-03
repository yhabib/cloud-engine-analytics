import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Stats "../src/Stats";
import Types "../src/Types";

type CM = PureMap.Map<Text, Types.Count>;

func c(v : Nat, s : Nat, u : Nat) : Types.Count = { views = v; sessions = s; visitors = u };

func cm(xs : [(Text, Types.Count)]) : CM = PureMap.fromIter<Text, Types.Count>(xs.vals(), Text.compare);

let none : CM = PureMap.empty<Text, Types.Count>();
let noEvents = PureMap.empty<Text, Nat>();

func day(total : Types.Count, path : CM, events : [(Text, Nat)]) : Types.Day = {
  total = total;
  path = path;
  referrer = none;
  utmSource = none;
  device = cm([("desktop", total)]);
  browser = none;
  os = none;
  language = none;
  timeZone = none;
  events = PureMap.fromIter<Text, Nat>(events.vals(), Text.compare);
};

// empty input
let e = Stats.compute("s", 3, 9, []);
assert e.site == "s" and e.from == 3 and e.to == 9;
assert e.total == c(0, 0, 0);
assert e.days.size() == 0 and e.paths.size() == 0 and e.devices.size() == 0;
assert e.referrers.size() == 0 and e.utmSources.size() == 0 and e.browsers.size() == 0;
assert e.oses.size() == 0 and e.languages.size() == 0 and e.timeZones.size() == 0;
assert e.events.size() == 0;

// sums over three days, day rows, events
let d1 = day(c(5, 2, 2), cm([("/a", c(3, 1, 1)), ("/b", c(2, 1, 1))]), [("signup", 2), ("buy", 1)]);
let d2 = day(c(4, 1, 1), cm([("/b", c(4, 1, 1))]), [("signup", 1)]);
let d3 = day(c(1, 1, 1), cm([("/a", c(1, 1, 1)), ("/c", c(0, 0, 1))]), []);
let s = Stats.compute("s", 10, 12, [(10, d1), (11, d2), (12, d3)]);
assert s.total == c(10, 4, 4);
assert s.days.size() == 3;
assert s.days[0] == { day = 10; views = 5; sessions = 2; visitors = 2 };
assert s.days[1] == { day = 11; views = 4; sessions = 1; visitors = 1 };
assert s.days[2] == { day = 12; views = 1; sessions = 1; visitors = 1 };
assert s.paths.size() == 3;
assert s.paths[0] == { key = "/b"; views = 6; sessions = 2; visitors = 2 };
assert s.paths[1] == { key = "/a"; views = 4; sessions = 2; visitors = 2 };
assert s.paths[2] == { key = "/c"; views = 0; sessions = 0; visitors = 1 };
assert s.devices.size() == 1 and s.devices[0].views == 10;
assert s.events.size() == 2;
assert s.events[0] == { name = "signup"; count = 3 };
assert s.events[1] == { name = "buy"; count = 1 };

// two days
let t = Stats.compute("s", 1, 2, [(1, d1), (2, d2)]);
assert t.total == c(9, 3, 3);
assert t.paths[0].key == "/b" and t.paths[0].views == 6;

// tie-break by key ascending, events too
let tie = day(c(0, 0, 0), cm([("z", c(2, 0, 0)), ("b", c(2, 0, 0)), ("m", c(2, 0, 0)), ("a", c(1, 0, 0))]), [("y", 2), ("x", 2), ("w", 5)]);
let ts = Stats.compute("s", 0, 0, [(0, tie)]);
assert ts.paths.size() == 4;
assert ts.paths[0].key == "b" and ts.paths[1].key == "m" and ts.paths[2].key == "z" and ts.paths[3].key == "a";
assert ts.events[0].name == "w" and ts.events[1].name == "x" and ts.events[2].name == "y";

// maxRows cut: 150 keys, k000..k149; views = 1 except the last ten with 2
assert Stats.maxRows == 100;
func key(i : Nat) : Text {
  let t = Nat.toText(i);
  if (i < 10) "k00" # t else if (i < 100) "k0" # t else "k" # t;
};
var big = none;
var evs : [(Text, Nat)] = [];
for (i in Nat.range(0, 150)) {
  big := PureMap.add(big, Text.compare, key(i), c(if (i >= 140) 2 else 1, 0, 0));
  evs := Array.concat(evs, [(key(i), if (i >= 140) 2 else 1)]);
};
let bd = day(c(0, 0, 0), big, evs);
let b = Stats.compute("s", 0, 1, [(0, bd), (1, day(c(0, 0, 0), none, []))]);
assert b.paths.size() == 100;
assert b.paths[0].key == "k140" and b.paths[9].key == "k149" and b.paths[9].views == 2;
assert b.paths[10].key == "k000" and b.paths[99].key == "k089";
assert b.events.size() == 100;
assert b.events[0].name == "k140" and b.events[10].name == "k000" and b.events[99].name == "k089";
