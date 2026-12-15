import { suite; test } "mo:test";
import Errors "../src/Errors";
import FilteredStats "../src/FilteredStats";
import HitProps "../src/HitProps";
import Hits "../src/Hits";
import Types "../src/Types";

let site = "a";
let dayNs : Int = 86_400_000_000_000;
let minuteNs : Int = 60_000_000_000;
let startAndSignup : [Types.GoalKind] = [#path "/start", #event "signup"];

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

type Row = (Text, Hits.Input, Bool);

func addDay(hits : Hits.State, day : Nat, rows : [Row]) : Hits.State {
  var out = hits;
  for (i in rows.keys()) {
    let (visitor, input, newSession) = rows[i];
    out := Hits.record(out, site, visitor, day * dayNs + i * minuteNs, input, newSession, Hits.maxRowsPerDay);
  };
  out;
};

func funnel(hits : Hits.State, from : Nat, to : Nat, steps : [Types.GoalKind], filters : [Types.Filter]) : { firstDay : ?Nat; partial : Bool; visitors : [Nat] } {
  switch (FilteredStats.funnelOn(hits, HitProps.empty(), site, from, to, steps, filters, [], 11, Hits.maxScanRows)) {
    case (#ok r) r;
    case (#err _) { assert false; loop {} };
  };
};

suite("funnel steps", func() {
  test("counts a path prefix, an event and an exact path in order", func() {
    let hits = addDay(Hits.empty(), 10, [
      ("v", pv("/docs/intro"), true),
      ("v", ev("signup"), false),
      ("v", pv("/done"), false),
    ]);
    let r = funnel(hits, 10, 10, [#path "/docs/*", #event "signup", #path "/done"], []);
    assert r.visitors == [1, 1, 1];
    assert r.firstDay == ?10;
    assert not r.partial;
  });

  test("an early step counts only if repeated after the preceding step", func() {
    var hits = addDay(Hits.empty(), 10, [
      ("v", pv("/other"), true),
      ("v", ev("signup"), false),
      ("v", pv("/start"), false),
    ]);
    assert funnel(hits, 10, 10, startAndSignup, []).visitors == [1, 0];
    hits := Hits.record(hits, site, "v", 10 * dayNs + 3 * minuteNs, ev("signup"), false, Hits.maxRowsPerDay);
    assert funnel(hits, 10, 10, startAndSignup, []).visitors == [1, 1];
  });

  test("one row advances one step and visitors progress independently", func() {
    let hits = addDay(Hits.empty(), 10, [
      ("first", pv("/start"), true),
      ("second", pv("/start"), true),
      ("second", pv("/other"), false),
    ]);
    assert funnel(hits, 10, 10, [#path "/start", #path "*"], []).visitors == [2, 1];
  });

  test("only a trailing asterisk is a wildcard", func() {
    let hits = addDay(Hits.empty(), 10, [
      ("v", pv("/literal*path"), true),
      ("v", pv("/docs/\u{10FFFF}extra"), false),
    ]);
    assert funnel(hits, 10, 10, [#path "/literal*path", #path "/docs/*"], []).visitors == [1, 1];
    assert funnel(hits, 10, 10, [#path "/literalpath", #path "/docs/*"], []).visitors == [0, 0];
  });

  test("sums daily counts and resets progress at midnight", func() {
    var hits = addDay(Hits.empty(), 10, [
      ("returning", pv("/start"), true),
      ("other", pv("/start"), true),
      ("other", ev("signup"), false),
    ]);
    hits := addDay(hits, 11, [
      ("returning", pv("/other"), true),
      ("returning", ev("signup"), false),
      ("other", pv("/start"), true),
    ]);
    assert funnel(hits, 10, 10, startAndSignup, []).visitors == [2, 1];
    assert funnel(hits, 11, 11, startAndSignup, []).visitors == [1, 0];
    assert funnel(hits, 10, 11, startAndSignup, []).visitors == [3, 1];
  });

  test("ignores both page views and events from visitor 0", func() {
    let hits = addDay(Hits.empty(), 10, [
      ("ghost", pv("/start"), false),
      ("ghost", ev("signup"), false),
    ]);
    assert funnel(hits, 10, 10, startAndSignup, []).visitors == [0, 0];
  });

  test("a later matching page view qualifies the visitor across sessions", func() {
    let hits = addDay(Hits.empty(), 10, [
      ("first", pv("/start"), true),
      ("first", ev("signup"), false),
      ("second", pv("/start"), true),
      ("second", { ev("signup") with path = "/keep" }, false),
      ("first", pv("/keep"), true),
    ]);
    assert funnel(hits, 10, 10, startAndSignup, []).visitors == [2, 2];
    assert funnel(hits, 10, 10, startAndSignup, [{ dimension = "path"; keys = ["/keep"]; op = null }]).visitors == [1, 1];
  });

  test("event, goal and property filters qualify page views through their sessions", func() {
    var hits = Hits.empty();
    var props = HitProps.empty();
    let d = 10 * dayNs;
    let startSec = 10 * 86_400;
    func put(visitor : Text, minute : Nat, input : Hits.Input, newSession : Bool, properties : [(Text, Text)]) {
      let (h, p) = Hits.recordWithProps(hits, props, site, visitor, d + minute * minuteNs, 10, startSec, input, newSession, Hits.maxRowsPerDay, properties);
      hits := h;
      props := p;
    };
    put("first", 0, pv("/start"), true, []);
    put("second", 1, pv("/start"), true, []);
    put("first", 2, ev("signup"), false, [("plan", "paid")]);
    put("second", 3, ev("signup"), false, [("plan", "free")]);
    let filters : [Types.Filter] = [
      { dimension = "event"; keys = ["signup"]; op = null },
      { dimension = "goal"; keys = ["signed-up"]; op = null },
      { dimension = "prop:plan"; keys = ["paid"]; op = null },
    ];
    let goals : [Types.Goal] = [{ name = "signed-up"; kind = #event "signup"; currency = null }];
    switch (FilteredStats.funnelOn(hits, props, site, 10, 10, startAndSignup, filters, goals, 10, Hits.maxScanRows)) {
      case (#ok r) assert r.visitors == [1, 1];
      case (#err _) assert false;
    };
  });

  test("validates filters before enforcing the row limit", func() {
    let hits = addDay(Hits.empty(), 10, [("v", pv("/start"), true), ("v", ev("signup"), false)]);
    let props = HitProps.empty();
    let invalid : [Types.Filter] = [{ dimension = "unknown"; keys = ["key"]; op = null }];
    let valid : [Types.Filter] = [{ dimension = "path"; keys = ["/start"]; op = null }];
    assert FilteredStats.funnelOn(hits, props, site, 10, 10, startAndSignup, invalid, [], 10, 1) == #err(Errors.invalidFilter);
    assert FilteredStats.funnelOn(hits, props, site, 10, 10, startAndSignup, valid, [], 10, 1) == #err(Errors.rangeTooLarge);
    assert FilteredStats.funnelOn(hits, props, site, 10, 10, startAndSignup, valid, [], 10, 2) == #ok({ firstDay = ?10; partial = false; visitors = [1, 1] });
  });

  test("reports the first stored day and whether a scanned block was full", func() {
    var hits = Hits.record(Hits.empty(), site, "v", 10 * dayNs, pv("/start"), true, 1);
    hits := Hits.record(hits, site, "v", 10 * dayNs + minuteNs, ev("signup"), false, 1);
    hits := addDay(hits, 11, [("v", pv("/start"), true), ("v", ev("signup"), false)]);
    let both = funnel(hits, 1, 20, startAndSignup, []);
    assert both == { firstDay = ?10; partial = true; visitors = [2, 1] };
    let last = funnel(hits, 11, 20, startAndSignup, []);
    assert last == { firstDay = ?10; partial = false; visitors = [1, 1] };
    let before = funnel(hits, 1, 9, startAndSignup, []);
    assert before == { firstDay = ?10; partial = false; visitors = [0, 0] };
    let empty = funnel(Hits.empty(), 10, 11, startAndSignup, []);
    assert empty == { firstDay = null; partial = false; visitors = [0, 0] };
  });
});
