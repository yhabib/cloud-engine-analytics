import Blob "mo:core/Blob";
import Char "mo:core/Char";
import Nat8 "mo:core/Nat8";
import Nat32 "mo:core/Nat32";
import Text "mo:core/Text";
import Array "mo:core/Array";
import Geo "../src/Geo";
import Fixtures "fixtures/geo";

func hexVal(c : Char) : Nat8 {
  let n = c.toNat32();
  Nat8.fromNat(Nat32.toNat(if (n >= 97) n - 87 else n - 48));
};
let chars = Array.fromIter<Char>(Fixtures.table.chars());
let bytes = Blob.fromArray(Array.tabulate<Nat8>(chars.size() / 2, func(i) = hexVal(chars[2 * i]) * 16 + hexVal(chars[2 * i + 1])));
assert bytes.size() == 92;

switch (Geo.fromBytes("2026-12", bytes)) {
  case null assert false;
  case (?t) {
    let i = Geo.info(t);
    assert i.version == "2026-12" and i.ipv4Records == 5 and i.ipv6Records == 5 and i.bytes == 80;
    for ((ip, want) in Fixtures.lookups.vals()) {
      assert Geo.country(t, ip) == want;
    };
  };
};
