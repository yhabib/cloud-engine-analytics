import Blob "mo:core/Blob";
import Char "mo:core/Char";
import Nat8 "mo:core/Nat8";
import Text "mo:core/Text";

// A secret of 128 random bits as text: the setup code of the first owner, and the secret of an invite link.
module {
  /// Hex characters of a secret (16 bytes).
  public let size : Nat = 32;

  // A longer input is refused before any other work. A code with its separators has 39 characters.
  let maxInput : Nat = 64;

  /// The first 16 bytes of `random` as 32 lowercase hex characters. null if `random` is shorter.
  public func fromRandom(random : Blob) : ?Text {
    if (random.size() < size / 2) return null;
    let digits = Text.toArray("0123456789abcdef");
    var s = "";
    var n = 0;
    label bytes for (x in random.vals()) {
      if (n == size / 2) break bytes;
      let b = Nat8.toNat(x);
      s #= Char.toText(digits[b / 16]) # Char.toText(digits[b % 16]);
      n += 1;
    };
    ?s;
  };

  /// The secret in groups of 4 characters: "0a1b-2c3d-...". A person reads and copies it more easily.
  public func grouped(secret : Text) : Text {
    var s = "";
    var n = 0;
    for (c in secret.chars()) {
      if (n > 0 and n % 4 == 0) s #= "-";
      s #= Char.toText(c);
      n += 1;
    };
    s;
  };

  /// The 32 hex characters of an input, in lowercase, without "-" and spaces. null for each other input.
  public func normalize(input : Text) : ?Text {
    if (input.size() > maxInput) return null;
    var s = "";
    var n = 0;
    for (c in Text.toLower(input).chars()) {
      if ((c >= '0' and c <= '9') or (c >= 'a' and c <= 'f')) {
        s #= Char.toText(c);
        n += 1;
      } else if (c != '-' and c != ' ') {
        return null;
      };
    };
    if (n == size) ?s else null;
  };

  public func matches(secret : Text, input : Text) : Bool {
    switch (normalize(input)) {
      case (?s) s == secret;
      case null false;
    };
  };

  /// The line of the canister log that gives the setup code.
  public func logLine(code : Text) : Text {
    "Setup code: " # grouped(code) # " (enter it in the dashboard to become the first owner; it works one time)";
  };
};
