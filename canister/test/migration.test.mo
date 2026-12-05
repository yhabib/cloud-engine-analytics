import { suite; test } "mo:test";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Migration "../src/Migration";
import Types "../src/Types";

func kc(v : Nat, s : Nat, u : Nat) : Types.KeyCount = { views = v; sessions = s; visitors = u };
func m(xs : [(Text, Types.KeyCount)]) : PureMap.Map<Text, Types.KeyCount> = PureMap.fromIter<Text, Types.KeyCount>(xs.vals(), Text.compare);
func ev(xs : [(Text, Nat)]) : PureMap.Map<Text, Nat> = PureMap.fromIter<Text, Nat>(xs.vals(), Text.compare);

func dayV1(n : Nat) : Migration.DayV1 = {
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

func daysV1(ns : [Nat]) : PureMap.Map<Nat, Migration.DayV1> {
  var r = PureMap.empty<Nat, Migration.DayV1>();
  for (n in ns.vals()) r := PureMap.add(r, Nat.compare, n, dayV1(n));
  r;
};

func sitesV1() : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV1>> {
  var r = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV1>>();
  r := PureMap.add(r, Text.compare, "a", daysV1([100, 101, 103, 107]));
  r := PureMap.add(r, Text.compare, "b", daysV1([101, 102]));
  r;
};

func dayV2(n : Nat) : Migration.DayV2 = {
  total = { views = 10 + n; sessions = 4 + n; visitors = 3 + n; bounces = 1 + n % 3 };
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

func daysV2(ns : [Nat]) : PureMap.Map<Nat, Migration.DayV2> {
  var r = PureMap.empty<Nat, Migration.DayV2>();
  for (n in ns.vals()) r := PureMap.add(r, Nat.compare, n, dayV2(n));
  r;
};

func sitesV2() : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV2>> {
  var r = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV2>>();
  r := PureMap.add(r, Text.compare, "a", daysV2([100, 101, 103, 107]));
  r := PureMap.add(r, Text.compare, "b", daysV2([101, 102]));
  r;
};

func sameV1V2(o : Migration.DayV1, n : Migration.DayV2) : Bool =
  o.total.views == n.total.views and o.total.sessions == n.total.sessions and o.total.visitors == n.total.visitors
  and n.total.bounces == 0
  and o.path == n.path and o.referrer == n.referrer and o.utmSource == n.utmSource
  and o.device == n.device and o.browser == n.browser and o.os == n.os
  and o.language == n.language and o.timeZone == n.timeZone and o.events == n.events;

func sameDaysV1V2(o : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV1>>, n : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV2>>) : Bool {
  if (PureMap.size(o) != PureMap.size(n)) return false;
  for ((site, ods) in PureMap.entries(o)) {
    let ?nds = PureMap.get(n, Text.compare, site) else return false;
    if (PureMap.size(ods) != PureMap.size(nds)) return false;
    for ((d, od) in PureMap.entries(ods)) {
      let ?nd = PureMap.get(nds, Nat.compare, d) else return false;
      if (not sameV1V2(od, nd)) return false;
    };
  };
  true;
};

func sameEventsV2V3(o : PureMap.Map<Text, Nat>, n : PureMap.Map<Text, Types.KeyCount>) : Bool {
  if (PureMap.size(o) != PureMap.size(n)) return false;
  for ((k, v) in PureMap.entries(o)) {
    let ?c = PureMap.get(n, Text.compare, k) else return false;
    if (c != { views = v; sessions = 0; visitors = 0 }) return false;
  };
  true;
};

func sameV2V3(o : Migration.DayV2, n : Migration.DayV3) : Bool =
  o.total == n.total
  and o.path == n.path and o.referrer == n.referrer and o.utmSource == n.utmSource
  and o.device == n.device and o.browser == n.browser and o.os == n.os
  and o.language == n.language and o.timeZone == n.timeZone
  and sameEventsV2V3(o.events, n.events);

func sameDaysV2V3(o : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV2>>, n : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV3>>) : Bool {
  if (PureMap.size(o) != PureMap.size(n)) return false;
  for ((site, ods) in PureMap.entries(o)) {
    let ?nds = PureMap.get(n, Text.compare, site) else return false;
    if (PureMap.size(ods) != PureMap.size(nds)) return false;
    for ((d, od) in PureMap.entries(ods)) {
      let ?nd = PureMap.get(nds, Nat.compare, d) else return false;
      if (not sameV2V3(od, nd)) return false;
    };
  };
  true;
};

func dayV3(n : Nat) : Migration.DayV3 = { dayV2(n) with events = PureMap.map<Text, Nat, Types.KeyCount>(dayV2(n).events, func(_, v) = { views = v; sessions = 0; visitors = 1 }) };
func sitesV3() : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV3>> {
  var r = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV3>>();
  for ((site, ns) in [("a", [100, 101, 103, 107]), ("b", [101, 102])].vals()) {
    var ds = PureMap.empty<Nat, Migration.DayV3>();
    for (n in ns.vals()) ds := PureMap.add(ds, Nat.compare, n, dayV3(n));
    r := PureMap.add(r, Text.compare, site, ds);
  };
  r;
};
func sameV3V4(o : Migration.DayV3, n : Migration.DayV4) : Bool =
  o.total == n.total and o.path == n.path and o.referrer == n.referrer and o.utmSource == n.utmSource
  and o.device == n.device and o.browser == n.browser and o.os == n.os
  and o.language == n.language and o.timeZone == n.timeZone and o.events == n.events
  and PureMap.isEmpty(n.pages);
func sameDaysV3V4(o : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV3>>, n : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV4>>) : Bool {
  if (PureMap.size(o) != PureMap.size(n)) return false;
  for ((site, ods) in PureMap.entries(o)) {
    let ?nds = PureMap.get(n, Text.compare, site) else return false;
    if (PureMap.size(ods) != PureMap.size(nds)) return false;
    for ((d, od) in PureMap.entries(ods)) {
      let ?nd = PureMap.get(nds, Nat.compare, d) else return false;
      if (not sameV3V4(od, nd)) return false;
    };
  };
  true;
};

func sitesV4() : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV4>> {
  PureMap.map<Text, PureMap.Map<Nat, Migration.DayV3>, PureMap.Map<Nat, Migration.DayV4>>(
    sitesV3(),
    func(_, days) = PureMap.map<Nat, Migration.DayV3, Migration.DayV4>(days, func(n, d) = {
      d with pages = PureMap.fromIter<Text, Types.PageCount>([("/a", { exits = n; bounces = 2 })].vals(), Text.compare);
    }),
  );
};

func sameV4V5(o : Migration.DayV4, n : Types.Day) : Bool =
  o.total == n.total and o.path == n.path and o.referrer == n.referrer and o.utmSource == n.utmSource
  and o.device == n.device and o.browser == n.browser and o.os == n.os
  and o.language == n.language and o.timeZone == n.timeZone and o.events == n.events and o.pages == n.pages
  and PureMap.isEmpty(n.utmMedium) and PureMap.isEmpty(n.utmCampaign) and PureMap.isEmpty(n.ref);

func sameDaysV4V5(o : PureMap.Map<Text, PureMap.Map<Nat, Migration.DayV4>>, n : PureMap.Map<Text, PureMap.Map<Nat, Types.Day>>) : Bool {
  if (PureMap.size(o) != PureMap.size(n)) return false;
  for ((site, ods) in PureMap.entries(o)) {
    let ?nds = PureMap.get(n, Text.compare, site) else return false;
    if (PureMap.size(ods) != PureMap.size(nds)) return false;
    for ((d, od) in PureMap.entries(ods)) {
      let ?nd = PureMap.get(nds, Nat.compare, d) else return false;
      if (not sameV4V5(od, nd)) return false;
    };
  };
  true;
};

let last : PureMap.Map<Text, Int> = PureMap.fromIter<Text, Int>([("a\nv1", 123), ("b\nv2", 456)].vals(), Text.compare);
let seen : PureSet.Set<Text> = PureSet.fromIter<Text>(["a\nv1\npath\n/a", "b\nv2\ntotal\n"].vals(), Text.compare);
let bouncing : PureSet.Set<Text> = PureSet.fromIter<Text>(["a\nv1"].vals(), Text.compare);

suite("Migration", func() {
  test("V1 -> V2 empty values", func() {
    let es2 = Migration.storeV2(Migration.emptyStore());
    assert PureMap.isEmpty(es2.sites) and es2.day == 0 and PureMap.isEmpty(es2.last);
    assert PureSet.isEmpty(es2.seen) and PureSet.isEmpty(es2.bouncing);
    let er2 = Migration.rollupsV2(Migration.emptyRollups());
    assert PureMap.isEmpty(er2.months) and er2.upTo == 0;
  });

  test("V1 -> V2 store", func() {
    let old1 : Migration.StoreV1 = { sites = sitesV1(); day = 107; last; seen };
    let ns2 = Migration.storeV2(old1);
    assert sameDaysV1V2(old1.sites, ns2.sites);
    assert ns2.day == 107;
    assert ns2.last == old1.last and PureMap.size(ns2.last) == 2;
    assert ns2.seen == old1.seen and PureSet.size(ns2.seen) == 2;
    assert PureSet.isEmpty(ns2.bouncing);
  });

  test("V1 -> V2 rollups", func() {
    let oldR1 : Migration.RollupV1 = { months = sitesV1(); upTo = 105 };
    let nr2 = Migration.rollupsV2(oldR1);
    assert sameDaysV1V2(oldR1.months, nr2.months);
    assert nr2.upTo == 105;
  });

  test("V2 -> V3 empty values", func() {
    let es3 = Migration.storeV3(Migration.emptyStoreV2());
    assert PureMap.isEmpty(es3.sites) and es3.day == 0 and PureMap.isEmpty(es3.last);
    assert PureSet.isEmpty(es3.seen) and PureSet.isEmpty(es3.bouncing);
    let er3 = Migration.rollupsV3(Migration.emptyRollupsV2());
    assert PureMap.isEmpty(er3.months) and er3.upTo == 0;
  });

  test("V2 -> V3 store", func() {
    let old2 : Migration.StoreV2 = { sites = sitesV2(); day = 107; last; seen; bouncing };
    let ns3 = Migration.storeV3(old2);
    assert sameDaysV2V3(old2.sites, ns3.sites);
    assert ns3.day == 107;
    assert ns3.last == old2.last and PureMap.size(ns3.last) == 2;
    assert ns3.seen == old2.seen and PureSet.size(ns3.seen) == 2;
    assert ns3.bouncing == old2.bouncing and PureSet.size(ns3.bouncing) == 1;
  });

  test("V2 -> V3 rollups", func() {
    let oldR2 : Migration.RollupV2 = { months = sitesV2(); upTo = 105 };
    let nr3 = Migration.rollupsV3(oldR2);
    assert sameDaysV2V3(oldR2.months, nr3.months);
    assert nr3.upTo == 105;
  });

  test("full chain V1 -> V2 -> V3 preserves store and rollups", func() {
    let old1 : Migration.StoreV1 = { sites = sitesV1(); day = 107; last; seen };
    let ns2 = Migration.storeV2(old1);
    let chainStore = Migration.storeV3(Migration.storeV2(old1));
    assert sameDaysV2V3(ns2.sites, chainStore.sites);
    assert chainStore.day == 107;
    assert chainStore.last == old1.last;
    assert chainStore.seen == old1.seen;
    assert PureSet.isEmpty(chainStore.bouncing);
    let oldR1 : Migration.RollupV1 = { months = sitesV1(); upTo = 105 };
    let nr2 = Migration.rollupsV2(oldR1);
    let chainRollup = Migration.rollupsV3(Migration.rollupsV2(oldR1));
    assert sameDaysV2V3(nr2.months, chainRollup.months);
    assert chainRollup.upTo == 105;
  });

  test("large V2 -> V3 input of 60 days with 1000 events each does not trap", func() {
    var bigEvents = PureMap.empty<Text, Nat>();
    for (i in Nat.range(0, 1000)) {
      bigEvents := PureMap.add(bigEvents, Text.compare, "e" # Nat.toText(i), i + 1);
    };
    let bigDay : Migration.DayV2 = { dayV2(0) with events = bigEvents };
    var bigDays = PureMap.empty<Nat, Migration.DayV2>();
    for (d in Nat.range(0, 60)) {
      bigDays := PureMap.add(bigDays, Nat.compare, 1000 + d, bigDay);
    };
    let bigStore : Migration.StoreV2 = {
      Migration.emptyStoreV2() with
      sites = PureMap.add(PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV2>>(), Text.compare, "big", bigDays);
      day = 1059;
    };
    let bigOut = Migration.storeV3(bigStore);
    let ?bigSite = PureMap.get(bigOut.sites, Text.compare, "big") else { assert false; loop {} };
    assert PureMap.size(bigSite) == 60;
    let ?firstOut = PureMap.get(bigSite, Nat.compare, 1000) else { assert false; loop {} };
    assert PureMap.size(firstOut.events) == 1000;
    assert PureMap.get(firstOut.events, Text.compare, "e999") == ?{ views = 1000; sessions = 0; visitors = 0 };
  });

  test("V3 -> V4 empty values", func() {
    let es4 = Migration.storeV4(Migration.emptyStoreV3());
    assert PureMap.isEmpty(es4.sites) and es4.day == 0 and PureMap.isEmpty(es4.last) and PureMap.isEmpty(es4.lastPath);
    assert PureSet.isEmpty(es4.seen) and PureSet.isEmpty(es4.bouncing);
    let er4 = Migration.rollupsV4(Migration.emptyRollupsV3());
    assert PureMap.isEmpty(er4.months) and er4.upTo == 0;
  });

  test("V3 -> V4 store keeps every count and day with empty pages and lastPath", func() {
    let old3 : Migration.StoreV3 = { sites = sitesV3(); day = 107; last; seen; bouncing };
    let ns4 = Migration.storeV4(old3);
    assert sameDaysV3V4(old3.sites, ns4.sites);
    assert ns4.day == 107 and ns4.last == last and ns4.seen == seen and ns4.bouncing == bouncing;
    assert PureMap.isEmpty(ns4.lastPath);
  });

  test("V3 -> V4 rollups keeps every count and month with empty pages", func() {
    let oldR3 : Migration.RollupV3 = { months = sitesV3(); upTo = 105 };
    let nr4 = Migration.rollupsV4(oldR3);
    assert sameDaysV3V4(oldR3.months, nr4.months);
    assert nr4.upTo == 105;
  });

  test("V4 -> V5 empty values", func() {
    let es5 = Migration.storeV5(Migration.emptyStoreV4());
    assert PureMap.isEmpty(es5.sites) and es5.day == 0 and PureMap.isEmpty(es5.last) and PureMap.isEmpty(es5.lastPath);
    assert PureSet.isEmpty(es5.seen) and PureSet.isEmpty(es5.bouncing);
    let er5 = Migration.rollupsV5(Migration.emptyRollupsV4());
    assert PureMap.isEmpty(er5.months) and er5.upTo == 0;
  });

  test("V4 -> V5 store and rollups keep every count and day with empty utm maps", func() {
    let lastPath = PureMap.fromIter<Text, Text>([("a\nv1", "/a"), ("b\nv2", "/b")].vals(), Text.compare);
    let old4 : Migration.StoreV4 = { sites = sitesV4(); day = 107; last; lastPath; seen; bouncing };
    let ns5 = Migration.storeV5(old4);
    assert sameDaysV4V5(old4.sites, ns5.sites);
    assert ns5.day == old4.day and ns5.last == old4.last and ns5.lastPath == old4.lastPath;
    assert ns5.seen == old4.seen and ns5.bouncing == old4.bouncing;

    let oldR4 : Migration.RollupV4 = { months = sitesV4(); upTo = 105 };
    let nr5 = Migration.rollupsV5(oldR4);
    assert sameDaysV4V5(oldR4.months, nr5.months);
    assert nr5.upTo == oldR4.upTo;
  });
});
