import Nat "mo:core/Nat";
import Rollup "../src/Rollup";
import Stats "../src/Stats";
import Store "../src/Store";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;
let today : Nat = 20789; // 2026-12-02
let site = "s";

func hit(name : Text, path : Text) : Types.Hit = {
  name; path; referrer = "r" # Nat.toText(path.size() % 3); utmSource = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};

func record(s : Store.State, site : Text, v : Text, t : Int, h : Types.Hit) : Store.State = Store.recordCounted(s, site, v, t, h, Store.maxVisitorsPerDay).0;

// About 100 days over 4 months (2026-09-01 is day 20697), with keys that change between days.
var store = Store.empty();
for (d in Nat.range(20697, 20790)) {
  if (d % 9 != 4) {
    for (j in Nat.range(0, 1 + d % 4)) {
      let k = (d * 7 + j * 13) % 40; // 40 paths over the range, a different subset each day
      let t = d * dayNs + j * 1000 + 1;
      store := record(store, site, "v" # Nat.toText(k) # "-" # Nat.toText(d), t, hit(Types.pageview, "/p" # Nat.toText(k)));
      if (j == 0) {
        store := record(store, site, "e", t + 1, hit("click" # Nat.toText(d % 5), "/"));
      };
    };
  };
};

var r = Rollup.empty();
while (r.upTo < today) { r := Rollup.close(r, store, today) };
assert r.upTo == today;

func check(from : Nat, to : Nat) {
  let ds = Store.days(store, site, from, to);
  let expected = Stats.compute(site, from, to, ds);
  let actual = Stats.computeParts(site, from, to, ds, Rollup.parts(r, site, from, to, ds));
  assert actual == expected;
  assert expected.paths.size() > 0;
};

let oldest = Store.oldestDay(today);
check(oldest, today); // full range
check(20697, 20726); // September
check(20727, 20757); // October
check(20700, 20740); // inside months
check(20715, 20780); // starts and ends inside months
check(20758, today); // ends today
check(20789, 20789); // only today
check(20750, 20760); // a few days
check(20727, 20788); // two full months and the closed days of the current one
