import { suite; test } "mo:test";
import Beacon "../src/Beacon";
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
      assert Beacon.queryResponse([site], "POST", ex.url, [("origin", ex.origin)]).upgrade == ?true;
      switch (Beacon.siteFor([site], ex.url, [("origin", ex.origin)])) {
        case (?s) assert s.id == "shop";
        case null assert false;
      };
      assert Text.encodeUtf8(ex.body).size() <= 2048;
      assert Event.parse(Text.encodeUtf8(ex.body), site) == ?{
        name = ex.name;
        path = ex.path;
        referrer = ex.referrer;
        utmSource = ex.utmSource;
        language = ex.language;
        timeZone = ex.timeZone;
      };
    });
  };
});
