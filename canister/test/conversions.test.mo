import { suite; test } "mo:test";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Result "mo:core/Result";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Errors "../src/Errors";
import FilteredStats "../src/FilteredStats";
import HitProps "../src/HitProps";
import HitRevenue "../src/HitRevenue";
import Hits "../src/Hits";
import Types "../src/Types";

let dayNs : Int = 86_400_000_000_000;
let minNs : Int = 60_000_000_000;
let big : Nat = 1_000_000;
let now10 : Int = 10 * dayNs + 5_000 * minNs / 100;
let now11 : Int = 11 * dayNs + 5_000 * minNs / 100;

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

func rec(s : Hits.State, v : Text, t : Int, i : Hits.Input, newSession : Bool) : Hits.State =
  Hits.record(s, "a", v, t, i, newSession, Hits.maxRowsPerDay);

func f(dimension : Text, keys : [Text]) : Types.Filter = { dimension; keys; op = null };
func evGoal(name : Text, e : Text) : Types.Goal = { name; kind = #event e; currency = null };
func pathGoal(name : Text, p : Text) : Types.Goal = { name; kind = #path p; currency = null };

func conv(s : Hits.State, to : Nat, fs : [Types.Filter], gs : [Types.Goal]) : Types.Conversions {
  switch (FilteredStats.conversions(s, "a", 10, to, fs, gs, if (to >= 11) now11 else now10, big)) {
    case (#ok r) r;
    case (#err _) { assert false; loop {} };
  };
};
func stats(s : Hits.State, to : Nat, fs : [Types.Filter], gs : [Types.Goal]) : Types.FilteredStats {
  switch (FilteredStats.compute(s, "a", 10, to, fs, gs, if (to >= 11) now11 else now10, big)) {
    case (#ok r) r;
    case (#err _) { assert false; loop {} };
  };
};
func errOf<T>(r : Result.Result<T, Text>) : Text = switch r { case (#err e) e; case (#ok _) "ok" };
func g(c : Types.Conversions, i : Nat) : (Nat, Nat) = (c.goals[i].conversions, c.goals[i].visitors);

// Day 10. v1: /a, signup, /pricing (one session). v2: /a, /docs/x (one session, no signup).
// v3: /docs/ then signup twice, on mobile. A ghost: signup with no session.
func base() : Hits.State {
  var s = Hits.empty();
  let d = 10 * dayNs;
  s := rec(s, "v1", d, pv("/a"), true);
  s := rec(s, "v1", d + minNs, ev("signup"), false);
  s := rec(s, "v1", d + 2 * minNs, pv("/pricing"), false);
  s := rec(s, "v2", d + 3 * minNs, pv("/a"), true);
  s := rec(s, "v2", d + 4 * minNs, pv("/docs/x"), false);
  s := rec(s, "v3", d + 5 * minNs, { pv("/docs/") with browser = "chrome" }, true);
  s := rec(s, "v3", d + 6 * minNs, { ev("signup") with browser = "chrome" }, false);
  s := rec(s, "v3", d + 7 * minNs, { ev("signup") with browser = "chrome" }, false);
  s := rec(s, "ghost", d + 8 * minNs, ev("signup"), false);
  s;
};

suite("conversions", func() {
  test("an #event goal", func() {
    let r = conv(base(), 10, [], [evGoal("signup", "signup"), evGoal("none", "nothing")]);
    assert g(r, 0) == (4, 2); // v1, v3 twice, and a row without a session
    assert g(r, 1) == (0, 0);
    assert r.goals.size() == 2;
    assert r.goals[0].name == "signup";
    assert r.firstDay == ?10;
    assert not r.partial;
  });

  test("a #path goal with an exact key matches page views only", func() {
    let r = conv(base(), 10, [], [pathGoal("a", "/a"), pathGoal("pr", "/pricing"), pathGoal("x", "/")]);
    assert g(r, 0) == (2, 2);
    assert g(r, 1) == (1, 1);
    // the path of an event row is not a page view
    assert g(r, 2) == (0, 0);
  });

  test("currency with no revenue rows returns ?0 and ?0; without currency returns null", func() {
    let eur : Types.Goal = { name = "buy"; kind = #event "signup"; currency = ?"EUR" };
    let r = conv(base(), 10, [], [eur, evGoal("plain", "signup")]);
    assert r.goals[0].currency == ?"EUR";
    assert r.goals[0].revenue == ?0;
    assert r.goals[0].revenueCount == ?0;
    assert r.goals[1].currency == null;
    assert r.goals[1].revenue == null;
    assert r.goals[1].revenueCount == null;
    assert g(r, 0) == g(r, 1);
  });

  test("the * rule", func() {
    let gs = [
      pathGoal("docs", "/docs/*"),
      pathGoal("all", "*"),
      pathGoal("part", "/doc/*"),
      pathGoal("mid", "/d*cs/"),
      pathGoal("lit", "/docs/x*y"),
      pathGoal("star", "/docs/**"),
    ];
    let r = conv(base(), 10, [], gs);
    assert g(r, 0) == (2, 2); // /docs/ and /docs/x
    assert g(r, 1) == (5, 3); // every page view
    assert g(r, 2) == (0, 0); // "/doc/" is not a prefix of "/docs/"
    assert g(r, 3) == (0, 0); // a * not at the end is literal
    assert g(r, 4) == (0, 0);
    assert g(r, 5) == (0, 0); // prefix "/docs/*"
    let lit = conv(rec(base(), "v2", 10 * dayNs + 9 * minNs, pv("/d*cs/"), false), 10, [], [pathGoal("mid", "/d*cs/")]);
    assert g(lit, 0) == (1, 1);
  });

  test("20 goals", func() {
    let gs = Array.tabulate<Types.Goal>(20, func i = if (i % 2 == 0) evGoal("g" # Nat.toText(i), "e" # Nat.toText(i)) else pathGoal("g" # Nat.toText(i), "/p" # Nat.toText(i)));
    var s = Hits.empty();
    var i = 0;
    while (i < 20) {
      let v = "v" # Nat.toText(i);
      s := rec(s, v, 10 * dayNs + i * minNs, pv("/p" # Nat.toText(i)), true);
      s := rec(s, v, 10 * dayNs + i * minNs + 1, ev("e" # Nat.toText(i)), false);
      i += 1;
    };
    let r = conv(s, 10, [], gs);
    assert r.goals.size() == 20;
    for (k in r.goals.keys()) {
      assert r.goals[k].name == "g" # Nat.toText(k);
      assert g(r, k) == (1, 1);
    };
    assert r.visitors == 20;
  });

  test("goal visitors are summed over the days", func() {
    var s = base();
    s := rec(s, "v1", 11 * dayNs, pv("/a"), true);
    s := rec(s, "v1", 11 * dayNs + minNs, ev("signup"), false);
    s := rec(s, "v1", 11 * dayNs + 2 * minNs, ev("signup"), false);
    let r = conv(s, 11, [], [evGoal("signup", "signup")]);
    assert g(r, 0) == (6, 3); // 2 visitors on day 10, v1 again on day 11
    assert r.visitors == 4;
  });

  test("a session that converts and one that does not", func() {
    let r = conv(base(), 10, [f("path", ["/pricing"])], [evGoal("signup", "signup"), pathGoal("docs", "/docs/*")]);
    // only v1's session holds a /pricing page view
    assert g(r, 0) == (1, 1);
    assert g(r, 1) == (0, 0);
    assert r.visitors == 1;
  });

  test("the visitors equal total.visitors of compute", func() {
    let gs = [evGoal("signup", "signup"), pathGoal("all", "*")];
    for (fs in [[], [f("browser", ["chrome"])], [f("path", ["/a"]), f("device", ["desktop"])], [f("goal", ["signup"])], [f("event", ["signup"])]].vals()) {
      let r = conv(base(), 10, fs, gs);
      assert r.visitors == stats(base(), 10, fs, gs).total.visitors;
    };
  });

  test("without a filter the rows of no session count", func() {
    let r = conv(base(), 10, [], [evGoal("signup", "signup")]);
    assert g(r, 0).0 == 4; // v1, v3 twice and the ghost
    let r2 = conv(base(), 10, [f("browser", ["firefox"])], [evGoal("signup", "signup")]);
    assert g(r2, 0) == (1, 1);
  });

  test("a site without goals", func() {
    let r = conv(base(), 10, [], []);
    assert r.goals.size() == 0;
    assert r.visitors == 3;
  });

  test("a goal together with a second filter", func() {
    let gs = [evGoal("signup", "signup"), pathGoal("docs", "/docs/*")];
    let r = conv(base(), 10, [f("browser", ["chrome"])], gs);
    assert g(r, 0) == (2, 1);
    assert g(r, 1) == (1, 1);
    let r2 = conv(base(), 10, [f("browser", ["chrome"]), f("goal", ["docs"])], gs);
    assert g(r2, 0) == (2, 1);
    let r3 = conv(base(), 10, [f("browser", ["firefox"]), f("goal", ["docs"])], gs);
    assert g(r3, 0) == (0, 0);
    assert r3.visitors == 1; // v2: firefox page views of a session that reached /docs/x
  });

  test("errors", func() {
    let b = base();
    assert errOf(FilteredStats.conversions(b, "a", 10, 10, [f("x", ["y"])], [], now10, big)) == Errors.invalidFilter;
    assert errOf(FilteredStats.conversions(b, "a", 10, 10, [], [], now10, 8)) == Errors.rangeTooLarge;
    assert errOf(FilteredStats.conversions(b, "a", 10, 10, [], [], now10, 9)) == "ok";
  });
});

suite("goal filter of compute", func() {
  let gs = [evGoal("signup", "signup"), pathGoal("docs", "/docs/*"), pathGoal("pricing", "/pricing")];

  test("one goal: the page views of the sessions that reached it", func() {
    let r = stats(base(), 10, [f("goal", ["signup"])], gs);
    // v1 (3 rows, 2 page views) and v3 (1 page view); not the ghost
    assert r.total.views == 3;
    assert r.total.visitors == 2;
  });

  test("unknown goal names are ignored; none known matches nothing", func() {
    assert stats(base(), 10, [f("goal", ["signup", "nope"])], gs).total == stats(base(), 10, [f("goal", ["signup"])], gs).total;
    assert stats(base(), 10, [f("goal", ["nope"])], gs).total.views == 0;
    assert stats(base(), 10, [f("goal", ["signup"])], []).total.views == 0;
  });

  test("two goal names match a session that reached one of them", func() {
    let r = stats(base(), 10, [f("goal", ["pricing", "docs"])], gs);
    assert r.total.views == 5; // v1, v2 and v3 each reach one
    assert r.total.visitors == 3;
  });

  test("a row without a session never matches", func() {
    var s = Hits.empty();
    s := rec(s, "x", 10 * dayNs, ev("signup"), false);
    s := rec(s, "y", 10 * dayNs + minNs, pv("/docs/"), false);
    let r = stats(s, 10, [f("goal", ["signup", "docs"])], gs);
    assert r.total.views == 0;
  });

  test("a goal with a second filter", func() {
    let r = stats(base(), 10, [f("goal", ["signup"]), f("browser", ["chrome"])], gs);
    assert r.total.views == 1;
    assert r.total.visitors == 1;
    let r2 = stats(base(), 10, [f("goal", ["signup"]), f("browser", ["firefox"])], gs);
    assert r2.total.views == 2;
  });

  test("the same rules as the other dimensions", func() {
    assert errOf(FilteredStats.compute(base(), "a", 10, 10, [f("goal", ["a"]), f("goal", ["b"])], gs, now10, big)) == Errors.invalidFilter;
    assert errOf(FilteredStats.compute(base(), "a", 10, 10, [f("goal", [])], gs, now10, big)) == Errors.invalidFilter;
    let many = Array.tabulate<Text>(65, func i = "k" # Nat.toText(i));
    assert errOf(FilteredStats.compute(base(), "a", 10, 10, [f("goal", many)], gs, now10, big)) == Errors.invalidFilter;
    assert errOf(FilteredStats.compute(base(), "a", 10, 10, [f("goal", ["a"])], gs, now10, big)) == "ok";
  });
});

suite("conversionsWithRevenue", func() {
  type Rev = ?{ amount : Nat; currency : Text };
  type St = { h : Hits.State; p : HitProps.State; r : HitRevenue.State };

  func start() : St = { h = Hits.empty(); p = HitProps.empty(); r = HitRevenue.empty() };

  func put(st : St, day : Nat, v : Text, minOff : Nat, input : Hits.Input, newSession : Bool, rev : Rev) : St {
    let t = (day * 86_400 + minOff * 60) * 1_000_000_000;
    let (h, p, r) = Hits.recordWithRevenue(st.h, st.p, st.r, "a", v, t, day, day * 86_400, input, newSession, Hits.maxRowsPerDay, [], rev);
    { h; p; r };
  };

  func convRev(st : St, from : Nat, to : Nat, fs : [Types.Filter], gs : [Types.Goal]) : Types.Conversions {
    switch (FilteredStats.conversionsWithRevenue(st.h, st.p, st.r, "a", from, to, fs, gs, to, big)) {
      case (#ok r) r;
      case (#err _) { assert false; loop {} };
    };
  };

  func revBase() : St {
    var st = start();
    // v1 (firefox): /a, buy (USD 19.99), buy (EUR 10.00), buy (no revenue)
    st := put(st, 10, "v1", 0, pv("/a"), true, null);
    st := put(st, 10, "v1", 1, ev("buy"), false, ?{ amount = 19_990; currency = "USD" });
    st := put(st, 10, "v1", 2, ev("buy"), false, ?{ amount = 10_000; currency = "EUR" });
    st := put(st, 10, "v1", 3, ev("buy"), false, null);
    // v2 (chrome): /b, buy (USD 5.00), buy (USD 0.00)
    st := put(st, 10, "v2", 4, { pv("/b") with browser = "chrome" }, true, null);
    st := put(st, 10, "v2", 5, { ev("buy") with browser = "chrome" }, false, ?{ amount = 5_000; currency = "USD" });
    st := put(st, 10, "v2", 6, { ev("buy") with browser = "chrome" }, false, ?{ amount = 0; currency = "USD" });
    st;
  };

  test("revenue sum and count for a goal with a currency, and two currencies on one goal", func() {
    let usd : Types.Goal = { name = "buy_usd"; kind = #event "buy"; currency = ?"USD" };
    let eur : Types.Goal = { name = "buy_eur"; kind = #event "buy"; currency = ?"EUR" };
    let r = convRev(revBase(), 10, 10, [], [usd, eur]);
    // 5 buy rows in total (2 visitors); 3 in USD (19_990 + 5_000 + 0 = 24_990), 1 in EUR (10_000), 1 without revenue
    assert g(r, 0) == (5, 2);
    assert r.goals[0].currency == ?"USD";
    assert r.goals[0].revenue == ?24_990;
    assert r.goals[0].revenueCount == ?3;
    assert g(r, 1) == (5, 2);
    assert r.goals[1].currency == ?"EUR";
    assert r.goals[1].revenue == ?10_000;
    assert r.goals[1].revenueCount == ?1;
  });

  test("a goal without currency returns null and null; a goal with currency and no revenue rows returns ?0 and ?0", func() {
    let plain : Types.Goal = { name = "plain"; kind = #event "buy"; currency = null };
    let jpy : Types.Goal = { name = "buy_jpy"; kind = #event "buy"; currency = ?"JPY" };
    let none : Types.Goal = { name = "never"; kind = #event "other"; currency = ?"USD" };
    let r = convRev(revBase(), 10, 10, [], [plain, jpy, none]);
    assert g(r, 0) == (5, 2);
    assert r.goals[0].currency == null and r.goals[0].revenue == null and r.goals[0].revenueCount == null;
    assert g(r, 1) == (5, 2);
    assert r.goals[1].currency == ?"JPY" and r.goals[1].revenue == ?0 and r.goals[1].revenueCount == ?0;
    assert g(r, 2) == (0, 0);
    assert r.goals[2].currency == ?"USD" and r.goals[2].revenue == ?0 and r.goals[2].revenueCount == ?0;
  });

  test("a filter that drops a session drops its revenue", func() {
    let usd : Types.Goal = { name = "buy_usd"; kind = #event "buy"; currency = ?"USD" };
    // filter to firefox only: keeps v1 (3 buys, 1 USD of 19_990), drops v2 (2 USD buys of 5_000 + 0)
    let r = convRev(revBase(), 10, 10, [f("browser", ["firefox"])], [usd]);
    assert g(r, 0) == (3, 1);
    assert r.goals[0].revenue == ?19_990;
    assert r.goals[0].revenueCount == ?1;
    // filter to chrome only: keeps v2 (2 buys, 2 USD of 5_000)
    let r2 = convRev(revBase(), 10, 10, [f("browser", ["chrome"])], [usd]);
    assert g(r2, 0) == (2, 1);
    assert r2.goals[0].revenue == ?5_000;
    assert r2.goals[0].revenueCount == ?2;
  });

  test("an old version-2 block counts conversions with no revenue", func() {
    let st0 = revBase();
    let b3 = Hits.blocksIn(st0.h, "a", 10, 10)[0].block;
    let b2 : Hits.Block = Hits.withVersion(b3, 2);
    let ds = PureMap.add(PureMap.empty<Nat, Hits.Block>(), Nat.compare, 10, b2);
    let h2 : Hits.State = { st0.h with sites = PureMap.add(PureMap.empty<Text, PureMap.Map<Nat, Hits.Block>>(), Text.compare, "a", ds) };
    let st2 : St = { st0 with h = h2 };
    let usd : Types.Goal = { name = "buy_usd"; kind = #event "buy"; currency = ?"USD" };
    let r = convRev(st2, 10, 10, [], [usd]);
    assert g(r, 0) == (5, 2);
    assert r.goals[0].currency == ?"USD";
    assert r.goals[0].revenue == ?0;
    assert r.goals[0].revenueCount == ?0;
  });
});
