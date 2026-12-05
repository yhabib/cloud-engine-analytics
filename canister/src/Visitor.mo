import Array "mo:core/Array";
import Blob "mo:core/Blob";
import Char "mo:core/Char";
import Int "mo:core/Int";
import Nat8 "mo:core/Nat8";
import Text "mo:core/Text";
import Sha256 "mo:sha2/Sha256";

module {
  /// A daily salt: the UTC day number it belongs to and its random bytes.
  public type Salt = { day : Nat; bytes : Blob };

  let nsPerDay : Int = 86_400_000_000_000;

  /// UTC day number of `nowNs` (0 for a negative input).
  public func dayOf(nowNs : Int) : Nat {
    if (nowNs < 0) 0 else Int.abs(nowNs / nsPerDay);
  };

  /// The 32-byte visitor hash. Keeps nothing and logs nothing.
  public func hash(salt : Blob, ip : Text, userAgent : Text, siteId : Text) : Blob {
    let tail = Text.encodeUtf8(ip # "\n" # userAgent # "\n" # siteId);
    Sha256.fromBlob(#sha256, Array.toBlob(Array.concat(Blob.toArray(salt), Blob.toArray(tail))));
  };

  /// Lowercase hex, two characters per byte.
  public func toHex(b : Blob) : Text {
    let digits = Text.toArray("0123456789abcdef");
    var s = "";
    for (x in b.vals()) {
      let n = Nat8.toNat(x);
      s #= Char.toText(digits[n / 16]) # Char.toText(digits[n % 16]);
    };
    s;
  };
};
