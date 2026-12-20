import { suite; test } "mo:test";
import Errors "../src/Errors";
import FilteredStats "../src/FilteredStats";
import Hits "../src/Hits";
import Types "../src/Types";

let site = "a";
let dayNs : Int = 86_400_000_000_000;
let minuteNs : Int = 60_000_000_000;
let utcPlus13 : [Types.ZoneOffset] = [{ from = 0; minutes = 780 }];

func page(path : Text) : Hits.Input = {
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

func record(s : Hits.State, day : Nat, minute : Nat, input : Hits.Input, newSession : Bool) : Hits.State {
  Hits.record(s, site, "v", day * dayNs + minute * minuteNs, input, newSession, Hits.maxRowsPerDay);
};

func splitSession() : Hits.State {
  var s = record(Hits.empty(), 9, 600, page("/old"), true);
  s := record(s, 10, 600, page("/entry"), true);
  s := record(s, 10, 601, { page("/entry") with eventName = "click" }, false);
  s := record(s, 10, 720, page("/exit"), false);
  record(s, 10, 721, { page("/exit") with eventName = "click" }, false);
};

func recut(s : Hits.State, from : Nat, to : Nat, filters : [Types.Filter], today : Nat) : Types.FilteredStats {
  let #ok r = FilteredStats.recutOn(s, site, from, to, filters, [], utcPlus13, today, Hits.maxScanRows) else {
    assert false;
    loop {};
  };
  r;
};

suite("FilteredStats.recutOn", func() {
  test("splits a UTC block by local day and counts a session duration and exit once", func() {
    let r = recut(splitSession(), 9, 11, [], 11);
    assert r.firstDay == ?10 and r.from == 9 and r.to == 11;
    assert r.days == [
      { day = 10; views = 1; visitors = 1; sessions = 1; bounces = 0 },
      { day = 11; views = 1; visitors = 1; sessions = 1; bounces = 0 },
    ];
    assert r.total == { views = 2; visitors = 2; sessions = 2; bounces = 0 };
    assert r.durations == [{ day = 10; seconds = 7200 }, { day = 11; seconds = 0 }];
    assert r.exitPages == [{ key = "/exit"; views = 1; sessions = 1; exits = 1; bounces = 0 }];
    assert r.events == [{ name = "click"; count = 2; visitors = 2 }];
  });

  test("bounces stay in their segment and block-local visitors stay distinct", func() {
    let s = record(splitSession(), 11, 600, page("/bounce"), true);
    let r = recut(s, 10, 11, [], 11);
    assert r.days[1] == { day = 11; views = 2; visitors = 2; sessions = 2; bounces = 1 };
    assert r.total.bounces == 1;
  });

  test("filters use whole-block sessions and preserve empty days", func() {
    let s = splitSession();
    let keepEntry = recut(s, 10, 11, [{ dimension = "path"; keys = ["/entry"]; op = null }], 11);
    assert keepEntry.days[1] == { day = 11; views = 0; visitors = 0; sessions = 0; bounces = 0 };
    assert keepEntry.exitPages == [];
    assert keepEntry.durations == [{ day = 10; seconds = 7200 }, { day = 11; seconds = 0 }];
    let keepExit = recut(s, 10, 11, [{ dimension = "path"; keys = ["/exit"]; op = null }], 11);
    assert keepExit.durations == [{ day = 10; seconds = 0 }, { day = 11; seconds = 0 }];
    let keepEvent = recut(s, 10, 11, [{ dimension = "event"; keys = ["click"]; op = null }], 11);
    assert keepEvent.total.views == 2;
  });

  test("UTC recut matches computeOn with and without a filter", func() {
    let s = splitSession();
    func check(filters : [Types.Filter]) {
      assert FilteredStats.recutOn(s, site, 9, 10, filters, [], [], 10, Hits.maxScanRows)
        == FilteredStats.computeOn(s, site, 9, 10, filters, [], 10, Hits.maxScanRows);
    };
    check([]);
    check([{ dimension = "path"; keys = ["/exit"]; op = null }]);
  });

  test("hours keep their original range even when the recut range is empty", func() {
    let s = splitSession();
    let r = recut(s, 9, 9, [], 11);
    assert r.days == [] and r.durations == [];
    let #ok original = FilteredStats.computeOn(s, site, 9, 9, [], [], 11, Hits.maxScanRows) else {
      assert false;
      loop {};
    };
    assert r.hours == original.hours and r.hours[10].views == 1;
  });

  test("firstDay is null without blocks and future recut days are excluded", func() {
    assert recut(Hits.empty(), 9, 11, [], 11).firstDay == null;
    assert recut(splitSession(), 9, 11, [], 10).days == [
      { day = 10; views = 1; visitors = 1; sessions = 1; bounces = 0 },
    ];
  });

  test("the candidate range clamps to day zero", func() {
    let s = record(Hits.empty(), 0, 720, page("/epoch"), true);
    let r = recut(s, 0, 1, [], 1);
    assert r.firstDay == ?1;
    assert r.days == [{ day = 1; views = 1; visitors = 1; sessions = 1; bounces = 1 }];
  });

  test("invalid filters are rejected before the scan limit", func() {
    let s = splitSession();
    assert FilteredStats.recutOn(s, site, 10, 11, [{ dimension = "bad"; keys = ["x"]; op = null }], [], utcPlus13, 11, 0)
      == #err(Errors.invalidFilter);
    assert FilteredStats.recutOn(s, site, 11, 11, [{ dimension = "path"; keys = ["/exit"]; op = null }], [], utcPlus13, 11, 3)
      == #err(Errors.rangeTooLarge);
  });

  test("only overlapping blocks count toward the cap and partial", func() {
    var s = Hits.record(Hits.empty(), site, "v", 9 * dayNs, page("/old"), true, 1);
    s := Hits.record(s, site, "v", 9 * dayNs + minuteNs, page("/old"), false, 1);
    s := record(s, 10, 600, page("/kept"), true);
    let #ok r = FilteredStats.recutOn(s, site, 10, 10, [], [], [], 10, 1) else {
      assert false;
      loop {};
    };
    assert not r.partial and r.total.views == 1;
    assert recut(s, 10, 10, [], 10).partial;
  });
});
