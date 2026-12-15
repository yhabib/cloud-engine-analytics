// IP-to-country table, in the "GEO1" byte format.
//
// Source: DB-IP "IP to Country Lite" (https://db-ip.com/db/download/ip-to-country-lite, CC BY 4.0,
// "IP Geolocation by DB-IP"), converted by scripts/geo-update.mjs. A visitor IP is only looked up
// here, it is never stored.
//
// Format (all integers unsigned, big-endian):
//   bytes 0..3   ASCII "GEO1"
//   bytes 4..7   n4, the number of IPv4 records (u32)
//   bytes 8..11  n6, the number of IPv6 records (u32)
//   then n4 IPv4 records of 6 bytes: 4 bytes first address of the range, 2 bytes country
//   then n6 IPv6 records of 10 bytes: 8 bytes first 64 bits of the first address, 2 bytes country
// The country is ISO 3166-1 alpha-2 in ASCII uppercase (bytes in A..Z); "ZZ" means no country.
// The total length is exactly 12 + 6*n4 + 10*n6 and at most 16 MiB. Within each section the starts
// are strictly increasing. A record covers its start up to the next start minus 1, the last one up
// to the end of the address space. An address below the first start has no country. The converter
// joins neighbor ranges of one country into one record.
import Array "mo:core/Array";
import Blob "mo:core/Blob";
import Char "mo:core/Char";
import Nat "mo:core/Nat";
import Nat8 "mo:core/Nat8";
import Nat32 "mo:core/Nat32";
import Nat64 "mo:core/Nat64";
import Text "mo:core/Text";
import VarArray "mo:core/VarArray";
import Int "mo:core/Int";
import Iter "mo:core/Iter";
import Result "mo:core/Result";
import Sha256 "mo:sha2/Sha256";

module {
  /// v4 = the IPv4 records (6 bytes each, no header), v6 = the IPv6 records (10 bytes each, no header).
  public type Table = { version : Text; v4 : Blob; v6 : Blob };

  /// "No table".
  public let empty : Table = { version = ""; v4 = ""; v6 = "" };

  /// Most data in one geo_chunk.
  public let maxChunkBytes : Nat = 1_048_576;
  /// Most bytes of a whole GEO1 stream.
  public let maxTableBytes : Nat = 16_777_216;

  func be(a : [Nat8], from : Nat, len : Nat) : Nat {
    var v : Nat = 0;
    var i = 0;
    while (i < len) { v := v * 256 + Nat8.toNat(a[from + i]); i += 1 };
    v;
  };

  // The starts of one section must be strictly increasing and each country two bytes in A..Z.
  func validSection(a : [Nat8], from : Nat, n : Nat, startLen : Nat) : Bool {
    let rec = startLen + 2;
    var prev : ?Nat = null;
    var i = 0;
    while (i < n) {
      let at = from + i * rec;
      let s = be(a, at, startLen);
      switch prev { case (?p) { if (s <= p) return false }; case null {} };
      prev := ?s;
      for (k in [startLen, startLen + 1].vals()) {
        let c = a[at + k];
        if (c < 65 or c > 90) return false;
      };
      i += 1;
    };
    true;
  };

  /// null when `bytes` is not a valid GEO1 stream.
  public func fromBytes(version : Text, bytes : Blob) : ?Table {
    let size = bytes.size();
    if (size < 12 or size > maxTableBytes) return null;
    let a = Blob.toArray(bytes);
    if (a[0] != 0x47 or a[1] != 0x45 or a[2] != 0x4f or a[3] != 0x31) return null;
    let n4 = be(a, 4, 4);
    let n6 = be(a, 8, 4);
    if (size != 12 + 6 * n4 + 10 * n6) return null;
    if (not validSection(a, 12, n4, 4)) return null;
    let o6 = 12 + 6 * n4;
    if (not validSection(a, o6, n6, 8)) return null;
    ?{
      version;
      v4 = Array.toBlob(Array.tabulate<Nat8>(6 * n4, func(i) = a[12 + i]));
      v6 = Array.toBlob(Array.tabulate<Nat8>(10 * n6, func(i) = a[o6 + i]));
    };
  };

  // The parsers below make one pass over the text and allocate next to nothing: the heap holds the
  // whole table, so every allocation may pay for garbage collection work.

  // The decimal value of one digit character, 0..9, or 99 when it is not a digit.
  func dec(n : Nat32) : Nat = if (n >= 48 and n <= 57) Nat32.toNat(n - 48) else 99;

  // The hex value of one character, 0..15, or 99 when it is not a hex digit.
  func hex(n : Nat32) : Nat {
    if (n >= 48 and n <= 57) Nat32.toNat(n - 48) else if (n >= 97 and n <= 102) Nat32.toNat(n - 87) else if (n >= 65 and n <= 70) Nat32.toNat(n - 55) else 99;
  };

  // The 32-bit address of an IPv4 text: four parts of 1 to 3 digits, 0..255, no leading zero.
  func parseV4(t : Text) : ?Nat {
    var key : Nat = 0;
    var parts = 0;
    var v = 0;
    var len = 0;
    var zero = false; // the part starts with 0
    for (c in t.chars()) {
      let n = c.toNat32();
      if (n == 46) {
        if (len == 0 or v > 255) return null;
        key := key * 256 + v;
        parts += 1;
        v := 0;
        len := 0;
      } else {
        let d = dec(n);
        if (d == 99) return null;
        if (len == 0) { zero := d == 0 } else if (zero) return null;
        v := v * 10 + d;
        len += 1;
        if (len > 3) return null;
      };
    };
    if (len == 0 or v > 255 or parts != 3) return null;
    ?(key * 256 + v);
  };

  // The 8 groups of 16 bits of an IPv6 text, or null.
  func parseV6(t : Text) : ?[var Nat] {
    let g = VarArray.repeat<Nat>(0, 8);
    var n = 0; // groups stored
    var gapAt : Int = -1; // the groups before the "::"
    // 0 start, 1 in a group, 2 after a single colon, 3 after "::"
    var last = 0;
    var cur = 0;
    var curDec = 0;
    var len = 0;
    var allDec = true;
    var zero = false;
    var dots = 0; // dots seen: the text ends in a dotted IPv4 when above 0
    var v4 = 0;

    // The token as one decimal part of a dotted IPv4; false when it is not valid.
    func part() : Bool {
      if (len == 0 or len > 3 or not allDec or curDec > 255 or (zero and len > 1)) return false;
      v4 := v4 * 256 + curDec;
      cur := 0; curDec := 0; len := 0; allDec := true;
      true;
    };

    for (c in t.chars()) {
      let ch = c.toNat32();
      if (ch == 58) { // ':'
        if (dots > 0) return null;
        if (last == 0) { last := 2 }
        else if (last == 1) {
          if (n >= 8) return null;
          g[n] := cur; n += 1;
          cur := 0; curDec := 0; len := 0; allDec := true;
          last := 2;
        } else if (last == 2) {
          if (gapAt >= 0) return null;
          gapAt := n;
          last := 3;
        } else return null;
      } else if (ch == 46) { // '.'
        if (last != 1 or dots > 2 or not part()) return null;
        dots += 1;
      } else {
        let h = hex(ch);
        if (h == 99) return null;
        if (last == 2 and n == 0 and gapAt < 0) return null; // a single colon at the start
        if (len == 0) { zero := h == 0 };
        cur := cur * 16 + h;
        curDec := curDec * 10 + h;
        if (h > 9) allDec := false;
        len += 1;
        if (len > 4) return null;
        last := 1;
      };
    };
    if (last == 2 or last == 0) return null;
    if (last == 1) {
      if (dots > 0) {
        if (dots != 3 or not part() or n > 6) return null;
        g[n] := v4 / 65536; g[n + 1] := v4 % 65536; n += 2;
      } else {
        if (n >= 8) return null;
        g[n] := cur; n += 1;
      };
    } else if (dots > 0) return null;
    if (gapAt < 0) {
      if (n != 8) return null;
      return ?g;
    };
    if (n > 7) return null;
    let at = Int.abs(gapAt);
    let tail = Int.abs(n.toInt() - at.toInt()); // groups after the "::"
    var k = 0;
    while (k < tail) { g[7 - k] := g[n - 1 - k]; k += 1 };
    var i = at;
    while (i + tail < 8) { g[i] := 0; i += 1 };
    ?g;
  };

  // The index of the last record of the section whose start <= key, or null.
  func find(blob : Blob, startLen : Nat, key : Nat) : ?Nat {
    let rec = startLen + 2;
    let k64 = Nat.toNat64(key);
    var lo = 0; // records below lo have start <= key
    var hi = blob.size() / rec; // records from hi have start > key
    while (lo < hi) {
      let mid = (lo + hi) / 2;
      let at = mid * rec;
      var s : Nat64 = 0;
      var k = 0;
      while (k < startLen) { s := (s << 8) | Nat.toNat64(Nat8.toNat(blob.get(at + k))); k += 1 };
      if (s <= k64) lo := mid + 1 else hi := mid;
    };
    if (lo == 0) null else ?(lo - 1);
  };

  func countryAt(blob : Blob, startLen : Nat, idx : Nat) : ?Text {
    let at = idx * (startLen + 2) + startLen;
    let a = blob.get(at);
    let b = blob.get(at + 1);
    if (a == 90 and b == 90) return null;
    func ch(x : Nat8) : Char = Nat32.toChar(Nat.toNat32(Nat8.toNat(x)));
    ?(Char.toText(ch(a)) # Char.toText(ch(b)));
  };

  func lookup4(table : Table, key : Nat) : ?Text {
    switch (find(table.v4, 4, key)) {
      case (?i) countryAt(table.v4, 4, i);
      case null null;
    };
  };

  /// The ISO country of an IP text; null for text that is not an IP, for "ZZ" and for an empty table.
  public func country(table : Table, ip : Text) : ?Text {
    switch (parseV4(ip)) {
      case (?k) return lookup4(table, k);
      case null {};
    };
    switch (parseV6(ip)) {
      case (?g) {
        if (g[0] == 0 and g[1] == 0 and g[2] == 0 and g[3] == 0 and g[4] == 0 and g[5] == 0xffff) {
          return lookup4(table, g[6] * 65536 + g[7]);
        };
        find6(table, ((g[0] * 65536 + g[1]) * 65536 + g[2]) * 65536 + g[3]);
      };
      case null null;
    };
  };

  /// Key of a country in the statistics for an IP text: its code, or `none` when there is no match.
  public let none : Text = "(none)";

  public func countryKey(table : Table, ip : Text) : Text {
    switch (country(table, ip)) {
      case (?c) c;
      case null none;
    };
  };

  /// The country code that the gateway sends in `X-Country-Code`, when it is 2 letters in A..Z and not "ZZ".
  public func gatewayCountry(header : ?Text) : ?Text {
    let ?h = header else return null;
    if (h.size() != 2 or h == "ZZ") return null;
    for (c in h.chars()) { if (c < 'A' or c > 'Z') return null };
    ?h;
  };

  /// Key of the country of a page view: the gateway country when it is valid, else the table country of `ip`.
  public func requestCountryKey(table : Table, header : ?Text, ip : Text) : Text {
    switch (gatewayCountry(header)) {
      case (?c) c;
      case null countryKey(table, ip);
    };
  };

  func find6(table : Table, key : Nat) : ?Text {
    switch (find(table.v6, 8, key)) {
      case (?i) countryAt(table.v6, 8, i);
      case null null;
    };
  };

  public type GeoInfo = { version : Text; ipv4Records : Nat; ipv6Records : Nat; bytes : Nat };

  public func info(table : Table) : GeoInfo = {
    version = table.version;
    ipv4Records = table.v4.size() / 6;
    ipv6Records = table.v6.size() / 10;
    bytes = table.v4.size() + table.v6.size();
  };

  // Upload of a new table by an owner: geo_begin, geo_chunk (in order), geo_commit. The functions are
  // pure: the actor keeps the pending upload and stores the table that commit returns.

  /// The chunks received so far and their total size in bytes.
  public type Upload = { version : Text; chunks : [Blob]; size : Nat };

  public let errInvalidVersion : Text = "invalid geo version";
  public let errNoUpload : Text = "no geo upload";
  public let errUnexpectedIndex : Text = "unexpected geo chunk index";
  public let errChunkTooLarge : Text = "geo chunk too large";
  public let errTableTooLarge : Text = "geo table too large";
  public let errShaMismatch : Text = "geo sha256 mismatch";
  public let errInvalidTable : Text = "invalid geo table";

  // "YYYY-MM": 4 digits, "-", month 01..12.
  func validVersion(v : Text) : Bool {
    let c = Iter.toArray<Char>(v.chars());
    if (c.size() != 7 or c[4] != '-') return false;
    for (i in [0, 1, 2, 3, 5, 6].vals()) {
      if (c[i] < '0' or c[i] > '9') return false;
    };
    let m = (c[5].toNat32() - 48) * 10 + (c[6].toNat32() - 48);
    m >= 1 and m <= 12;
  };

  /// A new empty upload for `version`.
  public func begin(version : Text) : Result.Result<Upload, Text> {
    if (not validVersion(version)) return #err errInvalidVersion;
    #ok { version; chunks = []; size = 0 };
  };

  /// Adds chunk `index`; a refused chunk leaves the upload as it was (the caller keeps it).
  public func chunk(upload : ?Upload, index : Nat, data : Blob) : Result.Result<Upload, Text> {
    let ?u = upload else return #err errNoUpload;
    if (index != u.chunks.size()) return #err errUnexpectedIndex;
    if (data.size() > maxChunkBytes) return #err errChunkTooLarge;
    if (u.size + data.size() > maxTableBytes) return #err errTableTooLarge;
    #ok { version = u.version; chunks = Array.concat(u.chunks, [data]); size = u.size + data.size() };
  };

  /// The table of a complete upload whose SHA-256 is `sha256`.
  public func commit(upload : ?Upload, sha256 : Blob) : Result.Result<Table, Text> {
    let ?u = upload else return #err errNoUpload;
    let digest = Sha256.new(#sha256);
    for (c in u.chunks.vals()) { digest.writeBlob(c) };
    if (digest.sum() != sha256) return #err errShaMismatch;
    let all = Array.flatten<Nat8>(Array.map<Blob, [Nat8]>(u.chunks, Blob.toArray));
    switch (fromBytes(u.version, Array.toBlob(all))) {
      case (?t) #ok t;
      case null #err errInvalidTable;
    };
  };
};
