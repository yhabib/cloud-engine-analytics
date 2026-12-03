import Array "mo:core/Array";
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
assert k1.limitKey == k2.limitKey;
assert k1.visitorKey != k2.visitorKey;
assert get([("X-Real-IP", "1.2.3.4")]).visitorKey.size() == 64;

// a client that changes its user agent on each call
var cv = RateLimit.empty();
var cs = RateLimit.empty();
var seen : [Text] = [];
func call(ip : Text, n : Nat) : Nat16 {
  let k = get([("X-Real-IP", ip), ("User-Agent", "agent-" # Nat.toText(n))]);
  for (x in seen.vals()) { if (ip == "1.1.1.1") assert x != k.visitorKey };
  if (ip == "1.1.1.1") seen := Array.concat(seen, [k.visitorKey]);
  let d = Beacon.limit(cv, cs, 7, k.limitKey, "shop", Beacon.visitorLimitPerMinute, Beacon.siteLimitPerMinute);
  cv := d.visitorWindow;
  cs := d.siteWindow;
  d.response.status_code;
};
for (n in Nat.range(0, Beacon.visitorLimitPerMinute)) { assert call("1.1.1.1", n) == 204 };
assert call("1.1.1.1", Beacon.visitorLimitPerMinute) == 429;
assert call("2.2.2.2", 0) == 204;
