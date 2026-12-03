import Array "mo:core/Array";
import Char "mo:core/Char";
import Result "mo:core/Result";
import Text "mo:core/Text";

module {
  public type Site = { id : Text; origins : [Text] };

  func validIdChar(c : Char) : Bool {
    (c >= 'a' and c <= 'z') or (c >= '0' and c <= '9') or c == '-';
  };

  func validId(id : Text) : Bool {
    var n = 0;
    for (c in id.chars()) {
      if (not validIdChar(c)) { return false };
      n += 1;
    };
    n >= 1 and n <= 64;
  };

  /// Lowercases, drops one trailing '/', and accepts only `http(s)://host[:port]`.
  public func normalizeOrigin(origin : Text) : ?Text {
    var t = Text.toLower(origin);
    switch (Text.stripEnd(t, #char '/')) {
      case (?s) { t := s };
      case null {};
    };
    let host = switch (Text.stripStart(t, #text "https://")) {
      case (?h) { h };
      case null {
        switch (Text.stripStart(t, #text "http://")) {
          case (?h) { h };
          case null { return null };
        };
      };
    };
    if (host == "") { return null };
    for (c in host.chars()) {
      if (c == '/' or c == '?' or c == '#') { return null };
    };
    ?t;
  };

  func contains(xs : [Text], x : Text) : Bool {
    Array.any<Text>(xs, func(y) { y == x });
  };

  public func make(id : Text, origins : [Text]) : Result.Result<Site, Text> {
    if (not validId(id)) { return #err "invalid site id" };
    if (origins.size() == 0) { return #err "a site needs at least one origin" };
    var out : [Text] = [];
    for (o in origins.vals()) {
      switch (normalizeOrigin(o)) {
        case null { return #err("invalid origin: " # o) };
        case (?n) {
          if (not contains(out, n)) { out := Array.concat(out, [n]) };
        };
      };
    };
    #ok { id; origins = out };
  };

  public func put(sites : [Site], site : Site) : [Site] {
    if (Array.any<Site>(sites, func(s) { s.id == site.id })) {
      Array.map<Site, Site>(sites, func(s) { if (s.id == site.id) site else s });
    } else {
      Array.concat(sites, [site]);
    };
  };

  public func remove(sites : [Site], id : Text) : [Site] {
    Array.filter<Site>(sites, func(s) { s.id != id });
  };

  public func find(sites : [Site], id : Text) : ?Site {
    Array.find<Site>(sites, func(s) { s.id == id });
  };

  public func allows(site : Site, origin : Text) : Bool {
    switch (normalizeOrigin(origin)) {
      case (?o) { contains(site.origins, o) };
      case null { false };
    };
  };

  /// Adds the ID once (isPublic) or removes it.
  public func setPublic(list : [Text], id : Text, isPublic : Bool) : [Text] {
    let rest = Array.filter<Text>(list, func(x) { x != id });
    if (isPublic) { Array.concat(rest, [id]) } else { rest };
  };

  public func isPublic(list : [Text], id : Text) : Bool {
    contains(list, id);
  };

  /// IDs of existing sites that are marked public, sorted ascending, without duplicates.
  public func publicIds(sites : [Site], publicList : [Text]) : [Text] {
    let ids = Array.filter<Text>(
      Array.map<Site, Text>(sites, func(s) { s.id }),
      func(id) { contains(publicList, id) },
    );
    var out : [Text] = [];
    for (id in ids.vals()) {
      if (not contains(out, id)) { out := Array.concat(out, [id]) };
    };
    Array.sort<Text>(out, Text.compare);
  };

  /// True only if the site exists and the caller is an owner or the site is public.
  public func canRead(sites : [Site], publicList : [Text], id : Text, isOwner : Bool) : Bool {
    find(sites, id) != null and (isOwner or isPublic(publicList, id));
  };

  /// IDs of the sites the caller may read, in list order: all for an owner, otherwise the public ones.
  public func readableIds(sites : [Site], publicSites : [Text], isOwner : Bool) : [Text] {
    let ids = Array.map<Site, Text>(sites, func(s) { s.id });
    if (isOwner) ids else Array.filter<Text>(ids, func(id) { contains(publicSites, id) });
  };
};
