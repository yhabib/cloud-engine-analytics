import { suite; test } "mo:test";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Beacon "../src/Beacon";
import RateLimit "../src/RateLimit";
import Engagement "../src/Engagement";
import Event "../src/Event";
import Store "../src/Store";
import Types "../src/Types";
import Fixtures "fixtures/engagement";

let site = { id = "shop"; origins = ["https://example.com"] };
let dayNs : Int = 86_400_000_000_000;

func body(e : Text, d : Text) : Blob = Text.encodeUtf8("n=engagement&p=%2Fa&e=" # e # "&d=" # d);
func ok(b : Blob) : Bool = Event.parseEngagement(b, site) != null;

func hit(path : Text) : Types.Hit = {
  name = Types.pageview; path; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};
func view(s : Store.State, siteId : Text, day : Nat, path : Text) : Store.State =
  Store.recordCounted(s, siteId, "v", day * dayNs + 1_000, hit(path), Store.maxVisitorsPerDay).0;

suite("Engagement beacon fixtures", func() {
  test("there are at least five accepted and five invalid examples", func() {
    assert Fixtures.examples.size() >= 5 and Fixtures.invalid.size() >= 5;
  });
  for (ex in Fixtures.examples.vals()) {
    test(ex.title, func() {
      assert Beacon.queryResponse([site], RateLimit.empty(), 0, 1, { method = "POST"; url = ex.url; headers = [("origin", ex.origin)]; body = Text.encodeUtf8(ex.body) }).upgrade == ?true;
      assert Event.isEngagement(Text.encodeUtf8(ex.body));
      switch (Event.parseEngagement(Text.encodeUtf8(ex.body), site)) {
        case (?e) {
          assert e.path == ex.path;
          assert Nat.toText(e.seconds) == ex.seconds and Nat.toText(e.depth) == ex.depth;
          assert (if (e.first) "true" else "false") == ex.first;
        };
        case null assert false;
      };
    });
  };
  for (ex in Fixtures.invalid.vals()) {
    test("invalid: " # ex.title, func() {
      assert Event.parseEngagement(Text.encodeUtf8(ex.body), site) == null;
    });
  };
});

suite("Engagement parsing", func() {
  test("value limits", func() {
    assert ok(body("0", "0")) and ok(body("3600", "100"));
    assert not ok(body("3601", "0")) and not ok(body("0", "101"));
    assert not ok(body("-1", "0")) and not ok(body("1.5", "0")) and not ok(body("0", "-1")) and not ok(body("0", "1.5"));
    assert not ok(body("%205", "0")) and not ok(body("5", "%205")) and not ok(body("5+", "0"));
    assert not ok(body("1_0", "0"));
    assert not ok(body("abc", "0")) and not ok(body("", "0")) and not ok(body("0", ""));
    assert not ok(Text.encodeUtf8("n=engagement&p=%2Fa&d=1")) and not ok(Text.encodeUtf8("n=engagement&p=%2Fa&e=1"));
  });
  test("only the name engagement is an engagement beacon", func() {
    assert Event.isEngagement(Text.encodeUtf8("n=+engagement+&e=1&d=1"));
    assert not Event.isEngagement(Text.encodeUtf8("n=pageview&p=%2F"));
    assert not Event.isEngagement(Text.encodeUtf8("p=%2F"));
    assert not Event.isEngagement(Text.encodeUtf8("n=Engagement"));
    assert not Event.isEngagement(Text.encodeUtf8("n=engagement&p=%zz"));
    assert Event.parseEngagement(Text.encodeUtf8("n=signup&e=1&d=1"), site) == null;
  });
});

suite("Engagement storage", func() {
  test("add sums seconds and depth and counts only first", func() {
    var s = Engagement.empty();
    s := Engagement.add(s, "a", 10, "/x", 10, 40, true);
    s := Engagement.add(s, "a", 10, "/x", 5, 20, false);
    s := Engagement.add(s, "a", 10, "/x", 1, 0, true);
    let r = Engagement.rows(s, "a", 10, 10, ["/x"]);
    assert r.size() == 1;
    assert r[0].key == "/x" and r[0].seconds == 16 and r[0].depth == 60 and r[0].count == 2;
  });
  test("rows: given keys in their order, summed over the range", func() {
    var s = Engagement.empty();
    s := Engagement.add(s, "a", 9, "/x", 100, 100, true);
    s := Engagement.add(s, "a", 10, "/x", 1, 2, true);
    s := Engagement.add(s, "a", 11, "/x", 3, 4, true);
    s := Engagement.add(s, "a", 11, "/y", 7, 8, true);
    s := Engagement.add(s, "a", 12, "/x", 100, 100, true);
    s := Engagement.add(s, "a", 10, "/z", 5, 5, true);
    s := Engagement.add(s, "b", 10, "/x", 50, 50, true);
    let r = Engagement.rows(s, "a", 10, 11, ["/y", "/missing", "/x"]);
    assert r.size() == 2;
    assert r[0].key == "/y" and r[0].seconds == 7 and r[0].depth == 8 and r[0].count == 1;
    assert r[1].key == "/x" and r[1].seconds == 4 and r[1].depth == 6 and r[1].count == 2;
    assert Engagement.rows(s, "a", 10, 11, []).size() == 0;
    assert Engagement.rows(s, "none", 10, 11, ["/x"]).size() == 0;
    assert Engagement.rows(s, "a", 11, 10, ["/x"]).size() == 0;
    assert Engagement.rows(s, "a", 13, 20, ["/x"]).size() == 0;
  });
  test("prune drops days older than 396 days and empty sites", func() {
    var s = Engagement.add(Engagement.empty(), "a", 10, "/x", 1, 1, true);
    s := Engagement.add(s, "a", 11, "/x", 1, 1, true);
    s := Engagement.add(s, "b", 10, "/x", 1, 1, true);
    let keep = Engagement.prune(s, 10 + Store.retentionDays - 1);
    assert Engagement.rows(keep, "a", 0, 1000, ["/x"]).size() == 1 and Engagement.rows(keep, "b", 0, 1000, ["/x"]).size() == 1;
    let p = Engagement.prune(s, 10 + Store.retentionDays);
    assert Engagement.rows(p, "a", 0, 1000, ["/x"])[0].count == 1;
    assert Engagement.rows(p, "b", 0, 1000, ["/x"]).size() == 0;
    assert PureMap.size(p) == 1;
    assert PureMap.size(Engagement.prune(s, 11 + Store.retentionDays)) == 0;
  });
  test("deleteSite keeps other sites", func() {
    var s = Engagement.add(Engagement.empty(), "a", 10, "/x", 1, 1, true);
    s := Engagement.add(s, "b", 10, "/x", 1, 1, true);
    s := Engagement.deleteSite(s, "a");
    assert Engagement.rows(s, "a", 0, 100, ["/x"]).size() == 0;
    assert Engagement.rows(s, "b", 0, 100, ["/x"]).size() == 1;
  });
});

suite("Store.hasPath", func() {
  test("true only for a key recorded today on that site and day", func() {
    let s = view(Store.empty(), "a", 100, "/p");
    assert Store.hasPath(s, "a", 100, "/p");
    assert not Store.hasPath(s, "a", 100, "/other");
    assert not Store.hasPath(s, "b", 100, "/p");
    assert not Store.hasPath(s, "a", 99, "/p");
    assert not Store.hasPath(Store.empty(), "a", 100, "/p");
  });
});
