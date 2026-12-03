import Beacon "../src/Beacon";
import RateLimit "../src/RateLimit";
import Sites "../src/Sites";

let site : Sites.Site = { id = "shop"; origins = ["https://example.com"] };
let sites = [site];
let url = "/e?site=shop";

func ok(u : Text, h : [(Text, Text)]) : Bool = switch (Beacon.siteFor(sites, u, h)) {
  case (?s) s.id == "shop";
  case null false;
};

assert ok(url, [("Origin", "https://example.com")]);
assert ok(url, [("origin", "HTTPS://Example.com/")]);
assert not ok("/e", [("origin", "https://example.com")]);
assert not ok("/e?site=nope", [("origin", "https://example.com")]);
assert not ok(url, []);
assert not ok(url, [("origin", "https://evil.com")]);

let noContent = 204 : Nat16;
let tooMany = 429 : Nat16;
let e = RateLimit.empty();

// visitor limit
var v = e;
var s = e;
for (_ in [1, 2, 3].vals()) {
  let d = Beacon.limit(v, s, 5, "k", "shop", 3, 100);
  assert d.response.status_code == noContent;
  v := d.visitorWindow;
  s := d.siteWindow;
};
let hit = Beacon.limit(v, s, 5, "k", "shop", 3, 100);
assert hit.response.status_code == tooMany;
// rejected beacon is not counted
assert RateLimit.count(hit.visitorWindow, "k") == 3;
assert RateLimit.count(hit.siteWindow, "shop") == 3;
// another visitor is still fine
let other = Beacon.limit(v, s, 5, "j", "shop", 3, 100);
assert other.response.status_code == noContent;
// next minute resets
let next = Beacon.limit(v, s, 6, "k", "shop", 3, 100);
assert next.response.status_code == noContent;
assert RateLimit.count(next.visitorWindow, "k") == 1;

// site limit across visitors
var sv = e;
var ss = e;
for (k in ["a", "b", "c"].vals()) {
  let d = Beacon.limit(sv, ss, 1, k, "shop", 10, 3);
  assert d.response.status_code == noContent;
  sv := d.visitorWindow;
  ss := d.siteWindow;
};
let sh = Beacon.limit(sv, ss, 1, "d", "shop", 10, 3);
assert sh.response.status_code == tooMany;
assert RateLimit.count(sh.visitorWindow, "d") == 0;
assert RateLimit.count(sh.siteWindow, "shop") == 3;
