// @testmode wasi
import { suite; test } "mo:test";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Nat64 "mo:core/Nat64";
import Blob "mo:core/Blob";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Errors "../src/Errors";
import FilteredStats "../src/FilteredStats";
import HitProps "../src/HitProps";
import HitRevenue "../src/HitRevenue";
import Hits "../src/Hits";
import Types "../src/Types";

let site = "a";
let dayNs : Int = 86_400_000_000_000;
let minNs : Int = 60_000_000_000;
let big : Nat = 1_000_000;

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
func ev(name : Text) : Hits.Input = { pv("/") with eventName = name };

type St = { h : Hits.State; p : HitProps.State };

func rec(st : St, day : Nat, minute : Nat, v : Text, country : Text, input : Hits.Input, newSession : Bool, props : [(Text, Text)]) : St {
  let (h, p) = Hits.recordWithCountry(st.h, st.p, site, v, day * dayNs + minute * minNs, day, day * 86_400, input, country, newSession, Hits.maxRowsPerDay, props);
  { h; p };
};

func f(dimension : Text, keys : [Text]) : Types.Filter = { dimension; keys; op = null };
func c(v : Nat, s : Nat, u : Nat, b : Nat) : Types.Count = { views = v; sessions = s; visitors = u; bounces = b };
func now(day : Nat) : Int = day * dayNs + 23 * 3_600_000_000_000;

func run(st : St, from : Nat, to : Nat, fs : [Types.Filter]) : Types.FilteredStats {
  let #ok r = FilteredStats.computeWithProps(st.h, st.p, site, from, to, fs, [], to, big) else { assert false; loop {} };
  r;
};
func runRecut(st : St, from : Nat, to : Nat, fs : [Types.Filter]) : Types.FilteredStats {
  let #ok r = FilteredStats.recutOn(st.h, site, from, to, fs, [], [{ from = 0; minutes = 0 }], to, big) else { assert false; loop {} };
  r;
};
func keys(rows : [Types.Row]) : [(Text, Nat, Nat, Nat)] = Array.map<Types.Row, (Text, Nat, Nat, Nat)>(rows, func r = (r.key, r.views, r.sessions, r.visitors));

// Day 10. v1 (FR): /a, /b in one session, then a "buy" event. v2 (DE): /a. v3 (none): /a.
// Day 11 (a new block). v4 (FR): /c.
func base() : St {
  var st : St = { h = Hits.empty(); p = HitProps.empty() };
  st := rec(st, 10, 0, "v1", "FR", pv("/a"), true, []);
  st := rec(st, 10, 1, "v1", "FR", pv("/b"), false, []);
  st := rec(st, 10, 2, "v1", "FR", ev("buy"), false, [("plan", "pro")]);
  st := rec(st, 10, 3, "v2", "DE", pv("/a"), true, []);
  st := rec(st, 10, 4, "v3", "(none)", pv("/a"), true, []);
  st := rec(st, 11, 0, "v4", "FR", pv("/c"), true, []);
  st;
};

func block(st : St, day : Nat) : Hits.Block = Hits.blocksIn(st.h, site, day, day)[0].block;

func countryTexts(st : St, day : Nat) : [Text] {
  let b = block(st, day);
  let cols = Hits.columns(b);
  Array.tabulate<Text>(b.count, func i = Hits.countryText(b, Hits.countryOfWord(cols.w2[i])));
};

// A version-2 block with 23-byte rows, built by hand from packed words.
func oldState() : St {
  let (w0, w1, w2) = Hits.packRow({
    minute = 5; path = 1; referrer = 0; utmSource = 0; utmMedium = 0; utmCampaign = 0; ref = 0; device = 0;
    browser = 0; os = 0; language = 0; timeZone = 0; eventName = 0; eventValue = 0; visitor = 1; session = 1;
  });
  func le(w : Nat64, n : Nat) : [Nat8] = Array.tabulate<Nat8>(n, func i = Nat64.toNat8((w >> Nat64.fromNat(i * 8)) & 0xFF));
  let bytes = Array.flatten<Nat8>([le(w0, 8), le(w1, 8), le(w2, 7)]);
  assert bytes.size() == 23;
  let b : Hits.Block = {
    start = 9 * 86_400;
    version = 2;
    count = 1;
    full = false;
    nextVisitor = 2;
    chunks = [];
    active = Array.toVarArray<Nat8>(bytes);
    tables = PureMap.add(PureMap.empty<Nat, PureMap.Map<Text, Nat>>(), Nat.compare, Hits.dimPath, PureMap.add(PureMap.empty<Text, Nat>(), Text.compare, "/old", 1));
  };
  let ds = PureMap.add(PureMap.empty<Nat, Hits.Block>(), Nat.compare, 9, b);
  { h = { Hits.empty() with sites = PureMap.add(PureMap.empty<Text, PureMap.Map<Nat, Hits.Block>>(), Text.compare, site, ds) }; p = HitProps.empty() };
};

suite("hit country", func() {
  test("rows keep their country, and the new block is version 4", func() {
    let st = base();
    assert block(st, 10).version == 4;
    assert countryTexts(st, 10) == ["FR", "FR", "FR", "DE", "(none)"];
    assert countryTexts(st, 11) == ["FR"];
    // "(none)" is id 0 and not in the table; other keys have ids from 1
    assert Hits.idOf(block(st, 10), Hits.dimCountry, "(none)") == null;
    assert Hits.idOf(block(st, 10), Hits.dimCountry, "FR") == ?1;
    assert Hits.idOf(block(st, 10), Hits.dimCountry, "DE") == ?2;
    // the other fields of the rows are unchanged
    let rows = Hits.rowsOf(st.h, site, 10);
    assert rows[1].path == "/b" and rows[1].minute == 1 and rows[1].visitor == 1;
    assert rows[3].path == "/a" and rows[3].visitor == 2;
  });

  test("record, recordOn and recordWithProps store (none)", func() {
    var h = Hits.record(Hits.empty(), site, "v", 0, pv("/"), true, Hits.maxRowsPerDay);
    h := Hits.recordOn(h, site, "w", minNs, 0, 0, pv("/"), true, Hits.maxRowsPerDay);
    let (h2, _) = Hits.recordWithProps(h, HitProps.empty(), site, "x", 2 * minNs, 0, 0, pv("/"), true, Hits.maxRowsPerDay, []);
    let b = Hits.blocksIn(h2, site, 0, 0)[0].block;
    let cols = Hits.columns(b);
    assert b.count == 3 and cols.w2.size() == 3;
    for (w in cols.w2.vals()) { assert Hits.countryOfWord(w) == 0 };
    assert Hits.tableSize(b, Hits.dimCountry) == 0;
  });

  test("filtered_stats returns the countries of the page views only", func() {
    let r = run(base(), 10, 10, []);
    // the event row of v1 does not count; v1 has 2 page views in one session
    // sorted by views descending, then key ascending: "(none)" < "DE"
    assert keys(r.countries) == [("FR", 2, 1, 1), ("(none)", 1, 1, 1), ("DE", 1, 1, 1)];
    // merged over the blocks by key text
    let two = run(base(), 10, 11, []);
    assert keys(two.countries) == [("FR", 3, 2, 2), ("(none)", 1, 1, 1), ("DE", 1, 1, 1)];
  });

  test("a visitor with no match gives a (none) row", func() {
    var st : St = { h = Hits.empty(); p = HitProps.empty() };
    st := rec(st, 10, 0, "v", "(none)", pv("/"), true, []);
    let r = run(st, 10, 10, []);
    assert keys(r.countries) == [("(none)", 1, 1, 1)];
    assert block(st, 10).version == 4 and Hits.tableSize(block(st, 10), Hits.dimCountry) == 0;
  });

  test("an old block reads as (none) and keeps its other dimensions; the next day is version 4", func() {
    var st = oldState();
    assert block(st, 9).version == 2;
    assert block(st, 9).active.size() == 23;
    assert Hits.rowsOf(st.h, site, 9)[0].path == "/old";
    assert Hits.rawRowsOf(st.h, site, 9)[0].minute == 5;
    assert countryTexts(st, 9) == ["(none)"];
    assert keys(run(st, 9, 9, []).countries) == [("(none)", 1, 1, 1)];
    assert run(st, 9, 9, [f("country", ["(none)"])]).total == c(1, 1, 1, 1);
    assert run(st, 9, 9, [f("country", ["FR"])]).total == c(0, 0, 0, 0);
    assert run(st, 9, 9, [f("path", ["/old"])]).total == c(1, 1, 1, 1);
    // a version-3 block (revenue) from the older release is also read as (none)
    st := rec(st, 10, 0, "v", "FR", pv("/new"), true, []);
    assert block(st, 10).version == 4;
    assert keys(run(st, 9, 10, []).countries) == [("(none)", 1, 1, 1), ("FR", 1, 1, 1)];
    assert run(st, 9, 10, [f("country", ["(none)"])]).total.views == 1;
    // recording into the old block keeps it a 23-byte block
    st := rec(st, 9, 6, "v", "FR", pv("/old2"), false, []);
    assert block(st, 9).version == 2 and block(st, 9).count == 2;
    assert countryTexts(st, 9) == ["(none)", "(none)"];
    assert Hits.rowsOf(st.h, site, 9)[1].path == "/old2";
  });

  test("an old block of an older revenue version is re-encoded and read as (none)", func() {
    let st = base();
    let old = Hits.withVersion(block(st, 10), 3);
    let ds = PureMap.add(PureMap.empty<Nat, Hits.Block>(), Nat.compare, 10, old);
    let h : Hits.State = { st.h with sites = PureMap.add(PureMap.empty<Text, PureMap.Map<Nat, Hits.Block>>(), Text.compare, site, ds) };
    let o : St = { h; p = st.p };
    assert Hits.rowsOf(o.h, site, 10) == Hits.rowsOf(st.h, site, 10);
    assert keys(run(o, 10, 10, []).countries) == [("(none)", 4, 3, 3)];
    assert run(o, 10, 10, [f("country", ["FR"])]).total == c(0, 0, 0, 0);
  });

  test("the country filter", func() {
    let st = base();
    let all = run(st, 10, 11, []);
    let fr = run(st, 10, 11, [f("country", ["FR"])]);
    assert fr.total == c(3, 2, 2, 1);
    assert fr.days.size() == 2 and fr.days[0].views == 2 and fr.days[1].views == 1;
    assert keys(fr.countries) == [("FR", 3, 2, 2)];
    assert fr.paths.size() == 3;
    let both = run(st, 10, 10, [f("country", ["FR", "DE"])]);
    assert both.total == c(3, 2, 2, 1);
    assert keys(both.countries) == [("FR", 2, 1, 1), ("DE", 1, 1, 1)];
    assert run(st, 10, 11, [f("country", ["XX"])]).total == c(0, 0, 0, 0);
    assert run(st, 10, 11, [f("country", ["(none)"])]).total == c(1, 1, 1, 1);
    assert all.total.views == 5;
    // combined with another dimension
    assert run(st, 10, 11, [f("country", ["FR"]), f("path", ["/a"])]).total.views == 1;
    switch (FilteredStats.computeWithProps(st.h, st.p, site, 10, 10, [f("country", ["FR"]), f("country", ["DE"])], [], 10, big)) {
      case (#err e) assert e == Errors.invalidFilter;
      case _ assert false;
    };
    assert FilteredStats.validate([f("country", ["FR"])]);
    assert not FilteredStats.validate([f("country", [])]);
    assert FilteredStats.validate([f("country", Array.tabulate<Text>(64, func i = Nat.toText(i)))]);
    assert not FilteredStats.validate([f("country", Array.tabulate<Text>(65, func i = Nat.toText(i)))]);
  });

  test("conversions and event_props accept the country filter", func() {
    let st = base();
    let goal : Types.Goal = { name = "buy"; kind = #event "buy"; currency = null };
    func conv(fs : [Types.Filter]) : Types.Conversions {
      let #ok r = FilteredStats.conversionsWithRevenue(st.h, st.p, HitRevenue.empty(), site, 10, 10, fs, [goal], 10, big) else { assert false; loop {} };
      r;
    };
    assert conv([]).goals[0].conversions == 1;
    assert conv([f("country", ["FR"])]).goals[0].conversions == 1;
    assert conv([f("country", ["DE"])]).goals[0].conversions == 0;
    assert conv([f("country", ["(none)"])]).goals[0].conversions == 0;
    func props(fs : [Types.Filter]) : [Types.PropRows] {
      let #ok r = FilteredStats.eventPropsOn(st.h, st.p, site, 10, 10, "buy", fs, [], 10, big) else { assert false; loop {} };
      r.props;
    };
    assert props([f("country", ["FR"])]).size() == 1;
    assert props([f("country", ["FR"])])[0].values[0].count == 1;
    assert props([f("country", ["DE"])]).size() == 0;
    switch (FilteredStats.conversions(st.h, site, 10, 10, [f("country", ["FR"]), f("country", ["DE"])], [goal], now(10), big)) {
      case (#err e) assert e == Errors.invalidFilter;
      case _ assert false;
    };
    switch (FilteredStats.eventProps(st.h, st.p, site, 10, 10, "buy", [f("country", ["FR"]), f("country", ["DE"])], [], now(10), big)) {
      case (#err e) assert e == Errors.invalidFilter;
      case _ assert false;
    };
  });

  test("recut returns the same countries as the path without recut for a UTC site", func() {
    let st = base();
    for (fs in [[], [f("country", ["FR"])], [f("country", ["(none)", "DE"])]].vals()) {
      assert keys(runRecut(st, 10, 11, fs).countries) == keys(run(st, 10, 11, fs).countries);
      assert runRecut(st, 10, 11, fs).total == run(st, 10, 11, fs).total;
    };
    assert keys(runRecut(st, 10, 11, []).countries).size() == 3;
    let o = oldState();
    assert keys(runRecut(o, 9, 9, []).countries) == [("(none)", 1, 1, 1)];
  });

  test("country keys beyond the table cap become (other)", func() {
    var st : St = { h = Hits.empty(); p = HitProps.empty() };
    var i = 0;
    while (i < 1002) {
      st := rec(st, 10, 0, "v" # Nat.toText(i), "C" # Nat.toText(i), pv("/"), true, []);
      i += 1;
    };
    let b = block(st, 10);
    assert Hits.tableSize(b, Hits.dimCountry) == 1001;
    assert Hits.countryText(b, 1001) == "(other)";
    assert countryTexts(st, 10)[1001] == "(other)";
    assert Hits.countryText(b, 0) == "(none)";
  });
});
