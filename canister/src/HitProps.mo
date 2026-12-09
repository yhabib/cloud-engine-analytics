import Array "mo:core/Array";
import Blob "mo:core/Blob";
import Nat "mo:core/Nat";
import Nat8 "mo:core/Nat8";
import Nat64 "mo:core/Nat64";
import Text "mo:core/Text";
import VarArray "mo:core/VarArray";
import PureMap "mo:core/pure/Map";

/// The side list of the custom properties of one raw-hit block (one site, one day).
///
/// Each stored property is one entry (row index, name id, value id) packed into 35 bits
/// (row: bits 0..18, name id: bits 19..24, value id: bits 25..34) and stored in 5 bytes,
/// little-endian. Entries are in row order. Like the rows of `Hits`, the entries are written in
/// place into a growing `[var Nat8]` buffer (`active`) that is frozen into a `Blob` chunk when
/// it is full, and the partial buffer of a past day is frozen when the day changes. There is no
/// heap object and no text for each property. The tables that map ids to texts are in the
/// `tables` of the block (see `Hits`).
module {
  /// Bytes of one entry (35 bits).
  public let bytesPerEntry : Nat = 5;
  /// Entries in one frozen chunk: 65_000 bytes, inside one 64 KiB Wasm page.
  let chunkEntries : Nat = 13_000;
  let firstChunkEntries : Nat = 8;

  /// The entries of one block. `count` entries in all: the full chunks hold `chunkEntries` each and
  /// `active` holds the `count % chunkEntries` last ones (empty after the freeze of a past day).
  public type Side = {
    count : Nat;
    chunks : [Blob];
    active : [var Nat8];
  };

  /// Side lists by site, then day.
  public type State = PureMap.Map<Text, PureMap.Map<Nat, Side>>;

  public func empty() : State = PureMap.empty<Text, PureMap.Map<Nat, Side>>();

  func emptySide() : Side = { count = 0; chunks = []; active = [var] };

  /// Packs an entry into 35 bits. Fields are clamped to their width.
  public func pack(row : Nat, nameId : Nat, valueId : Nat) : Nat64 {
    let r = Nat.toNat64(Nat.min(row, 0x7FFFF));
    let n = Nat.toNat64(Nat.min(nameId, 0x3F));
    let v = Nat.toNat64(Nat.min(valueId, 0x3FF));
    r | (n << 19) | (v << 25);
  };

  /// The side list of `(site, day)`; null when there is none.
  public func get(s : State, site : Text, day : Nat) : ?Side {
    switch (PureMap.get(s, Text.compare, site)) {
      case null null;
      case (?ds) PureMap.get(ds, Nat.compare, day);
    };
  };

  /// The number of entries of `(site, day)`.
  public func size(s : State, site : Text, day : Nat) : Nat {
    switch (get(s, site, day)) {
      case (?x) x.count;
      case null 0;
    };
  };

  /// Appends one entry to the side list of `(site, day)`. Mutates the active buffer in place:
  /// callers must keep the returned State and never reuse `s`.
  public func add(s : State, site : Text, day : Nat, row : Nat, nameId : Nat, valueId : Nat) : State {
    let ds = switch (PureMap.get(s, Text.compare, site)) {
      case (?x) x;
      case null PureMap.empty<Nat, Side>();
    };
    let side = switch (PureMap.get(ds, Nat.compare, day)) {
      case (?x) x;
      case null emptySide();
    };
    let slot = side.count % chunkEntries;
    let needed = (slot + 1) * bytesPerEntry;
    let active = if (side.active.size() >= needed) side.active else {
      let old = side.active;
      let size = Nat.min(Nat.max(old.size() * 2, firstChunkEntries * bytesPerEntry), chunkEntries * bytesPerEntry);
      let grown = VarArray.repeat<Nat8>(0, size);
      var i = 0;
      while (i < old.size()) { grown[i] := old[i]; i += 1 };
      grown;
    };
    var w = pack(row, nameId, valueId);
    var k = 0;
    while (k < bytesPerEntry) {
      active[slot * bytesPerEntry + k] := Nat64.toNat8(w & 0xFF);
      w >>= 8;
      k += 1;
    };
    let chunks = if (slot + 1 == chunkEntries) Array.concat(side.chunks, [VarArray.toBlob(active)]) else side.chunks;
    let nside : Side = { count = side.count + 1; chunks; active };
    PureMap.add(s, Text.compare, site, PureMap.add(ds, Nat.compare, day, nside));
  };

  /// The side list with its partial buffer frozen into a chunk trimmed to its entries.
  func freeze(x : Side) : Side {
    if (x.active.size() == 0) return x;
    let rem = x.count % chunkEntries;
    let chunks = if (rem == 0) x.chunks else {
      let bytes = Array.tabulate<Nat8>(rem * bytesPerEntry, func(i) = x.active[i]);
      Array.concat(x.chunks, [Array.toBlob(bytes)]);
    };
    { x with chunks; active = [var] };
  };

  /// Keeps the side lists of `site` for the days where `keep(day)` is true (the days that still
  /// have a block), and freezes the active buffer of those before `today`. Other sites stay.
  public func retainSite(s : State, site : Text, keep : Nat -> Bool, today : Nat) : State {
    let ds = switch (PureMap.get(s, Text.compare, site)) {
      case null return s;
      case (?x) x;
    };
    var kept = PureMap.empty<Nat, Side>();
    for ((d, x) in PureMap.entries(ds)) {
      if (keep(d)) {
        kept := PureMap.add(kept, Nat.compare, d, if (d < today) freeze(x) else x);
      };
    };
    if (PureMap.isEmpty(kept)) PureMap.remove(s, Text.compare, site) else PureMap.add(s, Text.compare, site, kept);
  };

  /// `retainSite` for every site; `keep(site, day)`.
  public func retain(s : State, keep : (Text, Nat) -> Bool, today : Nat) : State {
    var out = s;
    for ((site, _) in PureMap.entries(s)) {
      out := retainSite(out, site, func(d) = keep(site, d), today);
    };
    out;
  };

  /// Drops every side list of `site`.
  public func deleteSite(s : State, site : Text) : State = PureMap.remove(s, Text.compare, site);

  /// The entries of a side list as three columns: entry i is row `rows[i]`, name id `names[i]`,
  /// value id `values[i]`. Entries are in row order.
  public type Columns = { rows : [var Nat]; names : [var Nat]; values : [var Nat] };

  /// Decodes the side list `side` (null: none) into columns, one frozen chunk at a time, then the
  /// active buffer. One pass over the bytes; no allocation per entry. Empty columns for null.
  public func columns(side : ?Side) : Columns {
    let n = switch (side) {
      case (?x) x.count;
      case null 0;
    };
    let rows = VarArray.repeat<Nat>(0, n);
    let names = VarArray.repeat<Nat>(0, n);
    let values = VarArray.repeat<Nat>(0, n);
    let ?x = side else return { rows; names; values };
    var i = 0;
    func put(w : Nat64) {
      rows[i] := Nat64.toNat(w & 0x7FFFF);
      names[i] := Nat64.toNat((w >> 19) & 0x3F);
      values[i] := Nat64.toNat((w >> 25) & 0x3FF);
      i += 1;
    };
    let b = Nat8.toNat64;
    var c = 0;
    while (c < x.chunks.size() and i < n) {
      let bytes = Blob.toArray(x.chunks[c]);
      var off = 0;
      var k = 0;
      while (k < chunkEntries and i < n) {
        put(b(bytes[off]) | (b(bytes[off + 1]) << 8) | (b(bytes[off + 2]) << 16) | (b(bytes[off + 3]) << 24) | (b(bytes[off + 4]) << 32));
        off += bytesPerEntry;
        k += 1;
      };
      c += 1;
    };
    var off = 0;
    while (i < n) {
      let a = x.active;
      put(b(a[off]) | (b(a[off + 1]) << 8) | (b(a[off + 2]) << 16) | (b(a[off + 3]) << 24) | (b(a[off + 4]) << 32));
      off += bytesPerEntry;
    };
    { rows; names; values };
  };
}
