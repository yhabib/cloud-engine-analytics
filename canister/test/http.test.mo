import { suite; test } "mo:test";
import Http "../src/Http";
import Text "mo:core/Text";

suite("Http", func() {
  test("only a POST to /e, with an optional query or fragment, is an event post", func() {
    assert Http.isEventPost("POST", "/e");
    assert Http.isEventPost("POST", "/e?v=1");
    assert Http.isEventPost("POST", "/e#x");
    assert not Http.isEventPost("GET", "/e");
    assert not Http.isEventPost("post", "/e");
    assert not Http.isEventPost("POST", "/e/");
    assert not Http.isEventPost("POST", "/");
    assert not Http.isEventPost("POST", "/events");
  });

  test("upgrade asks the gateway to upgrade the call with an empty body", func() {
    let u = Http.upgrade();
    assert u.status_code == 200;
    assert u.headers == Http.corsHeaders;
    assert u.body.size() == 0;
    assert u.upgrade == ?true;
  });

  test("noContent is an empty 204 without upgrade", func() {
    let n = Http.noContent();
    assert n.status_code == 204;
    assert n.headers == Http.corsHeaders;
    assert n.body.size() == 0;
    assert n.upgrade == null;
  });

  test("notFound is a plain text 404", func() {
    let f = Http.notFound();
    assert f.status_code == 404;
    assert f.headers == [("content-type", "text/plain"), ("access-control-allow-origin", "*")];
    assert f.body == Text.encodeUtf8("not found");
    assert f.upgrade == null;
  });

  test("forbidden is a plain text 403", func() {
    let fb = Http.forbidden();
    assert fb.status_code == 403;
    assert fb.headers == [("content-type", "text/plain"), ("access-control-allow-origin", "*")];
    assert fb.body == Text.encodeUtf8("forbidden");
    assert fb.upgrade == null;
  });

  test("tooManyRequests is a plain text 429", func() {
    let tm = Http.tooManyRequests();
    assert tm.status_code == 429;
    assert tm.headers == [("content-type", "text/plain"), ("access-control-allow-origin", "*")];
    assert tm.body == Text.encodeUtf8("too many requests");
    assert tm.upgrade == null;
  });

  test("header finds a header by name, ignoring case, and the first one wins", func() {
    let hs = [("Origin", "https://a.com"), ("X-Real-IP", "1.2.3.4"), ("origin", "https://b.com")];
    assert Http.header(hs, "Origin") == ?"https://a.com";
    assert Http.header(hs, "x-real-ip") == ?"1.2.3.4";
    assert Http.header(hs, "ORIGIN") == ?"https://a.com";
    assert Http.header(hs, "missing") == null;
    assert Http.header([], "Origin") == null;
  });

  test("queryParam reads the first value of a parameter before any fragment", func() {
    assert Http.queryParam("/e?site=abc", "site") == ?"abc";
    assert Http.queryParam("/e?x=1&site=abc&site=def", "site") == ?"abc";
    assert Http.queryParam("/e?site=abc#frag", "site") == ?"abc";
    assert Http.queryParam("/e#x?site=abc", "site") == null;
    assert Http.queryParam("/e?site=", "site") == ?"";
    assert Http.queryParam("/e?site", "site") == ?"";
    assert Http.queryParam("/e?sites=abc", "site") == null;
    assert Http.queryParam("/e", "site") == null;
    assert Http.queryParam("/e?site=a=b", "site") == ?"a=b";
  });

  test("badRequest is a plain text 400", func() {
    let br = Http.badRequest();
    assert br.status_code == 400;
    assert br.headers == [("content-type", "text/plain"), ("access-control-allow-origin", "*")];
    assert br.body == Text.encodeUtf8("bad request");
    assert br.upgrade == null;
  });
});
