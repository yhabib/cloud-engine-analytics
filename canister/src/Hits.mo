import Array "mo:core/Array";
import Blob "mo:core/Blob";
import Int "mo:core/Int";
import Iter "mo:core/Iter";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Nat8 "mo:core/Nat8";
import Nat64 "mo:core/Nat64";
import Text "mo:core/Text";
import VarArray "mo:core/VarArray";
import PureMap "mo:core/pure/Map";
import HitProps "HitProps";
import HitRevenue "HitRevenue";
import SiteKeys "SiteKeys";
import Visitor "Visitor";

module {
  /// Most rows stored in one block (one site, one day).
  public let maxRowsPerDay : Nat = 500_000;
  /// Retention window in days: a block of day d is kept while d + retentionDays > today.
  public let retentionDays : Nat = 90;
  /// Most distinct event-name ids, and most distinct event-value ids, in one block before "(other)".
  public let maxEventIds : Nat = 1000;
  /// Most rows a `filtered_stats` call may scan in the blocks of its read range. Set from
  /// `bench/filtered-stats.bench.mo`: the scan of this many rows in 90 blocks, with two filters,
  /// uses about 1.87 billion instructions (1.94 billion with the recut), with a country in each row, below the 2 billion the bench allows.
  public let maxScanRows : Nat = 100_000;

  /// Largest value stored in the minute field (clamped).
  public let maxMinute : Nat = 1560;
  /// Largest value stored in the 12-bit session field (saturated).
  public let maxSession : Nat = 4095;

  let maxVisitor : Nat = 131_071; // 17 bits
  let maxId : Nat = 1023; // 10 bits
  let other : Text = "(other)";
  let none : Text = "(none)";
  let secPerDay : Nat = 86_400;
  let nsPerSec : Nat64 = 1_000_000_000;

  // Version 1 row format (versions 1..3; see version 4 below): 170 bits packed into 3 words (w0: 60 bits, w1: 60 bits, w2: 50 bits)
  // and serialized little-endian into 23 bytes per row (8 + 8 + 7 bytes).
  // Rows are written in place into a mutable `[var Nat8]` buffer (`active`; one heap word
  // for each element, so 8 heap bytes for each row byte). It grows by doubling from 8 rows
  // up to `chunkRows` rows. Once full, it is frozen into a compact `Blob` (1 byte/byte)
  // and appended to `chunks`, then `active` is reused in place. `resetDay` freezes the
  // partial buffer of every block of a past day into a Blob trimmed to its rows.
  //
  // Dimension numbers (keys of `Block.tables`):
  //   0: path         1: referrer     2: utmSource    3: utmMedium    4: utmCampaign
  //   5: ref          6: device       7: browser      8: os           9: language
  //  10: timeZone    11: eventName   12: eventValue
  //
  // Word 0 (60 bits -> bytes 0..7, little-endian):
  //   bits  0..10 (11 bits): minute     (0..1560, clamped to 1560)
  //   bits 11..27 (17 bits): visitor    (0..100000, clamped to 131071)
  //   bits 28..39 (12 bits): session    (0..4095, saturated at 4095)
  //   bits 40..49 (10 bits): dim 0  path
  //   bits 50..59 (10 bits): dim 1  referrer
  //
  // Word 1 (60 bits -> bytes 8..15, little-endian):
  //   bits  0.. 9 (10 bits): dim 2  utmSource
  //   bits 10..19 (10 bits): dim 3  utmMedium
  //   bits 20..29 (10 bits): dim 4  utmCampaign
  //   bits 30..39 (10 bits): dim 5  ref
  //   bits 40..49 (10 bits): dim 6  device
  //   bits 50..59 (10 bits): dim 7  browser
  //
  // Word 2 (50 bits -> bytes 16..22, little-endian):
  //   bits  0.. 9 (10 bits): dim 8  os
  //   bits 10..19 (10 bits): dim 9  language
  //   bits 20..29 (10 bits): dim 10 timeZone
  //   bits 30..39 (10 bits): dim 11 eventName  (0 = page view)
  //   bits 40..49 (10 bits): dim 12 eventValue (0 = no value)
  //
  // Version 2 blocks (all blocks created from the custom-properties change on) have the same row
  // format and may also have properties: dimension 13 maps property names to ids 1..32
  // (`maxPropNames`), and the values of name id i are in dimension 13 + i (ids 1..1000, then the
  // "(other)" id for every new value). The entries (row, name id, value id) are in the side list
  // of `HitProps`, outside the block. A version-1 block has no properties and never gets any.
  //
  // Version 3 blocks (the blocks created by the revenue-on-goals change on) keep everything
  // version 2 has and may also have revenue on custom event rows: dimension 46 (`dimCurrency`)
  // maps currency texts to ids 1..1000 (`maxCurrencies`; a new currency beyond that is not
  // stored). The entries (row, currency id, amount in thousandths) are in the side list of
  // `HitRevenue`, outside the block. Version 1 and 2 blocks have no revenue and never get any.
  //
  // Version 4 blocks (all blocks created from the country change on) keep everything version 3
  // has, but a row is 24 bytes: words 0 and 1 are the same, and word 2 is written and read as
  // 8 bytes (still below 2^60):
  //   bits 50..59 (10 bits): country id (0 = "(none)", not in the table)
  // Dimension 64 (`dimCountry`) maps country keys (2-letter codes) to ids 1..1023; a new key
  // beyond `maxEventIds` becomes "(other)". Version 1..3 blocks keep 23-byte rows (2840 rows per
  // chunk), and their country id reads as 0. A version-4 chunk holds 2730 rows (65_520 bytes).
  let versionV2 : Nat = 2;
  let versionV3 : Nat = 3;
  let versionV4 : Nat = 4;
  let bytesPerRowV1 : Nat = 23;
  let bytesPerRowV4 : Nat = 24;
  // 2840 * 23 = 65_320 bytes: fits inside one 64 KiB Wasm page with < 0.4% overhead.
  let chunkRows : Nat = 2840;
  // 2730 * 24 = 65_520 bytes: fits inside one 64 KiB Wasm page.
  let chunkRowsV4 : Nat = 2730;
  let firstChunkRows : Nat = 8;

  public let dimPath : Nat = 0;
  public let dimReferrer : Nat = 1;
  public let dimUtmSource : Nat = 2;
  public let dimUtmMedium : Nat = 3;
  public let dimUtmCampaign : Nat = 4;
  public let dimRef : Nat = 5;
  public let dimDevice : Nat = 6;
  public let dimBrowser : Nat = 7;
  public let dimOs : Nat = 8;
  public let dimLanguage : Nat = 9;
  public let dimTimeZone : Nat = 10;
  public let dimEventName : Nat = 11;
  public let dimEventValue : Nat = 12;
  /// Property names of a version-2+ block (ids 1..`maxPropNames`); the values of name id i are in
  /// dimension `dimPropName + i`.
  public let dimPropName : Nat = 13;
  /// Most property names in one block; a property with a new name beyond it is not stored.
  public let maxPropNames : Nat = 32;
  /// Currency texts of a version-3 block (ids 1..`maxCurrencies`); a currency beyond it is not stored.
  public let dimCurrency : Nat = 46;
  /// Country keys of a version-4 block (ids 1..1023); id 0 is "(none)" and is not in the table.
  public let dimCountry : Nat = 64;
  /// Most distinct currency texts in one block; a new currency beyond it is not stored.
  public let maxCurrencies : Nat = 1000;
  /// Largest revenue amount stored (in thousandths of a unit).
  let maxRevenueAmount : Nat = 1_000_000_000_000;

  type Tables = PureMap.Map<Nat, PureMap.Map<Text, Nat>>;

  public type Block = {
    start : Nat;
    version : Nat;
    count : Nat;
    full : Bool;
    nextVisitor : Nat;
    /// Frozen full chunks of `rowsPerChunk(version) * rowBytes(version)` bytes each.
    chunks : [Blob];
    /// Mutable buffer for the partial trailing chunk (`count % chunkRows` rows), empty until first write.
    active : [var Nat8];
    tables : Tables;
  };

  type Days = PureMap.Map<Nat, Block>;

  /// "site\nvisitor" -> (visitorNumber, sessionNumber) for the current day only
  type Numbers = PureMap.Map<Text, (Nat, Nat)>;

  /// Site -> its visitor numbers. A reset of a site drops one entry.
  public type Visitors = PureMap.Map<Text, Numbers>;

  /// Raw hit blocks by site and day, plus the visitor numbers of the current day of each site.
  public type State = {
    sites : PureMap.Map<Text, Days>;
    visitors : Visitors;
    day : Nat;
  };

  /// The stored form of the raw hits. `visitors` holds the numbers of all sites up to v0.2.2. It
  /// stays for the stable signature and is empty after the upgrade (`splitV1`).
  public type StateV1 = {
    sites : PureMap.Map<Text, Days>;
    visitors : Numbers;
    day : Nat;
  };

  public func emptyV1() : StateV1 = { sites = PureMap.empty(); visitors = PureMap.empty(); day = 0 };

  /// Moves the visitor numbers of all sites out of the shared map of `old`: `old` without numbers,
  /// and `visitors` with the numbers of each site of `old`.
  public func splitV1(old : StateV1, visitors : Visitors) : (StateV1, Visitors) {
    var out = visitors;
    for ((site, numbers) in PureMap.entries(SiteKeys.splitMap(old.visitors))) {
      out := PureMap.add(out, Text.compare, site, numbers);
    };
    ({ old with visitors = PureMap.empty<Text, (Nat, Nat)>() }, out);
  };

  /// The visitor numbers of `site` (empty when it has none).
  public func numbers(s : State, site : Text) : Numbers {
    switch (PureMap.get(s.visitors, Text.compare, site)) { case (?x) x; case null PureMap.empty<Text, (Nat, Nat)>() };
  };

  public func empty() : State = {
    sites = PureMap.empty<Text, Days>();
    visitors = PureMap.empty<Text, Numbers>();
    day = 0;
  };

  public type Input = {
    path : Text;
    referrer : Text;
    utmSource : Text;
    utmMedium : Text;
    utmCampaign : Text;
    ref : Text;
    device : Text;
    browser : Text;
    os : Text;
    language : Text;
    timeZone : Text;
    eventName : Text;
    eventValue : Text;
  };

  public type RawHitDay = { day : Nat; rows : Nat; full : Bool };

  /// Unpacked row with numeric dimension ids (for tests).
  public type RawRow = {
    minute : Nat;
    path : Nat;
    referrer : Nat;
    utmSource : Nat;
    utmMedium : Nat;
    utmCampaign : Nat;
    ref : Nat;
    device : Nat;
    browser : Nat;
    os : Nat;
    language : Nat;
    timeZone : Nat;
    eventName : Nat;
    eventValue : Nat;
    visitor : Nat;
    session : Nat;
  };

  /// Unpacked row with dimension ids resolved back to text keys (for tests).
  public type Row = {
    minute : Nat;
    path : Text;
    referrer : Text;
    utmSource : Text;
    utmMedium : Text;
    utmCampaign : Text;
    ref : Text;
    device : Text;
    browser : Text;
    os : Text;
    language : Text;
    timeZone : Text;
    eventName : Text;
    eventValue : Text;
    visitor : Nat;
    session : Nat;
  };

  func emptyBlock(startSec : Nat) : Block = {
    start = startSec;
    version = versionV4;
    count = 0;
    full = false;
    nextVisitor = 1;
    chunks = [];
    active = [var];
    tables = PureMap.empty<Nat, PureMap.Map<Text, Nat>>();
  };

  func rowBytes(version : Nat) : Nat = if (version >= versionV4) bytesPerRowV4 else bytesPerRowV1;
  func rowsPerChunk(version : Nat) : Nat = if (version >= versionV4) chunkRowsV4 else chunkRows;
  // Bytes of word 2: 8 in a version-4 block, 7 before.
  func w2Bytes(version : Nat) : Nat = if (version >= versionV4) 8 else 7;

  func clamp(x : Nat, hi : Nat) : Nat = if (x > hi) hi else x;

  /// Minutes elapsed since `startSec` (Unix seconds), clamped to [0, maxMinute].
  public func minuteOf(startSec : Nat, nowNs : Int) : Nat {
    if (nowNs < 0) return 0;
    // `Nat64`, because each division of an `Int` or a `Nat` allocates about 270 bytes, and this runs for each hit.
    let nowSec = Nat.toNat64(Int.abs(nowNs)) / nsPerSec;
    let start = Nat.toNat64(startSec);
    if (nowSec < start) return 0;
    clamp(Nat64.toNat((nowSec - start) / 60), maxMinute);
  };

  /// Packs a version-1 row into three 64-bit words (<= 60 bits each).
  public func packRow(r : RawRow) : (Nat64, Nat64, Nat64) {
    let m = Nat.toNat64(clamp(r.minute, maxMinute));
    let v = Nat.toNat64(clamp(r.visitor, maxVisitor));
    let sess = Nat.toNat64(clamp(r.session, maxSession));
    let d0 = Nat.toNat64(clamp(r.path, maxId));
    let d1 = Nat.toNat64(clamp(r.referrer, maxId));
    let d2 = Nat.toNat64(clamp(r.utmSource, maxId));
    let d3 = Nat.toNat64(clamp(r.utmMedium, maxId));
    let d4 = Nat.toNat64(clamp(r.utmCampaign, maxId));
    let d5 = Nat.toNat64(clamp(r.ref, maxId));
    let d6 = Nat.toNat64(clamp(r.device, maxId));
    let d7 = Nat.toNat64(clamp(r.browser, maxId));
    let d8 = Nat.toNat64(clamp(r.os, maxId));
    let d9 = Nat.toNat64(clamp(r.language, maxId));
    let d10 = Nat.toNat64(clamp(r.timeZone, maxId));
    let d11 = Nat.toNat64(clamp(r.eventName, maxId));
    let d12 = Nat.toNat64(clamp(r.eventValue, maxId));

    let w0 : Nat64 = m | (v << 11) | (sess << 28) | (d0 << 40) | (d1 << 50);
    let w1 : Nat64 = d2 | (d3 << 10) | (d4 << 20) | (d5 << 30) | (d6 << 40) | (d7 << 50);
    let w2 : Nat64 = d8 | (d9 << 10) | (d10 << 20) | (d11 << 30) | (d12 << 40);
    (w0, w1, w2);
  };

  /// Unpacks three version-1 words back into a RawRow.
  public func unpackRow(w0 : Nat64, w1 : Nat64, w2 : Nat64) : RawRow {
    let m10 : Nat64 = 0x3FF;
    let m11 : Nat64 = 0x7FF;
    let m12 : Nat64 = 0xFFF;
    let m17 : Nat64 = 0x1FFFF;
    {
      minute = Nat64.toNat(w0 & m11);
      visitor = Nat64.toNat((w0 >> 11) & m17);
      session = Nat64.toNat((w0 >> 28) & m12);
      path = Nat64.toNat((w0 >> 40) & m10);
      referrer = Nat64.toNat((w0 >> 50) & m10);
      utmSource = Nat64.toNat(w1 & m10);
      utmMedium = Nat64.toNat((w1 >> 10) & m10);
      utmCampaign = Nat64.toNat((w1 >> 20) & m10);
      ref = Nat64.toNat((w1 >> 30) & m10);
      device = Nat64.toNat((w1 >> 40) & m10);
      browser = Nat64.toNat((w1 >> 50) & m10);
      os = Nat64.toNat(w2 & m10);
      language = Nat64.toNat((w2 >> 10) & m10);
      timeZone = Nat64.toNat((w2 >> 20) & m10);
      eventName = Nat64.toNat((w2 >> 30) & m10);
      eventValue = Nat64.toNat((w2 >> 40) & m10);
    };
  };

  func writeLE(buf : [var Nat8], off : Nat, w : Nat64, count : Nat) {
    var v = w;
    var i = 0;
    while (i < count) {
      buf[off + i] := Nat64.toNat8(v & 0xFF);
      v >>= 8;
      i += 1;
    };
  };

  func readLE(buf : [Nat8], off : Nat, count : Nat) : Nat64 {
    let b = Nat8.toNat64;
    if (count == 8) {
      b(buf[off]) | (b(buf[off + 1]) << 8) | (b(buf[off + 2]) << 16) | (b(buf[off + 3]) << 24) | (b(buf[off + 4]) << 32) | (b(buf[off + 5]) << 40) | (b(buf[off + 6]) << 48) | (b(buf[off + 7]) << 56);
    } else {
      b(buf[off]) | (b(buf[off + 1]) << 8) | (b(buf[off + 2]) << 16) | (b(buf[off + 3]) << 24) | (b(buf[off + 4]) << 32) | (b(buf[off + 5]) << 40) | (b(buf[off + 6]) << 48);
    };
  };

  func readLEVar(buf : [var Nat8], off : Nat, count : Nat) : Nat64 {
    let b = Nat8.toNat64;
    if (count == 8) {
      b(buf[off]) | (b(buf[off + 1]) << 8) | (b(buf[off + 2]) << 16) | (b(buf[off + 3]) << 24) | (b(buf[off + 4]) << 32) | (b(buf[off + 5]) << 40) | (b(buf[off + 6]) << 48) | (b(buf[off + 7]) << 56);
    } else {
      b(buf[off]) | (b(buf[off + 1]) << 8) | (b(buf[off + 2]) << 16) | (b(buf[off + 3]) << 24) | (b(buf[off + 4]) << 32) | (b(buf[off + 5]) << 40) | (b(buf[off + 6]) << 48);
    };
  };

  func internDim(tables : Tables, dim : Nat, key : Text, capped : Bool) : (Tables, Nat) {
    if (capped and key == "") return (tables, 0);
    let t = switch (PureMap.get(tables, Nat.compare, dim)) {
      case (?m) m;
      case null PureMap.empty<Text, Nat>();
    };
    switch (PureMap.get(t, Text.compare, key)) {
      case (?id) (tables, id);
      case null {
        let actualKey = if (capped and PureMap.size(t) >= maxEventIds) other else key;
        if (actualKey != key) {
          switch (PureMap.get(t, Text.compare, actualKey)) {
            case (?id) return (tables, id);
            case null {};
          };
        };
        let id = PureMap.size(t) + 1;
        let t1 = PureMap.add(t, Text.compare, actualKey, id);
        (PureMap.add(tables, Nat.compare, dim, t1), id);
      };
    };
  };

  func oldestDay(today : Nat) : Nat {
    if (today + 1 > retentionDays) today + 1 - retentionDays else 0;
  };

  func needsPrune(sites : PureMap.Map<Text, Days>, oldest : Nat) : Bool {
    if (oldest == 0) return false;
    for ((_, ds) in PureMap.entries(sites)) {
      switch (PureMap.entries(ds).next()) {
        case (?(d, _)) if (d < oldest) return true;
        case _ {};
      };
    };
    false;
  };

  func prune(s : State, today : Nat) : State {
    let oldest = oldestDay(today);
    if (not needsPrune(s.sites, oldest)) return s;
    var sites = PureMap.empty<Text, Days>();
    for ((site, ds) in PureMap.entries(s.sites)) {
      let kept = PureMap.filter<Nat, Block>(ds, Nat.compare, func(d, _) = d >= oldest);
      if (not PureMap.isEmpty(kept)) sites := PureMap.add(sites, Text.compare, site, kept);
    };
    { s with sites };
  };

  /// If `today > s.day`: drops the whole visitor map and advances `s.day`.
  /// Always drops every block with `day + retentionDays <= today`, and sites left empty.
  /// Idempotent.
  public func resetDay(s : State, today : Nat) : State {
    if (today > s.day) {
      // Day change: the only time past-day buffers need freezing (not on every hit).
      let s1 = { s with day = today; visitors = PureMap.empty<Text, Numbers>() };
      freezeOld(prune(s1, today), today);
    } else prune(s, today);
  };

  // Freezes the partial buffer of every block of a past day into a Blob trimmed to its
  // rows, so a kept block holds one row size (23 or 24 bytes) per row. Today's block keeps its buffer.
  func freezeOld(s : State, today : Nat) : State {
    var changed = false;
    let sites = PureMap.map<Text, PureMap.Map<Nat, Block>, PureMap.Map<Nat, Block>>(
      s.sites,
      func(_, ds) = PureMap.map<Nat, Block, Block>(
        ds,
        func(d, b) {
          if (d >= today or b.active.size() == 0) return b;
          changed := true;
          let rem = b.count % rowsPerChunk(b.version);
          let chunks = if (rem == 0) b.chunks else {
            let bytes = Array.tabulate<Nat8>(rem * rowBytes(b.version), func(i) = b.active[i]);
            Array.concat(b.chunks, [Array.toBlob(bytes)]);
          };
          { b with chunks; active = [var] };
        },
      ),
    );
    if changed { { s with sites } } else s;
  };

  /// The per-site reset: `dropNumbers` and `pruneSite`.
  public func resetSite(s : State, site : Text, today : Nat) : State {
    pruneSite(dropNumbers(s, site), site, today);
  };

  /// Drops the visitor numbers of `site`.
  public func dropNumbers(s : State, site : Text) : State {
    { s with visitors = PureMap.remove(s.visitors, Text.compare, site) };
  };

  /// Freezes the partial buffers of `site` of days before `today`, drops its blocks older than
  /// `oldestDay(today)`, and removes the site when no block is left. The visitor numbers, other
  /// sites and `day` stay.
  public func pruneSite(s : State, site : Text, today : Nat) : State {
    let ds = switch (PureMap.get(s.sites, Text.compare, site)) {
      case null return s;
      case (?x) x;
    };
    let oldest = oldestDay(today);
    var kept = PureMap.empty<Nat, Block>();
    for ((d, b) in PureMap.entries(ds)) {
      if (d >= oldest) {
        let nb : Block = if (d >= today or b.active.size() == 0) b else {
          let rem = b.count % rowsPerChunk(b.version);
          let chunks = if (rem == 0) b.chunks else {
            let bytes = Array.tabulate<Nat8>(rem * rowBytes(b.version), func(i) = b.active[i]);
            Array.concat(b.chunks, [Array.toBlob(bytes)]);
          };
          { b with chunks; active = [var] };
        };
        kept := PureMap.add(kept, Nat.compare, d, nb);
      };
    };
    let sites = if (PureMap.isEmpty(kept)) PureMap.remove(s.sites, Text.compare, site) else PureMap.add(s.sites, Text.compare, site, kept);
    { s with sites };
  };

  /// Drops every block of `site` and its visitor numbers.
  public func deleteSite(s : State, site : Text) : State {
    {
      dropNumbers(s, site) with
      sites = PureMap.remove(s.sites, Text.compare, site);
    };
  };

  /// One entry for each kept block of `site`, ascending by day; [] for a site with no blocks.
  public func days(s : State, site : Text) : [RawHitDay] {
    switch (PureMap.get(s.sites, Text.compare, site)) {
      case null [];
      case (?ds) {
        Iter.toArray(
          Iter.map<(Nat, Block), RawHitDay>(
            PureMap.entries(ds),
            func((d, b)) : RawHitDay = { day = d; rows = b.count; full = b.full },
          )
        );
      };
    };
  };

  /// One kept block of a site: its day, row count, `full` flag and the block itself.
  public type BlockRef = { day : Nat; count : Nat; full : Bool; block : Block };

  /// The oldest kept block day of `site`; null when the site has no block.
  public func firstDay(s : State, site : Text) : ?Nat {
    switch (PureMap.get(s.sites, Text.compare, site)) {
      case null null;
      case (?ds) switch (PureMap.entries(ds).next()) {
        case (?(d, _)) ?d;
        case null null;
      };
    };
  };

  /// The blocks of `site` with day in [from, to], ascending by day.
  public func blocksIn(s : State, site : Text, from : Nat, to : Nat) : [BlockRef] {
    switch (PureMap.get(s.sites, Text.compare, site)) {
      case null [];
      case (?ds) {
        let out = List.empty<BlockRef>();
        for ((d, b) in PureMap.entries(ds)) {
          if (d >= from and d <= to) List.add(out, { day = d; count = b.count; full = b.full; block = b });
        };
        List.toArray(out);
      };
    };
  };

  /// The id of `key` in dimension table `dim` of the block; null when the table does not hold it.
  public func idOf(b : Block, dim : Nat, key : Text) : ?Nat {
    switch (PureMap.get(b.tables, Nat.compare, dim)) {
      case null null;
      case (?t) PureMap.get(t, Text.compare, key);
    };
  };

  /// The number of ids of dimension table `dim` (the largest id).
  public func tableSize(b : Block, dim : Nat) : Nat {
    switch (PureMap.get(b.tables, Nat.compare, dim)) {
      case null 0;
      case (?t) PureMap.size(t);
    };
  };

  /// The text of `id` in dimension table `dim`; "" for id 0 or an unknown id.
  public func textOf(b : Block, dim : Nat, id : Nat) : Text = lookup(invertTable(b.tables, dim), id);

  /// The texts of dimension table `dim` indexed by id (index 0 is "").
  public func textsOf(b : Block, dim : Nat) : [Text] {
    let out = VarArray.repeat<Text>("", tableSize(b, dim) + 1);
    switch (PureMap.get(b.tables, Nat.compare, dim)) {
      case null {};
      case (?t) PureMap.forEach<Text, Nat>(t, func(k, id) { if (id < out.size()) out[id] := k });
    };
    VarArray.toArray(out);
  };

  /// The rows of a block as three columns of packed words (row i is `w0[i], w1[i], w2[i]`;
  /// each word is below 2^60, so it is an unboxed `Nat`). Read fields with the `*Of` functions.
  public type Columns = { w0 : [var Nat]; w1 : [var Nat]; w2 : [var Nat] };

  /// Decodes all rows of the block, one frozen chunk at a time, into columns. One pass over
  /// the bytes; no allocation per row.
  public func columns(b : Block) : Columns {
    let n = b.count;
    let w0 = VarArray.repeat<Nat>(0, n);
    let w1 = VarArray.repeat<Nat>(0, n);
    let w2 = VarArray.repeat<Nat>(0, n);
    let rb = rowBytes(b.version);
    let rpc = rowsPerChunk(b.version);
    let wb = w2Bytes(b.version);
    var i = 0;
    var c = 0;
    while (c < b.chunks.size() and i < n) {
      let bytes = Blob.toArray(b.chunks[c]);
      var off = 0;
      var k = 0;
      while (k < rpc and i < n) {
        w0[i] := Nat64.toNat(readLE(bytes, off, 8));
        w1[i] := Nat64.toNat(readLE(bytes, off + 8, 8));
        w2[i] := Nat64.toNat(readLE(bytes, off + 16, wb));
        off += rb;
        i += 1;
        k += 1;
      };
      c += 1;
    };
    var off = 0;
    while (i < n) {
      w0[i] := Nat64.toNat(readLEVar(b.active, off, 8));
      w1[i] := Nat64.toNat(readLEVar(b.active, off + 8, 8));
      w2[i] := Nat64.toNat(readLEVar(b.active, off + 16, wb));
      off += rb;
      i += 1;
    };
    { w0; w1; w2 };
  };

  /// Minute of a word 0.
  public func minuteOfWord(w0 : Nat) : Nat = Nat64.toNat(Nat.toNat64(w0) & 0x7FF);
  /// Visitor number of a word 0 (0 = no session).
  public func visitorOfWord(w0 : Nat) : Nat = Nat64.toNat((Nat.toNat64(w0) >> 11) & 0x1FFFF);
  /// Session number of a word 0.
  public func sessionOfWord(w0 : Nat) : Nat = Nat64.toNat((Nat.toNat64(w0) >> 28) & 0xFFF);
  /// Event-name id of a word 2 (0 = page view).
  public func eventNameOfWord(w2 : Nat) : Nat = Nat64.toNat((Nat.toNat64(w2) >> 30) & 0x3FF);
  /// Event-value id of a word 2 (0 = no value).
  public func eventValueOfWord(w2 : Nat) : Nat = Nat64.toNat((Nat.toNat64(w2) >> 40) & 0x3FF);
  /// Country id of a word 2 of a version-4 block; 0 ("(none)") for the words of older blocks.
  public func countryOfWord(w2 : Nat) : Nat = Nat64.toNat((Nat.toNat64(w2) >> 50) & 0x3FF);
  /// The country key of `id` in the block; "(none)" for id 0 or an unknown id.
  public func countryText(b : Block, id : Nat) : Text {
    if (id == 0) return none;
    let t = textOf(b, dimCountry, id);
    if (t == "") none else t;
  };
  /// The country keys of the block indexed by id (index 0 is "(none)").
  public func countryTexts(b : Block) : [Text] {
    let ts = textsOf(b, dimCountry);
    Array.tabulate<Text>(ts.size(), func(i) = if (i == 0) none else ts[i]);
  };
  /// The id of country key `key` in the block: 0 for "(none)", null when the block has no such key.
  public func countryIdOf(b : Block, key : Text) : ?Nat {
    if (key == none) return ?0;
    idOf(b, dimCountry, key);
  };

  /// The id of dimension `dim` (0..10) of a row, from its three words.
  public func dimOfWords(dim : Nat, w0 : Nat, w1 : Nat, w2 : Nat) : Nat {
    let w : Nat64 = if (dim < 2) Nat.toNat64(w0) >> Nat.toNat64(40 + dim * 10) else if (dim < 8) Nat.toNat64(w1) >> Nat.toNat64((dim - 2) * 10) else Nat.toNat64(w2) >> Nat.toNat64((dim - 8) * 10);
    Nat64.toNat(w & 0x3FF);
  };

  /// Records one raw hit row. Mutates the active chunk buffer in place: callers must
  /// keep the returned State and never reuse `s`.
  public func record(
    s : State,
    site : Text,
    visitor : Text,
    nowNs : Int,
    input : Input,
    newSession : Bool,
    maxRows : Nat,
  ) : State {
    let d = Visitor.dayOf(nowNs);
    recordOn(resetDay(s, d), site, visitor, nowNs, d, d * secPerDay, input, newSession, maxRows);
  };

  /// `record` without the day-change step: records into the block of `today` (the day of the
  /// site); a new block starts at `startSec`, and a row's minute counts from the block start.
  /// Same in-place buffer rule as `record`.
  public func recordOn(
    s : State,
    site : Text,
    visitor : Text,
    nowNs : Int,
    today : Nat,
    startSec : Nat,
    input : Input,
    newSession : Bool,
    maxRows : Nat,
  ) : State {
    let (s1, _) = recordWithProps(s, HitProps.empty(), site, visitor, nowNs, today, startSec, input, newSession, maxRows, []);
    s1;
  };

  /// `recordOn` that also stores the custom properties `props` (name, value) of the row in the
  /// side list `side`, and returns both states. Only a stored row of an event (`eventName != ""`)
  /// in a version-2+ block gets properties; a property whose name is the 33rd new name of the block
  /// is not stored; a value beyond 1000 distinct values of a name becomes "(other)". Same
  /// in-place buffer rule as `record`, for the rows and for the side list.
  public func recordWithProps(
    s : State,
    side : HitProps.State,
    site : Text,
    visitor : Text,
    nowNs : Int,
    today : Nat,
    startSec : Nat,
    input : Input,
    newSession : Bool,
    maxRows : Nat,
    props : [(Text, Text)],
  ) : (State, HitProps.State) {
    let (s1, p1, _) = recordCore(s, side, HitRevenue.empty(), site, visitor, nowNs, today, startSec, input, none, newSession, maxRows, props, null);
    (s1, p1);
  };

  /// `recordWithProps` with the country key `country` of the page view (see `Country.fromHeader`),
  /// stored in the row of a version-4 block (an older block keeps 23-byte rows and reads
  /// "(none)"). "(none)" is stored as id 0; a new key beyond `maxEventIds` ids becomes "(other)".
  public func recordWithCountry(
    s : State,
    side : HitProps.State,
    site : Text,
    visitor : Text,
    nowNs : Int,
    today : Nat,
    startSec : Nat,
    input : Input,
    country : Text,
    newSession : Bool,
    maxRows : Nat,
    props : [(Text, Text)],
  ) : (State, HitProps.State) {
    let (s1, p1, _) = recordCore(s, side, HitRevenue.empty(), site, visitor, nowNs, today, startSec, input, country, newSession, maxRows, props, null);
    (s1, p1);
  };

  /// `recordWithProps` that also stores the revenue `rev` (amount in thousandths, currency) of the
  /// row in the side list `revenue`, and returns all three states. Only a stored row of an event
  /// (`eventName != ""`) in a version-3+ block with `rev = ?{ amount; currency }` where
  /// `amount <= 1_000_000_000_000` and the currency has an id (at most 1000 distinct currencies per
  /// block) gets a revenue entry. Same in-place buffer rule as `record`, for the rows and for both
  /// side lists.
  public func recordWithRevenue(
    s : State,
    props : HitProps.State,
    revenue : HitRevenue.State,
    site : Text,
    visitor : Text,
    nowNs : Int,
    today : Nat,
    startSec : Nat,
    input : Input,
    newSession : Bool,
    maxRows : Nat,
    propList : [(Text, Text)],
    rev : ?{ amount : Nat; currency : Text },
  ) : (State, HitProps.State, HitRevenue.State) {
    recordCore(s, props, revenue, site, visitor, nowNs, today, startSec, input, none, newSession, maxRows, propList, rev);
  };

  /// `recordWithRevenue` that also stores the country key `country` of the row (see
  /// `recordWithCountry`). Same in-place buffer rule as `record`.
  public func recordWithCountryRevenue(
    s : State,
    props : HitProps.State,
    revenue : HitRevenue.State,
    site : Text,
    visitor : Text,
    nowNs : Int,
    today : Nat,
    startSec : Nat,
    input : Input,
    country : Text,
    newSession : Bool,
    maxRows : Nat,
    propList : [(Text, Text)],
    rev : ?{ amount : Nat; currency : Text },
  ) : (State, HitProps.State, HitRevenue.State) = recordCore(s, props, revenue, site, visitor, nowNs, today, startSec, input, country, newSession, maxRows, propList, rev);

  func recordCore(
    s : State,
    props : HitProps.State,
    revenue : HitRevenue.State,
    site : Text,
    visitor : Text,
    nowNs : Int,
    today : Nat,
    startSec : Nat,
    input : Input,
    country : Text,
    newSession : Bool,
    maxRows : Nat,
    propList : [(Text, Text)],
    rev : ?{ amount : Nat; currency : Text },
  ) : (State, HitProps.State, HitRevenue.State) {
    let s1 = s;
    let ds = switch (PureMap.get(s1.sites, Text.compare, site)) {
      case (?x) x;
      case null PureMap.empty<Nat, Block>();
    };
    let block = switch (PureMap.get(ds, Nat.compare, today)) {
      case (?b) b;
      case null emptyBlock(startSec);
    };

    let vkey = site # "\n" # visitor;
    let old = numbers(s1, site);
    var visitors = s1.visitors;
    var nextVisitor = block.nextVisitor;
    var visitorNum : Nat = 0;
    var sessionNum : Nat = 0;

    if (input.eventName == "") {
      switch (PureMap.get(old, Text.compare, vkey)) {
        case (?(v, sess)) {
          let ns = if newSession {
            if (sess < maxSession) sess + 1 else maxSession;
          } else sess;
          if (newSession and ns != sess) {
            visitors := PureMap.add(visitors, Text.compare, site, PureMap.add(old, Text.compare, vkey, (v, ns)));
          };
          visitorNum := v;
          sessionNum := ns;
        };
        case null {
          if newSession {
            let v = nextVisitor;
            nextVisitor += 1;
            visitors := PureMap.add(visitors, Text.compare, site, PureMap.add(old, Text.compare, vkey, (v, 1)));
            visitorNum := v;
            sessionNum := 1;
          };
        };
      };
    } else {
      switch (PureMap.get(old, Text.compare, vkey)) {
        case (?(v, sess)) {
          visitorNum := v;
          sessionNum := sess;
        };
        case null {};
      };
    };

    if (block.count >= maxRows) {
      let nb : Block = { block with full = true; nextVisitor };
      let sites = PureMap.add(s1.sites, Text.compare, site, PureMap.add(ds, Nat.compare, today, nb));
      return ({ s1 with sites; visitors }, props, revenue);
    };

    let (t0, idPath) = internDim(block.tables, dimPath, input.path, false);
    let (t1, idReferrer) = internDim(t0, dimReferrer, input.referrer, false);
    let (t2, idUtmSource) = internDim(t1, dimUtmSource, input.utmSource, false);
    let (t3, idUtmMedium) = internDim(t2, dimUtmMedium, input.utmMedium, false);
    let (t4, idUtmCampaign) = internDim(t3, dimUtmCampaign, input.utmCampaign, false);
    let (t5, idRef) = internDim(t4, dimRef, input.ref, false);
    let (t6, idDevice) = internDim(t5, dimDevice, input.device, false);
    let (t7, idBrowser) = internDim(t6, dimBrowser, input.browser, false);
    let (t8, idOs) = internDim(t7, dimOs, input.os, false);
    let (t9, idLanguage) = internDim(t8, dimLanguage, input.language, false);
    let (t10, idTimeZone) = internDim(t9, dimTimeZone, input.timeZone, false);
    let (t11, idEventName) = internDim(t10, dimEventName, input.eventName, true);
    let (t12, idEventValue) = internDim(t11, dimEventValue, input.eventValue, true);

    let v4 = block.version >= versionV4;
    let (t13c, idCountry) = if (v4 and country != none) internDim(t12, dimCountry, country, true) else (t12, 0);

    let (w0, w1, w2p) = packRow({
      minute = minuteOf(block.start, nowNs);
      path = idPath;
      referrer = idReferrer;
      utmSource = idUtmSource;
      utmMedium = idUtmMedium;
      utmCampaign = idUtmCampaign;
      ref = idRef;
      device = idDevice;
      browser = idBrowser;
      os = idOs;
      language = idLanguage;
      timeZone = idTimeZone;
      eventName = idEventName;
      eventValue = idEventValue;
      visitor = visitorNum;
      session = sessionNum;
    });

    let w2 = if (v4) w2p | (Nat.toNat64(idCountry) << 50) else w2p;

    let rb = rowBytes(block.version);
    let rpc = rowsPerChunk(block.version);
    let rowIdx = block.count;
    let slotInChunk = rowIdx % rpc;
    // The buffer grows by doubling (from `firstChunkRows` rows) up to one full chunk,
    // so a block with few rows holds a small buffer.
    let needed = (slotInChunk + 1) * rb;
    let active = if (block.active.size() >= needed) block.active else {
      let old = block.active;
      let size = Nat.min(Nat.max(old.size() * 2, firstChunkRows * rb), rpc * rb);
      let grown = VarArray.repeat<Nat8>(0, size);
      var i = 0;
      while (i < old.size()) { grown[i] := old[i]; i += 1 };
      grown;
    };
    let off = slotInChunk * rb;
    writeLE(active, off, w0, 8);
    writeLE(active, off + 8, w1, 8);
    writeLE(active, off + 16, w2, w2Bytes(block.version));

    let chunks = if (slotInChunk + 1 == rpc) {
      Array.concat(block.chunks, [VarArray.toBlob(active)]);
    } else block.chunks;

    var tables = t13c;
    var nextProps = props;
    if (input.eventName != "" and block.version >= versionV2) {
      for ((name, value) in propList.vals()) {
        let nameTable = switch (PureMap.get(tables, Nat.compare, dimPropName)) {
          case (?m) m;
          case null PureMap.empty<Text, Nat>();
        };
        if (PureMap.size(nameTable) < maxPropNames or PureMap.get(nameTable, Text.compare, name) != null) {
          let (t13, idName) = internDim(tables, dimPropName, name, false);
          let (t14, idValue) = internDim(t13, dimPropName + idName, value, true);
          tables := t14;
          nextProps := HitProps.add(nextProps, site, today, rowIdx, idName, idValue);
        };
      };
    };

    var nextRevenue = revenue;
    if (input.eventName != "" and block.version >= versionV3) {
      switch (rev) {
        case (?r) {
          if (r.amount <= maxRevenueAmount and r.currency != "") {
            let curTable = switch (PureMap.get(tables, Nat.compare, dimCurrency)) {
              case (?m) m;
              case null PureMap.empty<Text, Nat>();
            };
            if (PureMap.size(curTable) < maxCurrencies or PureMap.get(curTable, Text.compare, r.currency) != null) {
              let (t15, idCur) = internDim(tables, dimCurrency, r.currency, false);
              tables := t15;
              nextRevenue := HitRevenue.add(nextRevenue, site, today, rowIdx, idCur, r.amount);
            };
          };
        };
        case null {};
      };
    };

    let nb : Block = {
      block with
      count = rowIdx + 1;
      nextVisitor;
      chunks;
      active;
      tables;
    };
    let sites = PureMap.add(s1.sites, Text.compare, site, PureMap.add(ds, Nat.compare, today, nb));
    ({ s1 with sites; visitors }, nextProps, nextRevenue);
  };

  /// The block re-encoded as an older version `version` (1..3): 23-byte rows, the country ids
  /// dropped (they read as 0), full chunks frozen and the partial tail in `active`. For tests of old blocks; can be recorded into.
  public func withVersion(b : Block, version : Nat) : Block {
    assert version < versionV4;
    let cols = columns(b);
    let rb = rowBytes(version);
    let rpc = rowsPerChunk(version);
    let chunks = List.empty<Blob>();
    var tail : [var Nat8] = [var];
    var i = 0;
    while (i < b.count) {
      let n = Nat.min(rpc, b.count - i);
      let buf = VarArray.repeat<Nat8>(0, n * rb);
      var k = 0;
      while (k < n) {
        writeLE(buf, k * rb, Nat.toNat64(cols.w0[i + k]), 8);
        writeLE(buf, k * rb + 8, Nat.toNat64(cols.w1[i + k]), 8);
        writeLE(buf, k * rb + 16, Nat.toNat64(cols.w2[i + k]) & 0x3_FFFF_FFFF_FFFF, 7);
        k += 1;
      };
      if (n == rpc) List.add(chunks, VarArray.toBlob(buf)) else tail := buf;
      i += n;
    };
    { b with version; chunks = List.toArray(chunks); active = tail };
  };

  /// True when the block can have properties (version >= 2); a version-1 block never has any.
  public func hasProps(b : Block) : Bool = b.version >= versionV2;

  /// True when the block can have revenue (version >= 3); older blocks never have any.
  public func hasRevenue(b : Block) : Bool = b.version >= versionV3;

  /// True when `site` has a block of `day`.
  public func hasBlock(s : State, site : Text, day : Nat) : Bool {
    switch (PureMap.get(s.sites, Text.compare, site)) {
      case null false;
      case (?ds) PureMap.containsKey(ds, Nat.compare, day);
    };
  };

  /// `resetDay` that also drops the side lists of the blocks it drops and freezes those of past days.
  public func resetDayWithProps(s : State, side : HitProps.State, today : Nat) : (State, HitProps.State) {
    let s1 = resetDay(s, today);
    (s1, HitProps.retain(side, func(site, d) = hasBlock(s1, site, d), today));
  };

  /// The property names of the block as texts indexed by name id (index 0 is ""); size 33 at most.
  public func propNames(b : Block) : [Text] = textsOf(b, dimPropName);

  /// The values of property name id `nameId` as texts indexed by value id (index 0 is "").
  /// Includes "(other)" when the block has overflowed. [""] for an unknown id.
  public func propValues(b : Block, nameId : Nat) : [Text] = textsOf(b, dimPropName + nameId);

  /// The id of property name `name` in the block; null when it has none of that name.
  public func propNameId(b : Block, name : Text) : ?Nat = idOf(b, dimPropName, name);

  /// The id of `value` in the values of name id `nameId`; null when it was never stored (it is
  /// stored as "(other)" when the block overflowed).
  public func propValueId(b : Block, nameId : Nat, value : Text) : ?Nat = idOf(b, dimPropName + nameId, value);

  /// The entries of the side list `side` of the block as columns (row, name id, value id), in row
  /// order. No allocation per entry. Empty for a version-1 block or a null side list.
  public func propColumns(b : Block, side : ?HitProps.Side) : HitProps.Columns {
    HitProps.columns(if (hasProps(b)) side else null);
  };

  /// The id of `currency` in the block; null when the block has no revenue in that currency.
  public func currencyId(b : Block, currency : Text) : ?Nat = idOf(b, dimCurrency, currency);

  /// The currency text of `id` in the block; "" for id 0 or an unknown id.
  public func currencyOf(b : Block, id : Nat) : Text = textOf(b, dimCurrency, id);

  /// The entries of the revenue side list `side` of the block as columns (row, currency id,
  /// amount), in row order. No allocation per entry. Empty for a version < 3 block or a null side.
  public func revenueColumns(b : Block, side : ?HitRevenue.Side) : HitRevenue.Columns {
    HitRevenue.columns(if (hasRevenue(b)) side else null);
  };

  /// Unpacks all rows of `(site, day)` with numeric dimension ids (for tests).
  public func rawRowsOf(s : State, site : Text, day : Nat) : [RawRow] {
    switch (PureMap.get(s.sites, Text.compare, site)) {
      case null [];
      case (?ds) {
        switch (PureMap.get(ds, Nat.compare, day)) {
          case null [];
          case (?b) {
            let chunkBytes = Array.map<Blob, [Nat8]>(b.chunks, Blob.toArray);
            let rb = rowBytes(b.version);
            let rpc = rowsPerChunk(b.version);
            let wb = w2Bytes(b.version);
            Array.tabulate<RawRow>(b.count, func(i) {
              if (i / rpc < b.chunks.size()) {
                let bytes = chunkBytes[i / rpc];
                let off = (i % rpc) * rb;
                unpackRow(
                  readLE(bytes, off, 8),
                  readLE(bytes, off + 8, 8),
                  readLE(bytes, off + 16, wb),
                );
              } else {
                let off = (i % rpc) * rb;
                unpackRow(
                  readLEVar(b.active, off, 8),
                  readLEVar(b.active, off + 8, 8),
                  readLEVar(b.active, off + 16, wb),
                );
              };
            });
          };
        };
      };
    };
  };

  func invertTable(tables : Tables, dim : Nat) : PureMap.Map<Nat, Text> {
    var inv = PureMap.empty<Nat, Text>();
    switch (PureMap.get(tables, Nat.compare, dim)) {
      case null {};
      case (?t) {
        for ((k, id) in PureMap.entries(t)) {
          inv := PureMap.add(inv, Nat.compare, id, k);
        };
      };
    };
    inv;
  };

  func lookup(inv : PureMap.Map<Nat, Text>, id : Nat) : Text {
    if (id == 0) return "";
    switch (PureMap.get(inv, Nat.compare, id)) {
      case (?k) k;
      case null "";
    };
  };

  /// Unpacks all rows of `(site, day)` and maps dimension ids back to keys (for tests).
  public func rowsOf(s : State, site : Text, day : Nat) : [Row] {
    switch (PureMap.get(s.sites, Text.compare, site)) {
      case null [];
      case (?ds) {
        switch (PureMap.get(ds, Nat.compare, day)) {
          case null [];
          case (?b) {
            let i0 = invertTable(b.tables, dimPath);
            let i1 = invertTable(b.tables, dimReferrer);
            let i2 = invertTable(b.tables, dimUtmSource);
            let i3 = invertTable(b.tables, dimUtmMedium);
            let i4 = invertTable(b.tables, dimUtmCampaign);
            let i5 = invertTable(b.tables, dimRef);
            let i6 = invertTable(b.tables, dimDevice);
            let i7 = invertTable(b.tables, dimBrowser);
            let i8 = invertTable(b.tables, dimOs);
            let i9 = invertTable(b.tables, dimLanguage);
            let i10 = invertTable(b.tables, dimTimeZone);
            let i11 = invertTable(b.tables, dimEventName);
            let i12 = invertTable(b.tables, dimEventValue);
            let raw = rawRowsOf(s, site, day);
            Array.map<RawRow, Row>(raw, func(r) = {
              minute = r.minute;
              path = lookup(i0, r.path);
              referrer = lookup(i1, r.referrer);
              utmSource = lookup(i2, r.utmSource);
              utmMedium = lookup(i3, r.utmMedium);
              utmCampaign = lookup(i4, r.utmCampaign);
              ref = lookup(i5, r.ref);
              device = lookup(i6, r.device);
              browser = lookup(i7, r.browser);
              os = lookup(i8, r.os);
              language = lookup(i9, r.language);
              timeZone = lookup(i10, r.timeZone);
              eventName = lookup(i11, r.eventName);
              eventValue = lookup(i12, r.eventValue);
              visitor = r.visitor;
              session = r.session;
            });
          };
        };
      };
    };
  };
};
