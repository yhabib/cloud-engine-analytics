import { suite; test } "mo:test";
import Sha256 "mo:sha2/Sha256";
import Blob "mo:core/Blob";
import Text "mo:core/Text";
import Nat8 "mo:core/Nat8";
import Array "mo:core/Array";

func hex(b : Blob) : Text {
  let digits = Text.toArray("0123456789abcdef");
  var s = "";
  for (x in b.vals()) {
    let n = Nat8.toNat(x);
    s #= Text.fromChar(digits[n / 16]) # Text.fromChar(digits[n % 16]);
  };
  s;
};

func h(t : Text) : Text { hex(Sha256.fromBlob(#sha256, Text.encodeUtf8(t))) };

func bytes(n : Nat, v : Nat8) : Blob { Blob.fromArray(Array.tabulate<Nat8>(n, func _ { v })) };

suite("Sha256", func() {
  test("matches the known SHA-256 test vectors", func() {
    assert h("") == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    assert h("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    assert h("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq") == "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1";
    assert h("abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu") == "cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1";
  });

  test("digests around the block boundary are 32 bytes and differ by input and length", func() {
    var prev : ?Blob = null;
    for (n in [55, 56, 63, 64, 65].values()) {
      let d = Sha256.fromBlob(#sha256, bytes(n, 0x61));
      assert d.size() == 32;
      assert d != Sha256.fromBlob(#sha256, bytes(n, 0x62));
      switch (prev) { case (?p) { assert p != d }; case null {} };
      prev := ?d;
    };
  });
});
