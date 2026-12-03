import Owners "../src/Owners";
import Principal "mo:core/Principal";

let a = Principal.fromText("aaaaa-aa");
let b = Principal.fromText("knmfz-ltpgk-nteny-qjrgt-cxdg5-7e6gr-wyrtk-phtux-jddu4-2svwx-cae");
let c = Principal.fromText("ryjl3-tyaaa-aaaaa-aaaba-cai");
let anon = Principal.fromText("2vxsx-fae");

// normalize
assert Owners.normalize([]) == [];
assert Owners.normalize([a, b, a, c, b]) == [a, b, c];
assert Owners.normalize([c, b, a]) == [c, b, a];
assert Owners.normalize([anon, a, anon, b]) == [a, b];
assert Owners.normalize([anon]) == [];

// isOwner
assert Owners.isOwner([a, b], a);
assert Owners.isOwner([a, b], b);
assert not Owners.isOwner([a, b], c);
assert not Owners.isOwner([], a);

// add
assert Owners.add([a], b) == #ok([a, b]);
assert Owners.add([a, b], a) == #ok([a, b]);
assert Owners.add([a], anon) == #err "invalid owner";

// remove
assert Owners.remove([a, b, c], b) == #ok([a, c]);
assert Owners.remove([a, b], c) == #ok([a, b]);
assert Owners.remove([a], a) == #err "cannot remove the last owner";
assert Owners.remove([a, b], a) == #ok([b]);
