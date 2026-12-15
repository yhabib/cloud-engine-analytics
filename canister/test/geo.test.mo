import Blob "mo:core/Blob";
import Array "mo:core/Array";
import Nat8 "mo:core/Nat8";
import Text "mo:core/Text";
import Geo "../src/Geo";

func be(v : Nat, len : Nat) : [Nat8] = Array.tabulate<Nat8>(len, func(i) = Nat8.fromNat((v / (256 ** (len - 1 - i))) % 256));
func cc(c : Text) : [Nat8] = Blob.toArray(Text.encodeUtf8(c));
func v4rec(start : Nat, c : Text) : [Nat8] = Array.concat(be(start, 4), cc(c));
func v6rec(start : Nat, c : Text) : [Nat8] = Array.concat(be(start, 8), cc(c));
func stream(magic : Text, n4 : Nat, n6 : Nat, recs : [[Nat8]]) : Blob {
  var a : [Nat8] = Array.concat(cc(magic), Array.concat(be(n4, 4), be(n6, 4)));
  for (r in recs.vals()) { a := Array.concat(a, r) };
  Blob.fromArray(a);
};
func good(n4 : Nat, n6 : Nat, recs : [[Nat8]]) : Blob = stream("GEO1", n4, n6, recs);
func table(recs4 : [[Nat8]], recs6 : [[Nat8]]) : Geo.Table {
  switch (Geo.fromBytes("t", good(recs4.size(), recs6.size(), Array.concat(recs4, recs6)))) {
    case (?t) t;
    case null { assert false; Geo.empty };
  };
};

// 10.0.0.0/8 -> FR, then 11.0.0.0 ZZ, 12.0.0.0.. -> DE
let a10 = 10 * 16777216;
let t4 = table([v4rec(a10, "FR"), v4rec(a10 + 16777216, "ZZ"), v4rec(12 * 16777216, "DE")], []);
assert Geo.country(t4, "10.0.0.0") == ?"FR";
assert Geo.country(t4, "10.255.255.255") == ?"FR";
assert Geo.country(t4, "9.255.255.255") == null;
assert Geo.country(t4, "11.0.0.0") == null;
assert Geo.country(t4, "11.255.255.255") == null;
assert Geo.country(t4, "12.0.0.0") == ?"DE";
assert Geo.country(t4, "255.255.255.255") == ?"DE";
assert Geo.country(t4, "0.0.0.0") == null; // below the first start
assert Geo.country(t4, "010.0.0.0") == null;
assert Geo.country(t4, "2001:db8::1") == null; // no IPv6 section

// IPv6: 2001:db8::/32 -> JP up to 2001:db9::, which has no country
let p = 0x20010db8 * 4294967296;
let t6 = table([v4rec(a10, "FR")], [v6rec(p, "JP"), v6rec(p + 4294967296, "ZZ"), v6rec(0xfe80 * 2 ** 48, "SE")]);
assert Geo.country(t6, "2001:db8::") == ?"JP";
assert Geo.country(t6, "2001:db8:ffff:ffff:ffff:ffff:ffff:ffff") == ?"JP";
assert Geo.country(t6, "2001:db7:ffff:ffff:ffff:ffff:ffff:ffff") == null;
assert Geo.country(t6, "2001:db9::") == null;
assert Geo.country(t6, "fe80::1") == ?"SE";
assert Geo.country(t6, "ffff:ffff:ffff:ffff::") == ?"SE";
assert Geo.country(t6, "::1") == null; // below the first start
assert Geo.country(t6, "2001:0DB8:0:0:0:0:0:1") == ?"JP";
assert Geo.country(t6, "2001:db8:0:0:0:0:1.2.3.4") == ?"JP";
assert Geo.country(t6, "2001:db8::1.2.3.4") == ?"JP";

// IPv4-mapped
assert Geo.country(t6, "::ffff:10.1.2.3") == ?"FR";
assert Geo.country(t6, "::FFFF:0a01:0203") == ?"FR";
assert Geo.country(t6, "0:0:0:0:0:ffff:10.1.2.3") == ?"FR";
assert Geo.country(t6, "::ffff:9.1.2.3") == null;
assert Geo.country(t6, "::fffe:10.1.2.3") == null;
assert Geo.country(t6, "::ffff:1:10.1.2.3") == null;

// bad text
let bad = ["", " ", "1.2.3", "1.2.3.4.5", "1.2.3.256", "1.2.3.01", "1.2.3.-1", "+1.2.3.4", "1.2.3.4 ", " 1.2.3.4", "1..2.3", "1.2.3.", ".1.2.3",
  "1.2.3.1000", "a.b.c.d", "10.0.0.0/8", "::g", ":::", "1:::2", "1::2::3", ":1::", "1::2:", "1:2:3:4:5:6:7:8:9", "1:2:3:4:5:6:7", "1:2:3:4:5:6:7::8",
  "12345::", "fe80::1%eth0", "[::1]", "::ffff:1.2.3", "::ffff:1.2.3.256", "1.2.3.4::", "1::1.2.3.4:5", "2001:db8::1 ", "localhost", ":", "::1.2.3"];
for (b in bad.vals()) { assert Geo.country(t6, b) == null };
assert Geo.country(t6, "1:2:3:4:5:6:7:8") == null;

// empty table
assert Geo.country(Geo.empty, "10.0.0.0") == null;
assert Geo.country(Geo.empty, "2001:db8::1") == null;
assert Geo.country(Geo.empty, "::ffff:10.0.0.0") == null;
assert Geo.info(Geo.empty) == { version = ""; ipv4Records = 0; ipv6Records = 0; bytes = 0 };
assert Geo.info(t6) == { version = "t"; ipv4Records = 1; ipv6Records = 3; bytes = 36 };
assert Geo.maxChunkBytes == 1_048_576 and Geo.maxTableBytes == 16_777_216;

// an empty stream is valid
switch (Geo.fromBytes("e", good(0, 0, []))) {
  case (?t) { assert Geo.info(t).bytes == 0 and Geo.country(t, "1.2.3.4") == null };
  case null assert false;
};

// fromBytes refuses
func refused(b : Blob) : Bool = Geo.fromBytes("x", b) == null;
assert refused("");
assert refused("GEO1");
assert refused(stream("GEO2", 0, 0, []));
assert refused(stream("geo1", 0, 0, []));
assert refused(good(2, 0, [v4rec(1, "FR")])); // count above the data
assert refused(good(1, 0, [v4rec(1, "FR"), v4rec(2, "DE")])); // data above the count
assert refused(good(0, 1, [v4rec(1, "FR")])); // wrong record size
assert refused(Blob.fromArray(Array.concat(Blob.toArray(good(1, 0, [v4rec(1, "FR")])), [0 : Nat8])));
assert refused(good(2, 0, [v4rec(5, "FR"), v4rec(4, "DE")])); // IPv4 not sorted
assert refused(good(0, 2, [v6rec(5 * 2 ** 40, "FR"), v6rec(4 * 2 ** 40, "DE")])); // IPv6 not sorted
assert refused(good(2, 0, [v4rec(5, "FR"), v4rec(5, "DE")])); // equal starts
assert refused(good(0, 2, [v6rec(5, "FR"), v6rec(5, "FR")]));
assert refused(good(1, 0, [v4rec(5, "fr")]));
assert refused(good(1, 0, [v4rec(5, "F1")]));
assert refused(good(0, 1, [v6rec(5, "Fr")]));
assert refused(good(0, 1, [Array.concat(be(5, 8), ([64, 65] : [Nat8]))])); // "@A"
assert refused(good(0, 1, [Array.concat(be(5, 8), ([65, 91] : [Nat8]))])); // "A["
// sorting is per section: a later IPv6 start below an IPv4 start is fine
assert not refused(good(1, 1, [v4rec(500, "FR"), v6rec(5, "DE")]));
// over 16 MiB: a header that claims a huge count
assert refused(stream("GEO1", 4_000_000, 0, []));
assert refused(stream("GEO1", 4294967295, 4294967295, []));
let big = Blob.fromArray(Array.tabulate<Nat8>(Geo.maxTableBytes + 1, func(_) = 0));
assert refused(big);

// countryKey
assert Geo.none == "(none)";
assert Geo.countryKey(t4, "10.0.0.1") == "FR";
assert Geo.countryKey(t6, "2001:db8::1") == "JP";
assert Geo.countryKey(t4, "11.0.0.0") == "(none)"; // no match
assert Geo.countryKey(Geo.empty, "10.0.0.1") == "(none)"; // no table
assert Geo.countryKey(t4, "not an ip") == "(none)";

// requestCountryKey: the gateway header first, the table as the fallback
assert Geo.requestCountryKey(t4, ?"CH", "10.0.0.1") == "CH";
assert Geo.requestCountryKey(Geo.empty, ?"CH", "10.0.0.1") == "CH"; // no table
assert Geo.requestCountryKey(t4, null, "10.0.0.1") == "FR";
assert Geo.requestCountryKey(Geo.empty, null, "10.0.0.1") == "(none)";
assert Geo.requestCountryKey(t4, ?"", "10.0.0.1") == "FR";
assert Geo.requestCountryKey(t4, ?"ZZ", "10.0.0.1") == "FR";
assert Geo.requestCountryKey(t4, ?"ch", "10.0.0.1") == "FR";
assert Geo.requestCountryKey(t4, ?"CHE", "10.0.0.1") == "FR";
assert Geo.requestCountryKey(t4, ?"C1", "10.0.0.1") == "FR";
assert Geo.requestCountryKey(t4, ?"(none)", "10.0.0.1") == "FR";
assert Geo.requestCountryKey(t4, ?"ÄB", "10.0.0.1") == "FR";
