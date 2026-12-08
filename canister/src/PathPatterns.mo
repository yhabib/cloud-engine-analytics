import Array "mo:core/Array";
import Errors "Errors";
import Iter "mo:core/Iter";
import Nat "mo:core/Nat";
import Result "mo:core/Result";
import Text "mo:core/Text";

module {
  public let maxPatterns : Nat = 50;

  func segments(t : Text) : [Text] {
    // The text starts with "/", so the first part of the split is empty.
    let parts = Iter.toArray(Text.split(t, #char '/'));
    Array.sliceToArray(parts, 1, parts.size());
  };

  func isParamChar(c : Char) : Bool {
    (c >= 'A' and c <= 'Z') or (c >= 'a' and c <= 'z') or (c >= '0' and c <= '9') or c == '_';
  };

  func isLiteralChar(c : Char) : Bool {
    not (c == '?' or c == '#' or c == ',' or c == ' ' or c == '\t' or c == '\n' or c == '\r');
  };

  /// null for an invalid segment, ?true for a parameter, ?false for a literal.
  func kind(seg : Text) : ?Bool {
    let cs = Text.toArray(seg);
    if (cs.size() == 0) return null;
    if (cs[0] == ':') {
      let n = cs.size();
      if (n < 2 or n > 33) return null;
      for (i in Nat.range(1, cs.size())) {
        if (not isParamChar(cs[i])) return null;
      };
      ?true;
    } else {
      for (c in cs.vals()) {
        if (not isLiteralChar(c)) return null;
      };
      ?false;
    };
  };

  public func isValid(pattern : Text) : Bool {
    let cs = Text.toArray(pattern);
    if (cs.size() < 2 or cs.size() > 200) return false;
    if (cs[0] != '/' or cs[cs.size() - 1] == '/') return false;
    var hasParam = false;
    for (seg in segments(pattern).vals()) {
      switch (kind(seg)) {
        case null return false;
        case (?true) { hasParam := true };
        case (?false) {};
      };
    };
    hasParam;
  };

  public func normalize(patterns : [Text]) : Result.Result<[Text], Text> {
    for (p in patterns.vals()) {
      if (not isValid(p)) return #err(Errors.invalidPathPattern # ": " # p);
    };
    var out : [Text] = [];
    for (p in patterns.vals()) {
      if (Array.find<Text>(out, func q { q == p }) == null) out := Array.concat(out, [p]);
    };
    if (out.size() > maxPatterns) return #err(Errors.tooManyPathPatterns);
    #ok out;
  };

  func matches(pattern : Text, q : [Text]) : Bool {
    let t = segments(pattern);
    if (t.size() != q.size()) return false;
    for (i in t.keys()) {
      if (Text.startsWith(t[i], #char ':')) {
        if (q[i] == "") return false;
      } else if (t[i] != q[i]) return false;
    };
    true;
  };

  public func apply(patterns : [Text], path : Text) : Text {
    let trimmed = if (path.size() > 1) {
      switch (Text.stripEnd(path, #char '/')) {
        case (?s) s;
        case null path;
      };
    } else path;
    if (not Text.startsWith(trimmed, #char '/')) return path;
    let q = segments(trimmed);
    for (p in patterns.vals()) {
      if (matches(p, q)) return p;
    };
    path;
  };
};
