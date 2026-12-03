import Http "../src/Http";
import Text "mo:core/Text";

assert Http.isEventPost("POST", "/e");
assert Http.isEventPost("POST", "/e?v=1");
assert Http.isEventPost("POST", "/e#x");
assert not Http.isEventPost("GET", "/e");
assert not Http.isEventPost("post", "/e");
assert not Http.isEventPost("POST", "/e/");
assert not Http.isEventPost("POST", "/");
assert not Http.isEventPost("POST", "/events");

let u = Http.upgrade();
assert u.status_code == 200;
assert u.headers.size() == 0;
assert u.body.size() == 0;
assert u.upgrade == ?true;

let n = Http.noContent();
assert n.status_code == 204;
assert n.headers.size() == 0;
assert n.body.size() == 0;
assert n.upgrade == null;

let f = Http.notFound();
assert f.status_code == 404;
assert f.headers == [("content-type", "text/plain")];
assert f.body == Text.encodeUtf8("not found");
assert f.upgrade == null;

let fb = Http.forbidden();
assert fb.status_code == 403;
assert fb.headers == [("content-type", "text/plain")];
assert fb.body == Text.encodeUtf8("forbidden");
assert fb.upgrade == null;

let tm = Http.tooManyRequests();
assert tm.status_code == 429;
assert tm.headers == [("content-type", "text/plain")];
assert tm.body == Text.encodeUtf8("too many requests");
assert tm.upgrade == null;

let hs = [("Origin", "https://a.com"), ("X-Real-IP", "1.2.3.4"), ("origin", "https://b.com")];
assert Http.header(hs, "Origin") == ?"https://a.com";
assert Http.header(hs, "x-real-ip") == ?"1.2.3.4";
assert Http.header(hs, "ORIGIN") == ?"https://a.com";
assert Http.header(hs, "missing") == null;
assert Http.header([], "Origin") == null;

assert Http.queryParam("/e?site=abc", "site") == ?"abc";
assert Http.queryParam("/e?x=1&site=abc&site=def", "site") == ?"abc";
assert Http.queryParam("/e?site=abc#frag", "site") == ?"abc";
assert Http.queryParam("/e#x?site=abc", "site") == null;
assert Http.queryParam("/e?site=", "site") == ?"";
assert Http.queryParam("/e?site", "site") == ?"";
assert Http.queryParam("/e?sites=abc", "site") == null;
assert Http.queryParam("/e", "site") == null;
assert Http.queryParam("/e?site=a=b", "site") == ?"a=b";

let br = Http.badRequest();
assert br.status_code == 400;
assert br.headers == [("content-type", "text/plain")];
assert br.body == Text.encodeUtf8("bad request");
assert br.upgrade == null;
