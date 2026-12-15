import { suite; test } "mo:test";
import Array "mo:core/Array";
import Text "mo:core/Text";
import FilteredStats "../src/FilteredStats";
import HitProps "../src/HitProps";
import Hits "../src/Hits";
import Types "../src/Types";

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
func ev(name : Text, value : Text) : Hits.Input = { pv("/") with eventName = name; eventValue = value };

type St = { h : Hits.State; p : HitProps.State };

func rec(st : St, day : Nat, minute : Nat, v : Text, country : Text, input : Hits.Input, ns : Bool, props : [(Text, Text)]) : St {
  let (h, p) = Hits.recordWithCountry(st.h, st.p, "a", v, day * dayNs + minute * minNs, day, day * 86_400, input, country, ns, Hits.maxRowsPerDay, props);
  { h; p };
};

func fo(dimension : Text, keys : [Text], op : ?Types.FilterOp) : Types.Filter = { dimension; keys; op };
func isNot(d : Text, keys : [Text]) : Types.Filter = fo(d, keys, ?#isNot);
func has(d : Text, keys : [Text]) : Types.Filter = fo(d, keys, ?#contains);
func is_(d : Text, keys : [Text]) : Types.Filter = fo(d, keys, ?#is);
func c(v : Nat, s : Nat, u : Nat, b : Nat) : Types.Count = { views = v; sessions = s; visitors = u; bounces = b };

let goals : [Types.Goal] = [
  { name = "Docs read"; kind = #path "/docs/*"; currency = null },
  { name = "Purchase"; kind = #event "Buy-Now"; currency = null },
];

// Day 10. v1: /docs/a (FR), /b (FR), event Buy-Now with plan=Pro. v2: /b (DE), /docs/a (DE).
// v3: /c (no country). A row without a session: /b.
func data() : St {
  var st : St = { h = Hits.empty(); p = HitProps.empty() };
  st := rec(st, 10, 0, "v1", "FR", pv("/docs/a"), true, []);
  st := rec(st, 10, 1, "v1", "FR", pv("/b"), false, []);
  st := rec(st, 10, 2, "v1", "FR", ev("Buy-Now", ""), false, [("plan", "Pro")]);
  st := rec(st, 10, 10, "v2", "DE", pv("/b"), true, []);
  st := rec(st, 10, 11, "v2", "DE", pv("/docs/a"), false, []);
  st := rec(st, 10, 20, "v3", "(none)", pv("/c"), true, []);
  st := rec(st, 10, 30, "ghost", "(none)", pv("/b"), false, []);
  st;
};

func go(st : St, from : Nat, to : Nat, fs : [Types.Filter]) : Types.Count {
  switch (FilteredStats.computeWithProps(st.h, st.p, "a", from, to, fs, goals, to, big)) {
    case (#ok r) r.total;
    case (#err _) { assert false; loop {} };
  };
};
func t(fs : [Types.Filter]) : Types.Count = go(data(), 10, 10, fs);

suite("filter ops", func() {
  test("validation", func() {
    assert FilteredStats.validate([fo("entryPage", ["/"], null), has("path", ["a"]), isNot("country", ["DE"])]);
    assert not FilteredStats.validate([has("path", [""])]);
    assert FilteredStats.validate([isNot("path", [""])]);
    let ok100 = Text.join(Array.tabulate<Text>(100, func _ = "a").vals(), "");
    let k100 = ok100 # "a";
    assert Text.size(ok100) == 100 and Text.size(k100) > 100;
    assert FilteredStats.validate([has("path", [ok100])]);
    assert not FilteredStats.validate([has("path", [ok100 # "a"])]);
    // a long key is fine for other ops
    assert FilteredStats.validate([is_("path", [ok100 # "a"])]);
    // a dimension at most once, whatever the op
    assert not FilteredStats.validate([is_("path", ["/a"]), isNot("path", ["/b"])]);
    assert not FilteredStats.validate([has("entryPage", ["a"]), has("entryPage", ["b"])]);
    assert not FilteredStats.validate([isNot("nope", ["a"])]);
    assert not FilteredStats.validate([isNot("path", [])]);
  });

  test("invalid filters are rejected by compute", func() {
    let st = data();
    switch (FilteredStats.computeWithProps(st.h, st.p, "a", 10, 10, [has("path", [""])], goals, 10, big)) {
      case (#err e) assert e == "invalid filter";
      case _ assert false;
    };
  });

  test("path isNot and contains", func() {
    assert t([]) == c(6, 3, 3, 1);
    assert t([isNot("path", ["/b"])]) == c(3, 3, 3, 1);
    assert t([is_("path", ["/b"])]) == c(3, 2, 2, 0);
    assert t([has("path", ["DOCS"])]) == c(2, 2, 2, 0);
    assert t([has("path", ["/c", "nomatch"])]) == c(1, 1, 1, 1);
    assert t([has("path", ["nomatch"])]) == c(0, 0, 0, 0);
  });

  test("isNot with a key that the block does not hold excludes nothing", func() {
    assert t([isNot("path", ["/nowhere"])]) == c(6, 3, 3, 1);
    assert t([isNot("country", ["XX"])]) == c(6, 3, 3, 1);
    assert t([isNot("event", ["nothing"])]) == c(6, 3, 3, 1);
    assert t([isNot("goal", ["Unknown goal"])]) == c(6, 3, 3, 1);
    assert t([isNot("prop:color", ["red"])]) == c(6, 3, 3, 1);
    assert t([isNot("prop:plan", ["Gold"])]) == c(6, 3, 3, 1);
    assert t([isNot("entryPage", ["/nowhere"])]) == c(6, 3, 3, 1);
  });

  test("a block without the isNot key still counts in a range", func() {
    var st = data();
    st := rec(st, 11, 0, "v4", "FR", pv("/c"), true, []);
    assert go(st, 10, 11, [isNot("path", ["/b"])]) == c(4, 4, 4, 2);
  });

  test("referrer and country", func() {
    assert t([has("referrer", ["NONE"])]) == c(6, 3, 3, 1);
    assert t([isNot("referrer", ["(none)"])]) == c(0, 0, 0, 0);
    assert t([isNot("country", ["FR"])]) == c(4, 2, 2, 1);
    assert t([has("country", ["d"])]) == c(2, 1, 1, 0);
    assert t([has("country", ["NON"])]) == c(2, 1, 1, 1);
    assert t([isNot("country", ["(none)", "DE"])]) == c(2, 1, 1, 0);
  });

  test("entryPage", func() {
    assert t([is_("entryPage", ["/docs/a"])]) == c(2, 1, 1, 0);
    assert t([fo("entryPage", ["/docs/a"], null)]) == c(2, 1, 1, 0);
    assert t([isNot("entryPage", ["/docs/a"])]) == c(4, 2, 2, 1);
    assert t([has("entryPage", ["B"])]) == c(2, 1, 1, 0);
    assert t([has("entryPage", ["/"])]) == c(5, 3, 3, 1);
    assert t([is_("entryPage", ["/nowhere"])]) == c(0, 0, 0, 0);
    // combined with a row dimension
    assert t([is_("entryPage", ["/b"]), is_("path", ["/docs/a"])]) == c(1, 1, 1, 0);
  });

  test("event", func() {
    assert t([is_("event", ["Buy-Now"])]) == c(2, 1, 1, 0);
    assert t([isNot("event", ["Buy-Now"])]) == c(4, 2, 2, 1);
    assert t([has("event", ["BUY"])]) == c(2, 1, 1, 0);
    assert t([has("event", ["now"])]) == c(2, 1, 1, 0);
    // names only, not the name:value form
    assert t([has("event", ["buy-now:"])]) == c(0, 0, 0, 0);
    assert t([has("event", ["zzz"])]) == c(0, 0, 0, 0);
  });

  test("goal", func() {
    assert t([is_("goal", ["Purchase"])]) == c(2, 1, 1, 0);
    assert t([isNot("goal", ["Purchase"])]) == c(4, 2, 2, 1);
    assert t([isNot("goal", ["Docs read"])]) == c(2, 1, 1, 1);
    assert t([has("goal", ["DOCS"])]) == c(4, 2, 2, 0);
    assert t([has("goal", ["nope"])]) == c(0, 0, 0, 0);
  });

  test("prop", func() {
    assert t([is_("prop:plan", ["Pro"])]) == c(2, 1, 1, 0);
    assert t([isNot("prop:plan", ["Pro"])]) == c(4, 2, 2, 1);
    assert t([has("prop:plan", ["PR"])]) == c(2, 1, 1, 0);
    assert t([has("prop:plan", ["zz"])]) == c(0, 0, 0, 0);
    assert t([has("prop:color", ["a"])]) == c(0, 0, 0, 0);
  });

  test("a negated and a positive filter together", func() {
    assert t([isNot("path", ["/c"]), isNot("country", ["DE"])]) == c(3, 1, 1, 0);
    assert t([is_("event", ["Buy-Now"]), isNot("path", ["/b"])]) == c(1, 1, 1, 0);
  });
});
