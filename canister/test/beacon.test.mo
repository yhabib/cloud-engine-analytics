import Blob "mo:core/Blob";
import Nat "mo:core/Nat";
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

// keys
let ksalt = Blob.fromArray([1, 2, 3, 4]);
func keysOf(h : [(Text, Text)]) : ?Beacon.Keys = Beacon.keys(ksalt, h, "shop");
func get(h : [(Text, Text)]) : Beacon.Keys = switch (keysOf(h)) {
  case (?k) k;
  case null { assert false; { limitKey = ""; visitorKey = "" } };
};
assert keysOf([]) == null;
assert keysOf([("User-Agent", "a")]) == null;
assert keysOf([("X-Real-IP", "")]) == null;
assert keysOf([("X-Real-IP", "1.2.3.4")]) != null;
assert keysOf([("x-real-ip", "1.2.3.4")]) != null;
assert keysOf([("X-REAL-IP", "1.2.3.4")]) != null;
let k1 = get([("X-Real-IP", "1.2.3.4"), ("User-Agent", "a")]);
let k2 = get([("X-Real-IP", "1.2.3.4"), ("User-Agent", "b")]);
assert k1.limitKey != k2.limitKey;
assert k1.visitorKey != k2.visitorKey;
assert get([("X-Real-IP", "1.2.3.4")]).visitorKey.size() == 64;
assert k1.limitKey == k1.visitorKey;
let ka = Beacon.keys(ksalt, [("X-Real-IP", "1.2.3.4"), ("User-Agent", "a")], "shop");
let kb = Beacon.keys(ksalt, [("X-Real-IP", "1.2.3.4"), ("User-Agent", "a")], "blog");
let ka2 = Beacon.keys(ksalt, [("X-Real-IP", "1.2.3.4"), ("User-Agent", "a")], "shop");
switch (ka, kb, ka2) {
  case (?x, ?y, ?z) { assert x.limitKey != y.limitKey; assert x.limitKey == z.limitKey };
  case _ { assert false };
};

// per IP, User-Agent and site limit with the real limits
let vMax = Beacon.visitorLimitPerMinute;
let sMax = Beacon.siteLimitPerMinute;
var rv = RateLimit.empty();
var rs = RateLimit.empty();
func hitKey(ip : Text, ua : Text, siteId : Text, siteMax : Nat) : Nat16 {
  let ?k = Beacon.keys(ksalt, [("X-Real-IP", ip), ("User-Agent", ua)], siteId) else { assert false; return 0 };
  let d = Beacon.limit(rv, rs, 7, k.limitKey, siteId, vMax, siteMax);
  rv := d.visitorWindow;
  rs := d.siteWindow;
  d.response.status_code;
};
// (a)
for (_ in Nat.range(0, vMax)) { assert hitKey("1.1.1.1", "a", "shop", sMax) == noContent };
assert hitKey("1.1.1.1", "a", "shop", sMax) == tooMany;
// (b) another User-Agent
assert hitKey("1.1.1.1", "b", "shop", sMax) == noContent;
// (c) another site
assert hitKey("1.1.1.1", "a", "blog", sMax) == noContent;

// (d) many User-Agents from one IP are stopped by the site quota
rv := RateLimit.empty();
rs := RateLimit.empty();
for (n in Nat.range(0, 3)) { assert hitKey("2.2.2.2", "agent-" # Nat.toText(n), "shop", 3) == noContent };
assert hitKey("2.2.2.2", "agent-3", "shop", 3) == tooMany;
