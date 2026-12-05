import { suite; test } "mo:test";
import Visitor "../src/Visitor";
import Sha256 "mo:sha2/Sha256";
import Blob "mo:core/Blob";

let day : Int = 86_400_000_000_000;

suite("Visitor", func() {
  test("dayOf maps nanoseconds to whole days and clamps negatives to 0", func() {
    assert Visitor.dayOf(0) == 0;
    assert Visitor.dayOf(day - 1) == 0;
    assert Visitor.dayOf(day) == 1;
    assert Visitor.dayOf(-1) == 0;
    assert Visitor.dayOf(-5 * day) == 0;
  });

  test("toHex encodes bytes as lowercase hex", func() {
    assert Visitor.toHex(Blob.fromArray([])) == "";
    assert Visitor.toHex(Blob.fromArray([0x00, 0x0f, 0xab, 0xff])) == "000fabff";
  });

  test("hash is the SHA-256 of salt, ip, user agent and site joined by newlines", func() {
    let salt = Blob.fromArray([1, 2, 3, 4]);
    let h = Visitor.hash(salt, "1.2.3.4", "agent", "site");
    assert h.size() == 32;

    let expected = Sha256.fromBlob(#sha256, Blob.fromArray([1, 2, 3, 4, 0x31, 0x2e, 0x32, 0x2e, 0x33, 0x2e, 0x34, 0x0a, 0x61, 0x67, 0x65, 0x6e, 0x74, 0x0a, 0x73, 0x69, 0x74, 0x65]));
    assert h == expected;
  });

  test("hash is stable and changes with any of its inputs", func() {
    let salt = Blob.fromArray([1, 2, 3, 4]);
    let h = Visitor.hash(salt, "1.2.3.4", "agent", "site");
    assert Visitor.hash(salt, "1.2.3.4", "agent", "site") == h;
    assert Visitor.hash(Blob.fromArray([1, 2, 3, 5]), "1.2.3.4", "agent", "site") != h;
    assert Visitor.hash(salt, "1.2.3.5", "agent", "site") != h;
    assert Visitor.hash(salt, "1.2.3.4", "agent2", "site") != h;
    assert Visitor.hash(salt, "1.2.3.4", "agent", "site2") != h;
  });
});
