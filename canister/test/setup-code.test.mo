import { suite; test } "mo:test";
import Blob "mo:core/Blob";
import Text "mo:core/Text";
import SetupCode "../src/SetupCode";

let random : Blob = "\00\01\0a\ff\10\20\30\40\50\60\70\80\90\a0\b0\c0\dd\ee";
let secret = "00010aff102030405060708090a0b0c0";

suite("SetupCode", func() {
  test("fromRandom uses the first 16 bytes and needs 16 bytes", func() {
    assert SetupCode.fromRandom(random) == ?secret;
    assert SetupCode.fromRandom("\00\01\02") == null;
    assert SetupCode.fromRandom("") == null;
  });

  test("grouped puts a hyphen after each 4 characters", func() {
    assert SetupCode.grouped(secret) == "0001-0aff-1020-3040-5060-7080-90a0-b0c0";
  });

  test("normalize accepts hyphens, spaces and capital letters", func() {
    assert SetupCode.normalize(secret) == ?secret;
    assert SetupCode.normalize(" 0001-0AFF-1020-3040 5060-7080-90a0-b0c0 ") == ?secret;
  });

  test("normalize refuses a wrong length, a wrong character and a long input", func() {
    assert SetupCode.normalize("") == null;
    assert SetupCode.normalize("0001") == null;
    assert SetupCode.normalize(secret # "0") == null;
    assert SetupCode.normalize("g0010aff102030405060708090a0b0c0") == null;
    assert SetupCode.normalize("0001_0aff102030405060708090a0b0c0") == null;
    // 32 hex characters and 33 spaces: more than the input limit
    assert SetupCode.normalize(secret # "                                 ") == null;
  });

  test("matches compares the normalized input", func() {
    assert SetupCode.matches(secret, SetupCode.grouped(secret));
    assert not SetupCode.matches(secret, "00010aff102030405060708090a0b0c1");
    assert not SetupCode.matches(secret, "");
  });

  test("the log line holds the grouped code and is short", func() {
    let line = SetupCode.logLine(secret);
    assert Text.contains(line, #text("Setup code: " # SetupCode.grouped(secret)));
    assert Text.encodeUtf8(line).size() <= 160;
  });
});
