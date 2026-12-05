import PathPatterns "../src/PathPatterns";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";

func rep(c : Text, n : Nat) : Text { Text.join(Array.tabulate<Text>(n, func _ { c }).vals(), "") };

assert PathPatterns.maxPatterns == 50;

// isValid
assert PathPatterns.isValid("/proposal/:id");
assert PathPatterns.isValid("/user/:principal/posts/:post");
assert PathPatterns.isValid("/:id");
assert PathPatterns.isValid("/a_b/:A_9");
assert PathPatterns.isValid("/a:b/:id");
assert not PathPatterns.isValid("/proposal/123");
assert not PathPatterns.isValid("/proposal/:id/");
assert not PathPatterns.isValid("proposal/:id");
assert not PathPatterns.isValid("/a//:id");
assert not PathPatterns.isValid("/:");
assert not PathPatterns.isValid("/a/:id-x");
assert not PathPatterns.isValid("/");
assert not PathPatterns.isValid("");
assert not PathPatterns.isValid("/a?b/:id");
assert not PathPatterns.isValid("/a b/:id");
assert not PathPatterns.isValid("/a,b/:id");
assert not PathPatterns.isValid("/a#b/:id");
assert PathPatterns.isValid("/:" # rep("x", 32));
assert not PathPatterns.isValid("/:" # rep("x", 33));
assert PathPatterns.isValid("/" # rep("a", 195) # "/:id"); // 200 characters
assert not PathPatterns.isValid("/" # rep("a", 196) # "/:id"); // 201 characters

// normalize
assert PathPatterns.normalize([]) == #ok([]);
assert PathPatterns.normalize(["/a/:id", "/b/:id"]) == #ok(["/a/:id", "/b/:id"]);
assert PathPatterns.normalize(["/a/:id", "/b/:id", "/a/:id"]) == #ok(["/a/:id", "/b/:id"]);
assert PathPatterns.normalize(["/a/:id", "/a/1"]) == #err "invalid path pattern: /a/1";
assert PathPatterns.normalize(["/x", "/y"]) == #err "invalid path pattern: /x";
func many(n : Nat) : [Text] { Array.tabulate<Text>(n, func i { "/p" # Nat.toText(i) # "/:id" }) };
assert PathPatterns.normalize(many(50)) == #ok(many(50));
assert PathPatterns.normalize(many(51)) == #err "too many path patterns";
assert PathPatterns.normalize(Array.concat(many(50), many(50))) == #ok(many(50));

// apply
assert PathPatterns.apply(["/proposal/:id"], "/proposal/123") == "/proposal/:id";
assert PathPatterns.apply(["/a/:x", "/a/:y"], "/a/1") == "/a/:x";
assert PathPatterns.apply(["/a/:x", "/:y/b"], "/a/b") == "/a/:x";
assert PathPatterns.apply(["/proposal/:id"], "/proposal/123/") == "/proposal/:id";
assert PathPatterns.apply(["/proposal/:id"], "/proposals") == "/proposals";
assert PathPatterns.apply(["/proposal/:id"], "/proposals/") == "/proposals/";
assert PathPatterns.apply(["/proposal/:id"], "/proposal/1/2") == "/proposal/1/2";
assert PathPatterns.apply(["/proposal/:id"], "/proposal") == "/proposal";
assert PathPatterns.apply(["/:id"], "/") == "/";
assert PathPatterns.apply([], "/x") == "/x";
assert PathPatterns.apply(["/p/:id"], "/P/1") == "/P/1";
assert PathPatterns.apply(["/p/:id"], "/p/:id") == "/p/:id";
assert PathPatterns.apply(["/p/:id"], "/p//") == "/p//";
