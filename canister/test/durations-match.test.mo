import { suite; test } "mo:test";
import Array "mo:core/Array";
import Int "mo:core/Int";
import Order "mo:core/Order";
import Runtime "mo:core/Runtime";
import Durations "../src/Durations";
import FilteredStats "../src/FilteredStats";
import Hits "../src/Hits";
import Store "../src/Store";
import Types "../src/Types";
import Visitor "../src/Visitor";

let site = "a";
let day : Nat = 100;
let midnightNs : Int = day * 86_400_000_000_000;

type PageView = (Text, Int);

let pageview : Types.Hit = {
  name = Types.pageview;
  path = "/";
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
};

func compareDurations(views : [PageView], sessions : Nat) : (Nat, Nat) {
  var store = Store.empty();
  var durations = Durations.empty();
  var hits = Hits.empty();
  for ((visitor, second) in views.vals()) {
    let now = midnightNs + second * 1_000_000_000;
    let (next, counted) = Store.recordCounted(store, site, visitor, now, pageview, Store.maxVisitorsPerDay);
    store := next;
    let hitDay = Visitor.dayOf(now);
    durations := Durations.add(durations, site, hitDay, counted.seconds);
    let stored = Store.storedHit(store, site, hitDay, pageview);
    let input : Hits.Input = {
      path = stored.path;
      referrer = stored.referrer;
      utmSource = stored.utmSource;
      utmMedium = stored.utmMedium;
      utmCampaign = stored.utmCampaign;
      ref = stored.ref;
      device = stored.device;
      browser = stored.browser;
      os = stored.os;
      language = stored.language;
      timeZone = stored.timeZone;
      eventName = "";
      eventValue = "";
    };
    hits := Hits.record(hits, site, visitor, now, input, counted.sessions == 1, Hits.maxRowsPerDay);
  };

  let filtered = switch (FilteredStats.compute(hits, site, day, day, [], [], midnightNs + 3_600_000_000_000, Hits.maxScanRows)) {
    case (#ok result) result;
    case (#err error) Runtime.trap(error);
  };
  let stored = Durations.rows(durations, site, day, day);
  assert filtered.total.sessions == sessions;
  assert stored.size() == 1 and stored[0].day == day;
  assert filtered.durations.size() == 1 and filtered.durations[0].day == day;
  let storeSeconds : Int = stored[0].seconds;
  let rawSeconds : Int = filtered.durations[0].seconds;
  assert Int.abs(storeSeconds - rawSeconds) < 60 * sessions;
  (stored[0].seconds, filtered.durations[0].seconds);
};

suite("Visit duration in stats and filtered_stats", func() {
  let bounce : [PageView] = [("one", 10)];
  let first : [PageView] = [("returning", 59), ("returning", 90), ("returning", 120)];
  let other : [PageView] = [("other", 62), ("other", 150), ("other", 236)];
  // The returning visitor's second session starts 32 minutes after the last page view.
  let second : [PageView] = [("returning", 2040), ("returning", 2107)];

  test("a single page view gives a zero row in both paths", func() {
    assert compareDurations(bounce, 1) == (0, 0);
  });
  test("minute boundaries can round a session up", func() {
    assert compareDurations(first, 1) == (61, 120);
  });
  test("minute boundaries can round a session down", func() {
    assert compareDurations(other, 1) == (174, 120);
  });
  test("the returning visitor's second session on its own", func() {
    assert compareDurations(second, 1) == (67, 60);
  });
  test("one daily sum for interleaved visitors and a returning visitor", func() {
    let views = Array.sort(
      Array.flatten<PageView>([bounce, first, other, second]),
      func(a : PageView, b : PageView) : Order.Order = Int.compare(a.1, b.1),
    );
    assert compareDurations(views, 4) == (302, 300);
  });
});
