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

  /// Parses the beacon body; null means a bad body.
  public func parse(body : Blob, site : Sites.Site) : ?Types.Payload {
    switch (parseWithValue(body, site)) {
      case (?r) ?r.payload;
      case null null;
    };
  };

  /// Like `parse`, plus the event name and the event value apart: `eventName` is "" for a page
  /// view, else the name cut to 64 characters; `eventValue` is "" for a page view or no value,
  /// else the value cut to 64 characters.
  public func parseWithValue(body : Blob, site : Sites.Site) : ?{ payload : Types.Payload; eventName : Text; eventValue : Text } {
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
    func get(key : Text) : Text {
      switch (seen.find(func((k, _)) { k == key })) {
        case (?(_, v)) Text.trim(v, #char ' ');
        case null "";
      };
    };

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
    };
  };
};
