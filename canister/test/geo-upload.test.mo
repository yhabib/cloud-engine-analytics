import { suite; test } "mo:test";
import Array "mo:core/Array";
import Blob "mo:core/Blob";
import Char "mo:core/Char";
import Iter "mo:core/Iter";
import Nat8 "mo:core/Nat8";
import Nat32 "mo:core/Nat32";
import Result "mo:core/Result";
import Text "mo:core/Text";
import Sha256 "mo:sha2/Sha256";
import Geo "../src/Geo";
import Fixtures "fixtures/geo";

func hexVal(c : Char) : Nat8 {
  let n = c.toNat32();
  Nat8.fromNat(Nat32.toNat(if (n >= 97) n - 87 else n - 48));
};
let chars = Iter.toArray<Char>(Fixtures.table.chars());
let bytes : [Nat8] = Array.tabulate<Nat8>(chars.size() / 2, func(i) = hexVal(chars[2 * i]) * 16 + hexVal(chars[2 * i + 1]));
let sha : Blob = Sha256.fromArray(#sha256, bytes);
// bytes 0..39 and 40..91
let part1 : Blob = Array.toBlob(Array.sliceToArray(bytes, 0, 40));
let part2 : Blob = Array.toBlob(Array.sliceToArray(bytes, 40, 92));

func ok(r : Result.Result<Geo.Upload, Text>) : Geo.Upload = switch r { case (#ok u) u; case (#err e) { assert false; loop {} } };
func isErr<T>(r : Result.Result<T, Text>, msg : Text) : Bool = switch r { case (#err e) e == msg; case _ false };
func full(version : Text) : Geo.Upload {
  ok(Geo.chunk(?ok(Geo.chunk(?ok(Geo.begin(version)), 0, part1)), 1, part2));
};
func zeros(n : Nat) : Blob = Array.toBlob(Array.tabulate<Nat8>(n, func _ = 0));

suite("Geo upload", func() {
  test("a full upload in two chunks commits and gives the table", func() {
    switch (Geo.commit(?full("2026-12"), sha)) {
      case (#ok t) {
        let i = Geo.info(t);
        assert i.version == "2026-12" and i.ipv4Records == 5 and i.ipv6Records == 5 and i.bytes == 80;
        assert Geo.country(t, "192.0.2.5") == ?"FR";
      };
      case _ assert false;
    };
  });

  test("commit and chunk without begin", func() {
    assert isErr(Geo.commit(null, sha), Geo.errNoUpload);
    assert isErr(Geo.chunk(null, 0, part1), Geo.errNoUpload);
  });

  test("a chunk with a wrong index is refused and the upload is unchanged", func() {
    let u = ok(Geo.begin("2026-12"));
    assert isErr(Geo.chunk(?u, 1, part1), Geo.errUnexpectedIndex);
    let u1 = ok(Geo.chunk(?u, 0, part1));
    assert isErr(Geo.chunk(?u1, 0, part1), Geo.errUnexpectedIndex);
    assert u1.chunks.size() == 1 and u1.size == 40;
  });

  test("a chunk over 1 MiB is refused, exactly 1 MiB is accepted", func() {
    let u = ok(Geo.begin("2026-12"));
    assert isErr(Geo.chunk(?u, 0, zeros(Geo.maxChunkBytes + 1)), Geo.errChunkTooLarge);
    assert ok(Geo.chunk(?u, 0, zeros(Geo.maxChunkBytes))).size == Geo.maxChunkBytes;
  });

  test("a total over 16 MiB is refused", func() {
    var u = ok(Geo.begin("2026-12"));
    var i = 0;
    while (i < 16) { u := ok(Geo.chunk(?u, i, zeros(Geo.maxChunkBytes))); i += 1 };
    assert u.size == Geo.maxTableBytes;
    assert isErr(Geo.chunk(?u, 16, zeros(1)), Geo.errTableTooLarge);
    assert u.chunks.size() == 16;
  });

  test("an incomplete upload gives a sha256 mismatch", func() {
    let u = ok(Geo.chunk(?ok(Geo.begin("2026-12")), 0, part1));
    assert isErr(Geo.commit(?u, sha), Geo.errShaMismatch);
  });

  test("a wrong SHA-256 is refused", func() {
    assert isErr(Geo.commit(?full("2026-12"), zeros(32)), Geo.errShaMismatch);
  });

  test("an unsorted table with its correct SHA-256 is invalid", func() {
    // the second IPv4 record starts like the first one: starts are not strictly increasing
    let bad2 = Array.tabulate<Nat8>(bytes.size(), func(i) = if (i >= 12 + 6 and i < 12 + 10) bytes[i - 6] else bytes[i]);
    let u = ok(Geo.chunk(?ok(Geo.begin("2026-12")), 0, Array.toBlob(bad2)));
    assert isErr(Geo.commit(?u, Sha256.fromArray(#sha256, bad2)), Geo.errInvalidTable);
  });

  test("begin replaces a pending upload", func() {
    let pending = ok(Geo.chunk(?ok(Geo.begin("2026-11")), 0, part1));
    let fresh = ok(Geo.begin("2026-12"));
    assert fresh.chunks.size() == 0 and fresh.size == 0 and fresh.version == "2026-12";
    assert pending.size == 40;
  });

  test("a second complete upload replaces the first", func() {
    let first = switch (Geo.commit(?full("2026-11"), sha)) { case (#ok t) t; case _ { assert false; loop {} } };
    // a table with only 203.0.113.0 -> JP: header, n4 = 1, n6 = 0
    let b2 : [Nat8] = [0x47, 0x45, 0x4f, 0x31, 0, 0, 0, 1, 0, 0, 0, 0, 203, 0, 113, 0, 0x4a, 0x50];
    let u = ok(Geo.chunk(?ok(Geo.begin("2026-12")), 0, Array.toBlob(b2)));
    let second = switch (Geo.commit(?u, Sha256.fromArray(#sha256, b2))) { case (#ok t) t; case _ { assert false; loop {} } };
    assert Geo.country(second, "203.0.113.9") == ?"JP";
    assert Geo.country(second, "192.0.2.5") == null;
    assert Geo.country(first, "203.0.113.9") == ?"DE";
    assert Geo.info(second).version == "2026-12";
  });

  test("invalid versions are refused", func() {
    for (v in ["2026-13", "2026-1", "26-12", "", "2026-00", "2026/12", "abcd-12"].vals()) {
      assert isErr(Geo.begin(v), Geo.errInvalidVersion);
    };
    for (v in ["2026-12", "1999-01"].vals()) {
      switch (Geo.begin(v)) { case (#ok _) {}; case _ assert false };
    };
  });
});
