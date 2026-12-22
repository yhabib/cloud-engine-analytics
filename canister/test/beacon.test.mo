import { suite; test } "mo:test";
import Blob "mo:core/Blob";
import Nat "mo:core/Nat";
import Array "mo:core/Array";
import Beacon "../src/Beacon";
import Event "../src/Event";
import Http "../src/Http";
import RateLimit "../src/RateLimit";
import Sites "../src/Sites";

let site : Sites.Site = { id = "shop"; origins = ["https://example.com"] };
let sites = [site];
let url = "/e?site=shop";

func ok(u : Text, h : [(Text, Text)]) : Bool = switch (Beacon.siteFor(sites, u, h)) {
  case (?s) s.id == "shop";
  case null false;
};

let noContent = 204 : Nat16;
let tooMany = 429 : Nat16;
let e = RateLimit.empty();

/// The query answer in minute 5, with a site limit of 1.
func ask(method : Text, requestUrl : Text, headers : [(Text, Text)], size : Nat, window : RateLimit.Window) : Http.HttpResponse {
  let body = Array.toBlob(Array.repeat<Nat8>(0, size));
  let response = Beacon.queryResponse(sites, window, 5, 1, { method; url = requestUrl; headers; body });
  // the gateway shows an error that is not in this list as 503
  assert response.upgrade == ?true or Array.any<Http.HttpResponse>(Beacon.queryErrors(), func r = r == response);
  response;
};

let ksalt = Blob.fromArray([1, 2, 3, 4]);
func keysOf(h : [(Text, Text)]) : ?Beacon.Keys = Beacon.keys(ksalt, h, "shop");
func get(h : [(Text, Text)]) : Beacon.Keys = switch (keysOf(h)) {
  case (?k) k;
  case null { assert false; { limitKey = ""; visitorKey = "" } };
};
let k1 = get([("X-Real-IP", "1.2.3.4"), ("User-Agent", "a")]);
let k2 = get([("X-Real-IP", "1.2.3.4"), ("User-Agent", "b")]);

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

suite("Beacon", func() {
  test("a beacon is accepted only from an allowed origin of a known site", func() {
    assert ok(url, [("Origin", "https://example.com")]);
    assert ok(url, [("origin", "HTTPS://Example.com/")]);
    assert not ok("/e", [("origin", "https://example.com")]);
    assert not ok("/e?site=nope", [("origin", "https://example.com")]);
    assert not ok(url, []);
    assert not ok(url, [("origin", "https://evil.com")]);
  });

  test("the query upgrades event posts from allowed origins", func() {
    for (headers in [[("Origin", "https://example.com")], [("origin", "HTTPS://Example.com/")]].vals()) {
      let response = ask("POST", url, headers, 0, e);
      assert response.status_code == 200;
      assert response.upgrade == ?true;
    };
  });

  test("the query rejects event posts with a missing or invalid site or origin", func() {
    let allowedOrigin = [("Origin", "https://example.com")];
    for ((requestUrl, headers) in [
      ("/e?site=nope", allowedOrigin),
      ("/e", allowedOrigin),
      (url, [("Origin", "https://evil.com")]),
      (url, []),
    ].vals()) {
      let response = ask("POST", requestUrl, headers, 0, e);
      assert response.status_code == 403;
      assert response.upgrade == null;
    };
  });

  test("the query returns not found for other methods and paths", func() {
    for ((method, requestUrl) in [("GET", url), ("POST", "/other")].vals()) {
      let response = ask(method, requestUrl, [("Origin", "https://example.com")], 0, e);
      assert response.status_code == 404;
      assert response.upgrade == null;
    };
  });

  test("the query rejects a body that is too large and a full site window", func() {
    let allowed = [("Origin", "https://example.com")];
    assert ask("POST", url, allowed, Event.maxBody, e).upgrade == ?true;
    assert ask("POST", url, allowed, Event.maxBody + 1, e).status_code == 400;
    let full = RateLimit.increment(RateLimit.roll(e, 5), "shop");
    assert ask("POST", url, allowed, 0, full).status_code == tooMany;
    // the window of an earlier minute does not count
    assert ask("POST", url, allowed, 0, RateLimit.increment(RateLimit.roll(e, 4), "shop")).upgrade == ?true;
  });

  test("the visitor limit rejects a beacon, does not count it, and resets next minute", func() {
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
  });

  test("the site limit rejects a beacon across visitors without counting it", func() {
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
  });

  test("keys need a non-empty X-Real-IP header, whatever its case", func() {
    assert keysOf([]) == null;
    assert keysOf([("User-Agent", "a")]) == null;
    assert keysOf([("X-Real-IP", "")]) == null;
    assert keysOf([("X-Real-IP", "1.2.3.4")]) != null;
    assert keysOf([("x-real-ip", "1.2.3.4")]) != null;
    assert keysOf([("X-REAL-IP", "1.2.3.4")]) != null;
  });

  test("keys differ per User-Agent and the visitor key is a 64 character hash", func() {
    assert k1.limitKey != k2.limitKey;
    assert k1.visitorKey != k2.visitorKey;
    assert get([("X-Real-IP", "1.2.3.4")]).visitorKey.size() == 64;
    assert k1.limitKey == k1.visitorKey;
  });

  test("keys differ per site and are stable for the same input", func() {
    let ka = Beacon.keys(ksalt, [("X-Real-IP", "1.2.3.4"), ("User-Agent", "a")], "shop");
    let kb = Beacon.keys(ksalt, [("X-Real-IP", "1.2.3.4"), ("User-Agent", "a")], "blog");
    let ka2 = Beacon.keys(ksalt, [("X-Real-IP", "1.2.3.4"), ("User-Agent", "a")], "shop");
    switch (ka, kb, ka2) {
      case (?x, ?y, ?z) { assert x.limitKey != y.limitKey; assert x.limitKey == z.limitKey };
      case _ { assert false };
    };
  });

  test("the real limits stop one IP and User-Agent, but not another User-Agent or site", func() {
    // (a)
    for (_ in Nat.range(0, vMax)) { assert hitKey("1.1.1.1", "a", "shop", sMax) == noContent };
    assert hitKey("1.1.1.1", "a", "shop", sMax) == tooMany;
    // (b) another User-Agent
    assert hitKey("1.1.1.1", "b", "shop", sMax) == noContent;
    // (c) another site
    assert hitKey("1.1.1.1", "a", "blog", sMax) == noContent;
  });

  test("many User-Agents from one IP are stopped by the site quota", func() {
    rv := RateLimit.empty();
    rs := RateLimit.empty();
    for (n in Nat.range(0, 3)) { assert hitKey("2.2.2.2", "agent-" # Nat.toText(n), "shop", 3) == noContent };
    assert hitKey("2.2.2.2", "agent-3", "shop", 3) == tooMany;
  });

  let goodHeaders = [("Origin", "https://example.com"), ("X-Real-IP", "1.2.3.4")];
  func req(method : Text, u : Text, headers : [(Text, Text)], size : Nat) : Http.HttpUpdateRequest = {
    method; url = u; headers; body = Blob.fromArray(Array.tabulate<Nat8>(size, func _ = 65));
  };
  func admits(r : Http.HttpUpdateRequest) : Bool = Beacon.admits(sites, e, 7, sMax, r);

  test("admits accepts a valid event post", func() {
    assert admits(req("POST", url, goodHeaders, 20));
    assert admits(req("POST", url, goodHeaders, Event.maxBody));
  });

  test("admits refuses other methods and paths, unknown sites and bad origins", func() {
    assert not admits(req("GET", url, goodHeaders, 0));
    assert not admits(req("POST", "/x?site=shop", goodHeaders, 0));
    assert not admits(req("POST", "/e?site=nope", goodHeaders, 0));
    assert not admits(req("POST", "/e", goodHeaders, 0));
    assert not admits(req("POST", url, [("X-Real-IP", "1.2.3.4")], 0));
    assert not admits(req("POST", url, [("Origin", "https://evil.com"), ("X-Real-IP", "1.2.3.4")], 0));
  });

  test("admits refuses a body over 2048 bytes", func() {
    assert Event.maxBody == 2048;
    assert admits(req("POST", url, goodHeaders, 2048));
    assert not admits(req("POST", url, goodHeaders, 2049));
  });

  test("admits refuses a missing or empty x-real-ip", func() {
    assert not admits(req("POST", url, [("Origin", "https://example.com")], 0));
    assert not admits(req("POST", url, [("Origin", "https://example.com"), ("x-real-ip", "")], 0));
  });

  test("admits refuses when the site window of the minute is full", func() {
    var w = RateLimit.roll(e, 7);
    for (_ in Nat.range(0, sMax - 1)) w := RateLimit.increment(w, "shop");
    assert Beacon.admits(sites, w, 7, sMax, req("POST", url, goodHeaders, 0));
    w := RateLimit.increment(w, "shop");
    assert not Beacon.admits(sites, w, 7, sMax, req("POST", url, goodHeaders, 0));
    // a window of another minute does not count
    assert Beacon.admits(sites, w, 8, sMax, req("POST", url, goodHeaders, 0));
  });
});
