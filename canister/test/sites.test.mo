import Sites "../src/Sites";

let o = ["https://a.com"];
let id64 = "abcdefghijabcdefghijabcdefghijabcdefghijabcdefghijabcdefghij0123";
let id65 = id64 # "4";
assert id64.size() == 64;

// ids
assert Sites.make("a", o) == #ok { id = "a"; origins = o };
assert Sites.make("my-site-1", o) == #ok { id = "my-site-1"; origins = o };
assert Sites.make(id64, o) == #ok { id = id64; origins = o };
assert Sites.make("", o) == #err "invalid site id";
assert Sites.make(id65, o) == #err "invalid site id";
assert Sites.make("Abc", o) == #err "invalid site id";
assert Sites.make("a_b", o) == #err "invalid site id";
assert Sites.make("a b", o) == #err "invalid site id";

// normalizeOrigin
assert Sites.normalizeOrigin("https://example.com") == ?"https://example.com";
assert Sites.normalizeOrigin("HTTPS://Example.COM") == ?"https://example.com";
assert Sites.normalizeOrigin("https://example.com/") == ?"https://example.com";
assert Sites.normalizeOrigin("http://example.com") == ?"http://example.com";
assert Sites.normalizeOrigin("http://localhost:8080") == ?"http://localhost:8080";
assert Sites.normalizeOrigin("https://example.com//") == null;
assert Sites.normalizeOrigin("https://example.com/path") == null;
assert Sites.normalizeOrigin("https://example.com/?q=1") == null;
assert Sites.normalizeOrigin("https://example.com?q=1") == null;
assert Sites.normalizeOrigin("https://example.com#top") == null;
assert Sites.normalizeOrigin("example.com") == null;
assert Sites.normalizeOrigin("") == null;
assert Sites.normalizeOrigin("https://") == null;
assert Sites.normalizeOrigin("https:///") == null;
assert Sites.normalizeOrigin("ftp://example.com") == null;

// make errors and de-duplication
assert Sites.make("a", []) == #err "a site needs at least one origin";
assert Sites.make("a", ["https://a.com", "nope"]) == #err "invalid origin: nope";
assert Sites.make("a", ["https://a.com/x", "bad"]) == #err "invalid origin: https://a.com/x";
assert Sites.make("A", []) == #err "invalid site id";
assert Sites.make("a", ["https://B.com/", "https://a.com", "https://b.com", "HTTPS://A.COM/"])
  == #ok { id = "a"; origins = ["https://b.com", "https://a.com"] };

let s1 = { id = "one"; origins = ["https://one.com"] };
let s2 = { id = "two"; origins = ["https://two.com"] };
let s3 = { id = "three"; origins = ["https://three.com"] };

// put
assert Sites.put([], s1) == [s1];
assert Sites.put([s1], s2) == [s1, s2];
let s1b = { id = "one"; origins = ["https://other.com"] };
assert Sites.put([s1, s2, s3], s1b) == [s1b, s2, s3];
assert Sites.put([s1, s2, s3], { id = "two"; origins = ["https://x.com"] }) == [s1, { id = "two"; origins = ["https://x.com"] }, s3];

// remove
assert Sites.remove([s1, s2, s3], "two") == [s1, s3];
assert Sites.remove([s1, s2, s3], "nope") == [s1, s2, s3];
assert Sites.remove([], "one") == [];

// find
assert Sites.find([s1, s2], "two") == ?s2;
assert Sites.find([s1, s2], "nope") == null;
assert Sites.find([], "one") == null;

// allows
let site = { id = "a"; origins = ["https://example.com", "http://localhost:3000"] };
assert Sites.allows(site, "https://example.com");
assert Sites.allows(site, "HTTPS://Example.com/");
assert Sites.allows(site, "http://localhost:3000");
assert not Sites.allows(site, "https://other.com");
assert not Sites.allows(site, "http://example.com");
assert not Sites.allows(site, "");
assert not Sites.allows(site, "https://example.com/path");

// setPublic and isPublic
assert Sites.setPublic([], "a", true) == ["a"];
assert Sites.setPublic(["a"], "a", true) == ["a"];
assert Sites.setPublic(["a"], "b", true) == ["a", "b"];
assert Sites.setPublic(["a", "b"], "a", false) == ["b"];
assert Sites.setPublic(["a"], "x", false) == ["a"];
assert Sites.setPublic([], "a", false) == [];
assert Sites.isPublic(["a", "b"], "b");
assert not Sites.isPublic(["a"], "b");
assert not Sites.isPublic([], "a");

// publicIds
let sa = { id = "a"; origins = o };
let sb = { id = "b"; origins = o };
let sc = { id = "c"; origins = o };
assert Sites.publicIds([], []) == [];
assert Sites.publicIds([sa, sb], []) == [];
assert Sites.publicIds([sa, sb], ["b"]) == ["b"];
assert Sites.publicIds([sc, sa, sb], ["c", "a", "b"]) == ["a", "b", "c"];
assert Sites.publicIds([sa], ["a", "ghost"]) == ["a"];
assert Sites.publicIds([sa, sa], ["a"]) == ["a"];
assert Sites.publicIds([sa, sb], Sites.setPublic(["a", "b"], "a", false)) == ["b"];

// canRead
let rs : [Sites.Site] = [{ id = "priv"; origins = o }, { id = "pub"; origins = o }];
assert Sites.canRead(rs, ["pub"], "priv", true);
assert not Sites.canRead(rs, ["pub"], "priv", false);
assert Sites.canRead(rs, ["pub"], "pub", false);
assert not Sites.canRead(rs, ["pub"], "nope", false);
assert not Sites.canRead(rs, ["pub"], "nope", true);
assert not Sites.canRead(rs, ["pub", "nope"], "nope", false);
