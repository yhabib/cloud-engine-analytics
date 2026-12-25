import { suite; test } "mo:test";
import Beacon "../src/Beacon";
import RateLimit "../src/RateLimit";
import Http "../src/Http";
import Cors "fixtures/cors";

let sites = [{ id = "shop"; origins = ["https://example.com"] }];
let allowed = [("origin", "https://example.com")];

func count(r : Http.HttpResponse, name : Text, value : Text) : Nat {
  var n = 0;
  for ((k, v) in r.headers.vals()) { if (k == name and v == value) { n += 1 } };
  n;
};

func check(r : Http.HttpResponse) {
  for ((k, v) in Cors.headers.vals()) { assert count(r, k, v) == 1 };
};

func ask(method : Text, url : Text, headers : [(Text, Text)]) : Http.HttpResponse {
  Beacon.queryResponse(sites, RateLimit.empty(), 0, 1, { method; url; headers; body = "" });
};

suite("CORS headers", func() {
  test("every response helper carries each fixture header once", func() {
    for (r in [Http.upgrade(), Http.noContent(), Http.notFound(), Http.forbidden(), Http.badRequest(), Http.tooManyRequests()].vals()) { check(r) };
  });

  test("the content-type headers stay", func() {
    assert Http.header(Http.notFound().headers, "content-type") == ?"text/plain";
    assert Http.header(Http.tooManyRequests().headers, "content-type") == ?"text/plain";
  });

  test("every response of Beacon.queryResponse carries them", func() {
    let notEvent = ask("GET", "/e?site=shop", allowed);
    assert notEvent.status_code == 404;
    check(notEvent);
    let unknownSite = ask("POST", "/e?site=nope", allowed);
    assert unknownSite.status_code == 403;
    check(unknownSite);
    let badOrigin = ask("POST", "/e?site=shop", [("origin", "https://evil.com")]);
    assert badOrigin.status_code == 403;
    check(badOrigin);
    let good = ask("POST", "/e?site=shop", allowed);
    assert good.status_code == 200;
    assert good.upgrade == ?true;
    check(good);
  });
});
