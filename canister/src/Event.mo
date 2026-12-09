import Array "mo:core/Array";
import Char "mo:core/Char";
import Nat32 "mo:core/Nat32";
import Iter "mo:core/Iter";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import Sites "Sites";
import Types "Types";

module {
  /// The largest accepted body of an event, in bytes.
  public let maxBody : Nat = 2048;
  let maxReferrer : Nat = 100;
  let maxProps : Nat = 8;
  let maxPropName : Nat = 32;
  let maxPropValue : Nat = 64;
  let none : Text = "(none)";

  func hexVal(c : Char) : ?Nat {
    let n = Nat32.toNat(Char.toNat32(c));
    if (c >= '0' and c <= '9') { ?(n - 48) } else if (c >= 'a' and c <= 'f') { ?(n - 87) } else if (c >= 'A' and c <= 'F') {
      ?(n - 55);
    } else { null };
  };

  /// Percent-decodes `t` ('+' is a space); null on a bad escape or invalid UTF-8.
  func decode(t : Text) : ?Text {
    let out = List.empty<Nat8>();
    let it = t.chars();
    label l loop {
      switch (it.next()) {
        case null { break l };
        case (?c) {
          if (c == '+') { out.add(Nat.toNat8(32)) } else if (c == '%') {
            let a = it.next();
            let b = it.next();
            switch (a, b) {
              case (?x, ?y) {
                switch (hexVal(x), hexVal(y)) {
                  case (?h, ?l) { out.add(Nat.toNat8(h * 16 + l)) };
                  case _ { return null };
                };
              };
              case _ { return null };
            };
          } else {
            for (b in Text.encodeUtf8(Char.toText(c)).vals()) { out.add(b) };
          };
        };
      };
    };
    Text.decodeUtf8(Array.toBlob(out.toArray()));
  };

  func cut(t : Text, n : Nat) : Text {
    Text.fromIter(Iter.take(t.chars(), n));
  };

  func hostOf(url : Text) : ?Text {
    let rest = switch (Text.stripStart(url, #text "https://")) {
      case (?r) r;
      case null {
        switch (Text.stripStart(url, #text "http://")) {
          case (?r) r;
          case null { return null };
        };
      };
    };
    let isEnd = func(c : Char) : Bool { c == '/' or c == '?' or c == '#' };
    let auth = switch (Text.split(rest, #predicate isEnd).next()) {
      case (?a) a;
      case null "";
    };
    // Drop userinfo (up to the last '@') and the port.
    var hostPort = auth;
    let parts = Iter.toArray(Text.split(auth, #char '@'));
    if (parts.size() > 0) { hostPort := parts[parts.size() - 1] };
    let host = switch (Text.split(hostPort, #char ':').next()) {
      case (?h) h;
      case null "";
    };
    var h = Text.toLower(host);
    switch (Text.stripStart(h, #text "www.")) {
      case (?s) { h := s };
      case null {};
    };
    if (h == "") null else ?h;
  };

  func orNone(t : Text) : Text = if (t == "") none else t;

  /// The decoded key/value pairs of the body, the first of each key; null on a body that is too
  /// long, not UTF-8 or has a bad escape.
  func pairsOf(body : Blob) : ?List.List<(Text, Text)> {
    if (body.size() > maxBody) { return null };
    let text = switch (Text.decodeUtf8(body)) {
      case (?t) t;
      case null { return null };
    };
    let seen = List.empty<(Text, Text)>();
    if (text != "") {
      for (pair in Text.split(text, #char '&')) {
        let kv = Text.split(pair, #char '=');
        let rawKey = switch (kv.next()) {
          case (?k) k;
          case null "";
        };
        let rawVal = Text.join(kv, "=");
        let k = switch (decode(rawKey)) {
          case (?k) k;
          case null { return null };
        };
        let v = switch (decode(rawVal)) {
          case (?v) v;
          case null { return null };
        };
        if (not seen.any(func((k2, _)) { k2 == k })) { seen.add((k, v)) };
      };
    };
    ?seen;
  };

  func rawIn(seen : List.List<(Text, Text)>, key : Text) : ?Text {
    switch (seen.find(func((k, _)) { k == key })) {
      case (?(_, v)) ?v;
      case null null;
    };
  };

  func trimmedIn(seen : List.List<(Text, Text)>, key : Text) : Text {
    switch (rawIn(seen, key)) {
      case (?v) Text.trim(v, #char ' ');
      case null "";
    };
  };

  func validPropName(name : Text) : Bool {
    if (name == "" or Text.size(name) > maxPropName) return false;
    for (c in name.chars()) {
      if (not ((c >= 'A' and c <= 'Z') or (c >= 'a' and c <= 'z') or (c >= '0' and c <= '9') or c == '_')) return false;
    };
    true;
  };

  func propsIn(seen : List.List<(Text, Text)>) : [(Text, Text)] {
    let props = List.empty<(Text, Text)>();
    for ((key, rawValue) in List.values(seen)) {
      let ?name = Text.stripStart(key, #text "k.") else continue;
      if (validPropName(name)) {
        let value = Text.trim(rawValue, #char ' ');
        if (value != "") {
          props.add((name, cut(value, maxPropValue)));
          if (props.size() == maxProps) return props.toArray();
        };
      };
    };
    props.toArray();
  };

  /// The reserved name of the engagement beacon.
  public let engagementName : Text = "engagement";

  /// True when the body is readable and its `n` is `engagement`.
  public func isEngagement(body : Blob) : Bool {
    switch (pairsOf(body)) {
      case (?seen) trimmedIn(seen, "n") == engagementName;
      case null false;
    };
  };

  // Decimal digits only (no sign, no space, no point), value at most `max`.
  func digits(t : ?Text, max : Nat) : ?Nat {
    let ?v = t else return null;
    if (v == "" or Text.size(v) > 10) return null;
    for (c in v.chars()) { if (c < '0' or c > '9') return null };
    let ?n = Nat.fromText(v) else return null;
    if (n > max) null else ?n;
  };

  let maxRevenue : Nat = 1_000_000_000_000;

  func allDigits(t : Text, max : Nat) : Bool {
    let n = Text.size(t);
    if (n == 0 or n > max) return false;
    for (c in t.chars()) { if (c < '0' or c > '9') return false };
    true;
  };

  /// The amount in thousandths of a unit: 1 to 10 digits, optionally `.` and 1 to 3 digits, at
  /// most 1 billion units; null for anything else.
  public func amountOf(t : Text) : ?Nat {
    let parts = Iter.toArray(Text.split(t, #char '.'));
    if (parts.size() == 0 or parts.size() > 2 or not allDigits(parts[0], 10)) return null;
    var frac = 0;
    if (parts.size() == 2) {
      if (not allDigits(parts[1], 3)) return null;
      let f = parts[1] # (if (Text.size(parts[1]) == 1) "00" else if (Text.size(parts[1]) == 2) "0" else "");
      frac := switch (Nat.fromText(f)) { case (?x) x; case null return null };
    };
    let ?whole = Nat.fromText(parts[0]) else return null;
    let total = whole * 1000 + frac;
    if (total > maxRevenue) null else ?total;
  };

  /// The currency in upper case: exactly 3 letters a-z or A-Z; null for anything else.
  public func currencyOf(t : Text) : ?Text {
    if (Text.size(t) != 3) return null;
    for (c in t.chars()) {
      if (not ((c >= 'a' and c <= 'z') or (c >= 'A' and c <= 'Z'))) return null;
    };
    ?Text.toUpper(t);
  };

  public let maxEngagementSeconds : Nat = 3600;
  public let maxEngagementDepth : Nat = 100;

  /// Parses an engagement beacon: the path of the page view (not yet matched against the path
  /// patterns), the engaged seconds, the scroll depth increase and whether it is the first beacon
  /// of the page view. Null on a body that is not an engagement beacon or has a bad `e` or `d`.
  public func parseEngagement(body : Blob, site : Sites.Site) : ?{ path : Text; seconds : Nat; depth : Nat; first : Bool } {
    let ?seen = pairsOf(body) else return null;
    if (trimmedIn(seen, "n") != engagementName) return null;
    let ?seconds = digits(rawIn(seen, "e"), maxEngagementSeconds) else return null;
    let ?depth = digits(rawIn(seen, "d"), maxEngagementDepth) else return null;
    let ?pv = parseWithValue(body, site) else return null;
    ?{ path = pv.payload.path; seconds; depth; first = trimmedIn(seen, "i") == "1" };
  };

  /// Parses the beacon body; null means a bad body.
  public func parse(body : Blob, site : Sites.Site) : ?Types.Payload {
    switch (parseWithValue(body, site)) {
      case (?r) ?r.payload;
      case null null;
    };
  };

  /// Like `parse`, plus the event name, value and custom properties. `eventName` is "" for a page
  /// view, else the name cut to 64 characters; `eventValue` is "" for a page view or no value,
  /// else the value cut to 64 characters. Page views and engagement beacons have no `props` and no `revenue`; `revenue` is the valid `a` and `q`
  /// (agreement: amount in thousandths, currency in upper case), else null.
  public func parseWithValue(body : Blob, site : Sites.Site) : ?{ payload : Types.Payload; eventName : Text; eventValue : Text; props : [(Text, Text)]; revenue : ?{ amount : Nat; currency : Text } } {
    let seen = switch (pairsOf(body)) {
      case (?l) l;
      case null { return null };
    };
    func get(key : Text) : Text = trimmedIn(seen, key);

    let n = get("n");
    let v = get("v");
    let isView = n == "" or n == Types.pageview;
    let eventName = if isView "" else cut(n, 64);
    let eventValue = if (isView or v == "") "" else cut(v, 64);
    let name = if (n == "" or n == Types.pageview) {
      Types.pageview;
    } else if (v == "") {
      cut(n, 64);
    } else {
      cut(n, 64) # ":" # cut(v, 64);
    };

    let rawPath = switch (Text.split(get("p"), #predicate(func(c : Char) : Bool { c == '?' or c == '#' })).next()) {
      case (?p) p;
      case null "";
    };
    let slashed = if (rawPath == "") "/" else if (Text.startsWith(rawPath, #char '/')) rawPath else "/" # rawPath;
    let folder = switch (Text.stripEnd(slashed, #text "/index.html")) {
      case (?dir) dir # "/";
      case null slashed;
    };
    let path = cut(folder, 200);

    let referrer = switch (hostOf(get("r"))) {
      case null none;
      case (?h) {
        let internal = Array.any<Text>(
          site.origins,
          func(o) {
            switch (hostOf(o)) {
              case (?oh) { oh == h };
              case null { false };
            };
          },
        );
        if (internal) none else cut(h, maxReferrer);
      };
    };

    ?{
      payload = {
        name;
        path;
        referrer;
        utmSource = orNone(cut(Text.toLower(get("u")), 100));
        utmMedium = orNone(cut(Text.toLower(get("m")), 100));
        utmCampaign = orNone(cut(Text.toLower(get("c")), 100));
        ref = orNone(cut(Text.toLower(get("f")), 100));
        language = orNone(cut(get("l"), 64));
        timeZone = orNone(cut(get("z"), 64));
      };
      eventName;
      eventValue;
      props = if (isView or n == engagementName) [] else propsIn(seen);
      revenue = if (isView or n == engagementName) null else switch (amountOf(get("a")), currencyOf(get("q"))) {
        case (?amount, ?currency) ?{ amount; currency };
        case _ null;
      };
    };
  };
};
