import Viewers "../src/Viewers";
import Principal "mo:core/Principal";

let a = Principal.fromText("aaaaa-aa");
let b = Principal.fromText("knmfz-ltpgk-nteny-qjrgt-cxdg5-7e6gr-wyrtk-phtux-jddu4-2svwx-cae");
let c = Principal.fromText("ryjl3-tyaaa-aaaaa-aaaba-cai");
let anon = Principal.fromText("2vxsx-fae");

func ok(r : { #ok : Viewers.State; #err : Text }) : Viewers.State {
  switch (r) { case (#ok s) s; case (#err m) { assert false; [] } };
};

// empty, list
assert Viewers.empty() == [];
assert Viewers.list([], "x") == [];

// add: order, no duplicates, anonymous
let s1 = ok(Viewers.add([], "x", a));
assert s1 == [("x", [a])];
let s2 = ok(Viewers.add(s1, "x", b));
assert Viewers.list(s2, "x") == [a, b];
assert ok(Viewers.add(s2, "x", a)) == s2;
let s3 = ok(Viewers.add(s2, "y", c));
assert Viewers.list(s3, "x") == [a, b];
assert Viewers.list(s3, "y") == [c];
assert Viewers.add(s3, "x", anon) == #err "invalid viewer";

// isViewer is per site
assert Viewers.isViewer(s3, "x", a);
assert not Viewers.isViewer(s3, "y", a);
assert not Viewers.isViewer(s3, "z", c);
assert Viewers.isViewer(s3, "y", c);

// remove
assert Viewers.list(Viewers.remove(s3, "x", a), "x") == [b];
assert Viewers.remove(s3, "x", c) == s3;
assert Viewers.remove(s3, "z", a) == s3;
assert Viewers.remove([], "x", a) == [];
// entry dropped when empty
assert Viewers.remove(s1, "x", a) == [];
assert Viewers.remove(s3, "y", c) == s2;

// deleteSite touches only that site
assert Viewers.deleteSite(s3, "x") == [("y", [c])];
assert Viewers.deleteSite(s3, "z") == s3;

// readableIds
let sites = ["p", "q", "r", "s"];
let pub = ["p", "r"];
let v = [("q", [a]), ("r", [a]), ("gone", [a]), ("s", [b])];
assert Viewers.readableIds(sites, pub, v, c, true) == sites;
assert Viewers.readableIds(sites, pub, v, a, false) == ["p", "q", "r"];
assert Viewers.readableIds(sites, pub, v, b, false) == ["p", "r", "s"];
assert Viewers.readableIds(sites, pub, v, c, false) == ["p", "r"];
assert Viewers.readableIds(sites, pub, v, anon, false) == ["p", "r"];
assert Viewers.readableIds(["s", "q", "p"], [], v, a, false) == ["q"];
assert Viewers.readableIds(["s", "q", "p", "r"], pub, v, a, false) == ["q", "p", "r"];
