import { suite; test } "mo:test";
import Certification "../src/Certification";
import Http "../src/Http";

// The PocketIC test gateway.test.mjs checks the whole certificate with a real gateway.
suite("Certification", func() {
  test("base64 pads the last group", func() {
    assert Certification.base64("") == "";
    assert Certification.base64("f") == "Zg==";
    assert Certification.base64("fo") == "Zm8=";
    assert Certification.base64("foo") == "Zm9v";
    assert Certification.base64("\FB\FF\FE") == "+//+";
  });

  test("an upgrade and a response with no certificate stay as they are", func() {
    assert Certification.certify(Http.upgrade(), ?"c", "p") == Http.upgrade();
    assert Certification.certify(Http.forbidden(), null, "p") == Http.forbidden();
  });
});
