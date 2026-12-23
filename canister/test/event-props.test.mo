// @testmode wasi
import { suite; test } "mo:test";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Result "mo:core/Result";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Errors "../src/Errors";
import FilteredStats "../src/FilteredStats";
import HitProps "../src/HitProps";
import Hits "../src/Hits";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;
let minNs : Int = 60_000_000_000;
let big : Nat = 1_000_000;
let site = "a";

func pv(path : Text) : Hits.Input = {
  path; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)";
  device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC"; eventName = ""; eventValue = "";
};
func ev(name : Text) : Hits.Input = { pv("/") with eventName = name };

type St = { h : Hits.State; p : HitProps.State };

// One row at nanosecond `t` (the day is t / dayNs).
func put(st : St, v : Text, t : Int, input : Hits.Input, newSession : Bool, props : [(Text, Text)]) : St {
  let d = Nat.fromInt(t / dayNs);
  let (h0, p0) = Hits.resetDayWithProps(st.h, st.p, d);
  let (h, p) = Hits.recordWithProps(h0, p0, site, v, t, d, d * 86_400, input, newSession, Hits.maxRowsPerDay, props);
  { h; p };
};

func f(dimension : Text, keys : [Text]) : Types.Filter = { dimension; keys; op = null };
let goalBuy : Types.Goal = { name = "buy"; kind = #event "buy"; currency = null };

func epr(st : St, from : Nat, to : Nat, event : Text, fs : [Types.Filter]) : Result.Result<Types.EventProps, Text> =
  FilteredStats.eventProps(st.h, st.p, site, from, to, event, fs, [goalBuy], to * dayNs + 3_600_000_000_000, big);
func ep(st : St, event : Text, fs : [Types.Filter]) : [Types.PropRows] {
  switch (epr(st, 10, 10, event, fs)) { case (#ok r) r.props; case (#err _) { assert false; loop {} } };
};
// A state with one page view of visitor "v" on day 10: its event rows have a session.
func withPv() : St = put({ h = Hits.empty(); p = HitProps.empty() }, "v", 10 * dayNs, pv("/"), true, []);
func errOf<T>(r : Result.Result<T, Text>) : Text = switch r { case (#err e) e; case (#ok _) "ok" };
func vr(value : Text, count : Nat, visitors : Nat) : Types.PropValueRow = { value; count; visitors };

// Day 10. v1: /a, buy [plan=pro, size=big], buy [plan=pro]. v2 (mobile): /a, buy [plan=free], other [plan=zzz].
// v3: /b, buy [plan=pro]. ghost: buy [plan=pro] without a page view.
func base() : St {
  var s : St = { h = Hits.empty(); p = HitProps.empty() };
  let d = 10 * dayNs;
  s := put(s, "v1", d, pv("/a"), true, []);
  s := put(s, "v1", d + minNs, ev("buy"), false, [("plan", "pro"), ("size", "big")]);
  s := put(s, "v1", d + 2 * minNs, ev("buy"), false, [("plan", "pro")]);
  s := put(s, "v2", d + 3 * minNs, { pv("/a") with device = "mobile" }, true, []);
  s := put(s, "v2", d + 4 * minNs, ev("buy"), false, [("plan", "free")]);
  s := put(s, "v2", d + 5 * minNs, ev("other"), false, [("plan", "zzz")]);
  s := put(s, "v3", d + 6 * minNs, pv("/b"), true, []);
  s := put(s, "v3", d + 7 * minNs, ev("buy"), false, [("plan", "pro")]);
  s := put(s, "ghost", d + 8 * minNs, ev("buy"), false, [("plan", "pro")]);
  s;
};

func asV1(st : St, d : Nat) : St {
  let ?ds = PureMap.get(st.h.sites, Text.compare, site) else { assert false; loop {} };
  let ?b = PureMap.get(ds, Nat.compare, d) else { assert false; loop {} };
  let ds1 = PureMap.add(ds, Nat.compare, d, Hits.withVersion(b, 1));
  { st with h = { st.h with sites = PureMap.add(st.h.sites, Text.compare, site, ds1) } };
};

func total(st : St, fs : [Types.Filter]) : Nat {
  switch (FilteredStats.computeWithProps(st.h, st.p, site, 10, 10, fs, [goalBuy], 10, big)) {
    case (#ok r) r.total.views;
    case (#err _) { assert false; loop {} };
  };
};
func conv(st : St, fs : [Types.Filter]) : (Nat, Nat) {
  switch (FilteredStats.conversionsWithProps(st.h, st.p, site, 10, 10, fs, [goalBuy], 10, big)) {
    case (#ok r) (r.goals[0].conversions, r.goals[0].visitors);
    case (#err _) { assert false; loop {} };
  };
};

suite("event_props", func() {
  test("counts and visitors, names and values sorted", func() {
    assert ep(base(), "buy", []) == [
      { name = "plan"; values = [vr("pro", 4, 2), vr("free", 1, 1)] },
      { name = "size"; values = [vr("big", 1, 1)] },
    ];
  });

  test("interleaved visitors are counted once per day", func() {
    var s : St = { h = Hits.empty(); p = HitProps.empty() };
    let d = 10 * dayNs;
    s := put(s, "a", d, pv("/"), true, []);
    s := put(s, "b", d + minNs, pv("/"), true, []);
    s := put(s, "a", d + 2 * minNs, ev("e"), false, [("k", "x")]);
    s := put(s, "b", d + 3 * minNs, ev("e"), false, [("k", "x"), ("m", "1")]);
    s := put(s, "a", d + 4 * minNs, ev("e"), false, [("k", "x")]);
    s := put(s, "b", d + 5 * minNs, ev("e"), false, [("k", "x"), ("m", "1")]);
    // second session for visitor a on the same day still counts as the same visitor
    s := put(s, "a", d + 6 * minNs, pv("/"), true, []);
    s := put(s, "a", d + 7 * minNs, ev("e"), false, [("k", "x"), ("m", "1")]);
    assert ep(s, "e", []) == [
      { name = "k"; values = [vr("x", 5, 2)] },
      { name = "m"; values = [vr("1", 3, 2)] },
    ];
  });

  test("ties sort by value ascending", func() {
    var s = withPv();
    for (x in ["b", "c", "a"].vals()) { s := put(s, "v", 10 * dayNs, ev("e"), false, [("k", x)]) };
    assert ep(s, "e", []) == [{ name = "k"; values = [vr("a", 1, 1), vr("b", 1, 1), vr("c", 1, 1)] }];
  });

  test("an unknown event, a page view name and an empty site give no props", func() {
    assert ep(base(), "nothing", []) == [];
    assert ep(base(), "", []) == [];
    assert ep(base(), "Buy", []) == [];
    let r = FilteredStats.eventProps(Hits.empty(), HitProps.empty(), site, 10, 10, "buy", [], [], 10 * dayNs, big);
    assert r == #ok { firstDay = null; partial = false; props = [] };
  });

  test("another event has its own rows", func() {
    assert ep(base(), "other", []) == [{ name = "plan"; values = [vr("zzz", 1, 1)] }];
  });

  test("a filter on a page view dimension keeps the rows of the matching sessions", func() {
    assert ep(base(), "buy", [f("device", ["mobile"])]) == [{ name = "plan"; values = [vr("free", 1, 1)] }];
    assert ep(base(), "buy", [f("path", ["/a"])]) == [
      { name = "plan"; values = [vr("pro", 2, 1), vr("free", 1, 1)] },
      { name = "size"; values = [vr("big", 1, 1)] },
    ];
    assert ep(base(), "buy", [f("device", ["nothing"])]) == [];
  });

  test("prop filters work on the session", func() {
    assert ep(base(), "other", [f("prop:plan", ["free"])]) == [{ name = "plan"; values = [vr("zzz", 1, 1)] }];
    assert ep(base(), "buy", [f("prop:size", ["big"])]) == [
      { name = "plan"; values = [vr("pro", 2, 1)] },
      { name = "size"; values = [vr("big", 1, 1)] },
    ];
    // two prop dimensions: no session holds both
    assert ep(base(), "buy", [f("prop:plan", ["free"]), f("prop:size", ["big"])]) == [];
    assert ep(base(), "buy", [f("prop:plan", ["pro", "free"]), f("prop:size", ["big"])]) == [
      { name = "plan"; values = [vr("pro", 2, 1)] },
      { name = "size"; values = [vr("big", 1, 1)] },
    ];
    assert ep(base(), "buy", [f("prop:nope", ["x"])]) == [];
    assert ep(base(), "buy", [f("prop:plan", ["nope"])]) == [];
    // a prop filter plus the event filter and a path filter
    assert ep(base(), "buy", [f("prop:plan", ["pro"]), f("event", ["other"]), f("path", ["/a"])]) == [];
  });

  test("a row without a session counts only without a filter", func() {
    // the ghost row has no session: it counts without a filter and adds no visitor
    assert ep(base(), "buy", [])[0].values[0] == vr("pro", 4, 2);
    assert ep(base(), "buy", [f("path", ["/a", "/b"])])[0].values[0] == vr("pro", 3, 2);
  });

  test("caps each name at 100 values, by count then value", func() {
    var s = withPv();
    var i = 0;
    while (i < 150) {
      let value = "v" # (if (i < 10) "00" else if (i < 100) "0" else "") # Nat.toText(i);
      s := put(s, "v", 10 * dayNs + i * 1000, ev("e"), false, [("k", value)]);
      i += 1;
    };
    for (_ in [1, 2].vals()) { s := put(s, "v", 10 * dayNs + 200_000, ev("e"), false, [("k", "zzz")]) };
    let r = ep(s, "e", []);
    assert r.size() == 1;
    assert r[0].values.size() == 100;
    assert r[0].values[0] == vr("zzz", 2, 1);
    assert r[0].values[1] == vr("v000", 1, 1);
    assert r[0].values[99] == vr("v098", 1, 1);
  });

  test("(other) holds the values beyond 1000 of a name", func() {
    var s = withPv();
    var i = 0;
    while (i < 1003) {
      s := put(s, "v", 10 * dayNs + i, ev("e"), true, [("k", "x" # Nat.toText(i))]);
      i += 1;
    };
    let r = ep(s, "e", [])[0].values;
    assert r[0] == vr("(other)", 3, 1);
    assert r.size() == 100;
    assert ep(s, "e", [f("prop:k", ["(other)"])])[0].values[0] == vr("(other)", 3, 1);
  });

  test("days are summed, visitors per day", func() {
    var s = base();
    s := put(s, "v1", 11 * dayNs, pv("/a"), true, []);
    s := put(s, "v1", 11 * dayNs + minNs, ev("buy"), false, [("plan", "pro")]);
    s := put(s, "v1", 11 * dayNs + 2 * minNs, ev("buy"), false, [("plan", "pro")]);
    let r = switch (epr(s, 10, 11, "buy", [])) { case (#ok r) r; case (#err _) { assert false; loop {} } };
    assert r.firstDay == ?10 and not r.partial;
    assert r.props[0].values[0] == vr("pro", 6, 3);
  });

  test("a version-1 block has no props and matches no prop filter", func() {
    let s = asV1(base(), 10);
    assert ep(s, "buy", []) == [];
    assert ep(s, "buy", [f("prop:plan", ["pro"])]) == [];
    assert total(s, []) == 3;
    assert total(s, [f("prop:plan", ["pro"])]) == 0;
    // a version-2 day beside it still counts
    var m = put(asV1(base(), 10), "v1", 11 * dayNs, pv("/a"), true, []);
    m := put(m, "v1", 11 * dayNs + minNs, ev("buy"), false, [("plan", "pro")]);
    let r = switch (epr(m, 10, 11, "buy", [])) { case (#ok r) r; case (#err _) { assert false; loop {} } };
    assert r.props == [{ name = "plan"; values = [vr("pro", 1, 1)] }];
  });

  test("errors in the order of conversions", func() {
    let s = base();
    assert errOf(epr(s, 10, 10, "buy", [f("bogus", ["x"])])) == Errors.invalidFilter;
    assert errOf(epr(s, 10, 10, "buy", [f("prop:bad-name", ["x"])])) == Errors.invalidFilter;
    // the range is checked in main.mo; here the filter comes before the row limit
    let small = FilteredStats.eventProps(s.h, s.p, site, 10, 10, "buy", [f("bogus", ["x"])], [], 10 * dayNs, 2);
    assert errOf(small) == Errors.invalidFilter;
    let tooBig = FilteredStats.eventProps(s.h, s.p, site, 10, 10, "buy", [], [], 10 * dayNs, 2);
    assert errOf(tooBig) == Errors.rangeTooLarge;
  });

  test("partial and firstDay", func() {
    var s : St = { h = Hits.empty(); p = HitProps.empty() };
    for (_ in [1, 2].vals()) {
      let (h, p) = Hits.recordWithProps(s.h, s.p, site, "v", 10 * dayNs, 10, 10 * 86_400, ev("e"), false, 1, [("k", "1")]);
      s := { h; p };
    };
    switch (epr(s, 9, 10, "e", [])) {
      case (#ok r) { assert r.partial and r.firstDay == ?10 };
      case (#err _) assert false;
    };
  });
});

suite("prop: filters in filtered_stats and conversions", func() {
  test("a session matches when it holds an event row with the value", func() {
    assert total(base(), []) == 3;
    assert total(base(), [f("prop:plan", ["free"])]) == 1; // v2's /a
    assert total(base(), [f("prop:plan", ["pro"])]) == 2; // v1's /a and v3's /b
    assert total(base(), [f("prop:plan", ["pro", "free"])]) == 3;
    assert total(base(), [f("prop:plan", ["nope"])]) == 0;
    assert total(base(), [f("prop:size", ["big"])]) == 1;
    assert total(base(), [f("prop:plan", ["pro"]), f("prop:size", ["big"])]) == 1;
    assert total(base(), [f("prop:plan", ["free"]), f("prop:size", ["big"])]) == 0;
  });

  test("conversions", func() {
    assert conv(base(), []) == (5, 3);
    assert conv(base(), [f("prop:plan", ["free"])]) == (1, 1);
    assert conv(base(), [f("prop:size", ["big"])]) == (2, 1);
    assert conv(base(), [f("prop:plan", ["nope"])]) == (0, 0);
  });

  test("validation of the name", func() {
    let long32 = "abcdefghijklmnopqrstuvwxyzABCDEF";
    assert Text.size(long32) == 32;
    assert FilteredStats.validate([f("prop:a", ["x"])]);
    assert FilteredStats.validate([f("prop:a", ["x"]), f("prop:b", ["y"])]);
    assert FilteredStats.validate([f("prop:" # long32, ["x"]), f("prop:A_9", ["x"]), f("path", ["/"])]);
    assert not FilteredStats.validate([f("prop:" # long32 # "G", ["x"])]);
    assert not FilteredStats.validate([f("prop:", ["x"])]);
    assert not FilteredStats.validate([f("prop:bad-name", ["x"])]);
    assert not FilteredStats.validate([f("prop:a b", ["x"])]);
    assert not FilteredStats.validate([f("prop:é", ["x"])]);
    assert not FilteredStats.validate([f("Prop:a", ["x"])]);
    assert not FilteredStats.validate([f("prop", ["x"])]);
    assert not FilteredStats.validate([f("prop:a", ["x"]), f("prop:a", ["y"])]);
    assert not FilteredStats.validate([f("prop:a", [])]);
    assert not FilteredStats.validate([f("prop:a", Array.tabulate<Text>(65, func i = Nat.toText(i)))]);
    assert FilteredStats.validate([f("prop:a", Array.tabulate<Text>(64, func i = Nat.toText(i)))]);
  });
});
