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
