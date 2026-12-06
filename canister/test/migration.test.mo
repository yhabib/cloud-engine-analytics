import { suite; test } "mo:test";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Migration "../src/Migration";
import Rollup "../src/Rollup";
import Store "../src/Store";
import Types "../src/Types";

func before(days : Store.State, months : Rollup.State) : Migration.Before {
  let store = { sites = PureMap.empty(); day = 0; last = PureMap.empty(); seen = PureSet.empty() };
  let storeV2 = { store with bouncing = PureSet.empty() };
  {
    store;
    rollups = { months = PureMap.empty(); upTo = 0 };
    days = storeV2;
    months = { months = PureMap.empty(); upTo = 0 };
    dayState = storeV2;
    monthState = { months = PureMap.empty(); upTo = 0 };
    dayStateV4 = { storeV2 with lastPath = PureMap.empty() };
    monthStateV4 = { months = PureMap.empty(); upTo = 0 };
    dayStateV5 = days;
    monthStateV5 = months;
    siteLimitPerMinute = 3000;
    visitorLimitPerMinute = 30;
  };
};

suite("Migration", func() {
  test("copies empty V5 state under the unversioned names", func() {
    let days = Store.empty();
    let months = Rollup.empty();
    assert Migration.run(before(days, months)) == { dayState = days; monthState = months };
  });

  test("copies populated daily aggregates, visitor tracking and monthly rollups unchanged", func() {
    let hit : Types.Hit = {
      name = Types.pageview;
      path = "/docs";
      referrer = "https://news.example";
      utmSource = "newsletter";
      utmMedium = "email";
      utmCampaign = "launch";
      ref = "partner";
      device = "desktop";
      browser = "firefox";
      os = "linux";
      language = "en";
      timeZone = "UTC";
    };
    let dayNs : Int = 86_400_000_000_000;
    let days = Store.recordCounted(Store.empty(), "alpha", "visitor", dayNs, hit, Store.maxVisitorsPerDay).0;
    let months = Rollup.close(Rollup.empty(), days, 2);
    assert not PureMap.isEmpty(months.months);
    assert Migration.run(before(days, months)) == { dayState = days; monthState = months };
  });
});
