import { suite; test } "mo:test";
import Beacon "../src/Beacon";
import RateLimit "../src/RateLimit";
import Event "../src/Event";
import Debug "mo:core/Debug";
import Text "mo:core/Text";
import Fixtures "fixtures/beacons";

let site = { id = "shop"; origins = ["https://example.com"] };

suite("Beacon fixtures", func() {
  test("there are at least five fixture examples", func() {
    assert Fixtures.examples.size() >= 5;
  });

  for (ex in Fixtures.examples.vals()) {
    test(ex.title, func() {
      Debug.print(ex.title);
      assert Beacon.queryResponse([site], RateLimit.empty(), 0, 1, { method = "POST"; url = ex.url; headers = [("origin", ex.origin)]; body = Text.encodeUtf8(ex.body) }).upgrade == ?true;
      switch (Beacon.siteFor([site], ex.url, [("origin", ex.origin)])) {
        case (?s) assert s.id == "shop";
        case null assert false;
      };
      assert Text.encodeUtf8(ex.body).size() <= 2048;
      switch (Event.parse(Text.encodeUtf8(ex.body), site)) {
        case (?e) {
          assert e.name == ex.name and e.path == ex.path and e.referrer == ex.referrer;
          assert e.utmSource == ex.utmSource and e.language == ex.language and e.timeZone == ex.timeZone;
          assert e.utmMedium == ex.utmMedium and e.utmCampaign == ex.utmCampaign and e.ref == ex.ref;
        };
        case null assert false;
      };
    });
  };
});
