import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Result "mo:core/Result";
import Text "mo:core/Text";
import VarArray "mo:core/VarArray";
import PureSet "mo:core/pure/Set";
import Errors "Errors";
import Hits "Hits";
import Types "Types";
import Visitor "Visitor";

/// `filtered_stats`: totals, days and hours counted from the raw-hit rows of `Hits`.
module {
  /// Most keys of one filter.
  public let maxKeys : Nat = 64;

  let noSlot : Nat = 0x3FFF_FFFF_FFFF_FFFF;
  let maxVisitorSlots : Nat = 131_072;

  // The filter dimensions in Hits dimension numbers; `event` has no dimension number.
  let dimensions : [(Text, Nat)] = [
    ("path", Hits.dimPath),
    ("referrer", Hits.dimReferrer),
    ("utmSource", Hits.dimUtmSource),
    ("utmMedium", Hits.dimUtmMedium),
    ("utmCampaign", Hits.dimUtmCampaign),
    ("ref", Hits.dimRef),
    ("device", Hits.dimDevice),
    ("browser", Hits.dimBrowser),
    ("os", Hits.dimOs),
    ("language", Hits.dimLanguage),
    ("timeZone", Hits.dimTimeZone),
  ];
  let eventDimension : Text = "event";

  func isDimension(name : Text) : Bool {
    if (name == eventDimension) return true;
    for ((n, _) in dimensions.vals()) { if (n == name) return true };
    false;
  };

  func dimNumber(name : Text) : ?Nat {
    for ((n, d) in dimensions.vals()) { if (n == name) return ?d };
    null;
  };

  /// The rules of a valid filter list: each dimension is a known one, occurs at most once, and
  /// has 1 to 64 keys. An empty list is valid.
  public func validate(filters : [Types.Filter]) : Bool {
    var seen : [Text] = [];
    for (f in filters.vals()) {
      if (not isDimension(f.dimension)) return false;
      if (f.keys.size() == 0 or f.keys.size() > maxKeys) return false;
      for (d in seen.vals()) { if (d == f.dimension) return false };
      seen := Array.concat(seen, [f.dimension]);
    };
    true;
  };

  /// The matching sets of one block: a filter on dimension `dim` keeps rows whose id is set.
  type DimSet = { dim : Nat; ids : [var Bool] };

  /// A block prepared for the scans: its columns, the session slots, the page views of each
  /// session and the filter sets. Every accumulation over the matching rows of the block
  /// (`rowMatches`, `slotOf`) works on this value.
  type Prepared = {
    n : Nat;
    cols : Hits.Columns;
    visitorSlots : Nat;
    offsets : [var Nat];
    pvCount : [var Nat];
    sets : [DimSet];
    // sessions holding a matching event row; null without an `event` filter
    eventSessions : ?[var Bool];
  };

  func emptySet(b : Hits.Block, dim : Nat) : [var Bool] = VarArray.repeat<Bool>(false, Hits.tableSize(b, dim) + 1);

  func dimSet(b : Hits.Block, dim : Nat, keys : [Text]) : ?DimSet {
    let ids = emptySet(b, dim);
    var any = false;
    for (k in keys.vals()) {
      switch (Hits.idOf(b, dim, k)) {
        case (?id) { ids[id] := true; any := true };
        case null {};
      };
    };
    if any ?{ dim; ids } else null;
  };

  // The (name id, value id) pairs and name ids of the block that the keys of an `event` filter
  // match: a key is an event name, or name # ":" # value for a non-empty value.
  func eventSets(b : Hits.Block, keys : [Text]) : ?([var Bool], PureSet.Set<Nat>) {
    let names = emptySet(b, Hits.dimEventName);
    var pairs = PureSet.empty<Nat>();
    var any = false;
    for (k in keys.vals()) {
      switch (Hits.idOf(b, Hits.dimEventName, k)) {
        case (?id) { names[id] := true; any := true };
        case null {};
      };
      // each ":" splits the key into a name and a value
      let chars = Text.toArray(k);
      var i = 0;
      while (i < chars.size()) {
        if (chars[i] == ':' and i + 1 < chars.size()) {
          let name = Text.fromArray(Array.sliceToArray(chars, 0, i));
          let value = Text.fromArray(Array.sliceToArray(chars, i + 1, chars.size()));
          switch (Hits.idOf(b, Hits.dimEventName, name), Hits.idOf(b, Hits.dimEventValue, value)) {
            case (?ni, ?vi) {
              pairs := PureSet.add(pairs, Nat.compare, ni * 1024 + vi);
              any := true;
            };
            case _ {};
          };
        };
        i += 1;
      };
    };
    if any ?(names, pairs) else null;
  };

  // Prepares a block for the filters; null when no row of the block can match.
  func prepare(b : Hits.Block, n : Nat, filters : [Types.Filter]) : ?Prepared {
    var dimSets : [DimSet] = [];
    var events : ?([var Bool], PureSet.Set<Nat>) = null;
    var hasEvent = false;
    for (f in filters.vals()) {
      if (f.dimension == eventDimension) {
        hasEvent := true;
        events := eventSets(b, f.keys);
        switch events { case null return null; case _ {} };
      } else {
        switch (dimNumber(f.dimension)) {
          case (?d) {
            switch (dimSet(b, d, f.keys)) {
              case (?s) dimSets := Array.concat(dimSets, [s]);
              case null return null;
            };
          };
          case null return null;
        };
      };
    };

    let cols = Hits.columns(b);
    let nv = Nat.min(Nat.max(b.nextVisitor, 1), maxVisitorSlots);
    // Pass A: the highest session number of each visitor gives the session slots.
    let maxSession = VarArray.repeat<Nat>(0, nv);
    var i = 0;
    while (i < n) {
      let w0 = cols.w0[i];
      let v = Hits.visitorOfWord(w0);
      if (v != 0 and v < nv) {
        let s = Nat.max(Hits.sessionOfWord(w0), 1);
        if (s > maxSession[v]) maxSession[v] := s;
      };
      i += 1;
    };
    let offsets = VarArray.repeat<Nat>(0, nv + 1);
    var v = 0;
    while (v < nv) {
      offsets[v + 1] := offsets[v] + maxSession[v];
      v += 1;
    };
    let slots = offsets[nv];
    // Pass B: page views of each session, and the sessions with a matching event row.
    let pvCount = VarArray.repeat<Nat>(0, slots + 1);
    let eventSessions : ?[var Bool] = if hasEvent ?VarArray.repeat<Bool>(false, slots + 1) else null;
    i := 0;
    while (i < n) {
      let w0 = cols.w0[i];
      let vis = Hits.visitorOfWord(w0);
      if (vis != 0 and vis < nv) {
        let slot = offsets[vis] + Nat.max(Hits.sessionOfWord(w0), 1);
        let w2 = cols.w2[i];
        let name = Hits.eventNameOfWord(w2);
        if (name == 0) {
          pvCount[slot] += 1;
        } else {
          switch (eventSessions, events) {
            case (?es, ?(names, pairs)) {
              let value = Hits.eventValueOfWord(w2);
              if ((name < names.size() and names[name]) or (value != 0 and PureSet.contains(pairs, Nat.compare, name * 1024 + value))) {
                es[slot] := true;
              };
            };
            case _ {};
          };
        };
      };
      i += 1;
    };
    ?{ n; cols; visitorSlots = nv; offsets; pvCount; sets = dimSets; eventSessions };
  };

  // The session slot of row `i`; `noSlot` for a row without a session (visitor 0).
  func slotOf(p : Prepared, i : Nat) : Nat {
    let w0 = p.cols.w0[i];
    let v = Hits.visitorOfWord(w0);
    if (v == 0 or v >= p.visitorSlots) noSlot else p.offsets[v] + Nat.max(Hits.sessionOfWord(w0), 1);
  };

  // True when row `i` matches every filter of the block's sets.
  func rowMatches(p : Prepared, i : Nat) : Bool {
    let w0 = p.cols.w0[i];
    let w1 = p.cols.w1[i];
    let w2 = p.cols.w2[i];
    for (s in p.sets.vals()) {
      let id = Hits.dimOfWords(s.dim, w0, w1, w2);
      if (id >= s.ids.size() or not s.ids[id]) return false;
    };
    switch (p.eventSessions) {
      case (?es) {
        let slot = slotOf(p, i);
        if (slot == noSlot or not es[slot]) return false;
      };
      case null {};
    };
    true;
  };

  type Counts = { var views : Nat; var visitors : Nat; var sessions : Nat; var bounces : Nat };

  func newCounts() : Counts = { var views = 0; var visitors = 0; var sessions = 0; var bounces = 0 };

  // Hour accumulators for a range of at most two days (empty otherwise).
  type Hours = { views : [var Nat]; visitors : [var Nat]; sessions : [var Nat]; bounces : [var Nat] };

  func newHours(n : Nat) : Hours = {
    views = VarArray.repeat<Nat>(0, n);
    visitors = VarArray.repeat<Nat>(0, n);
    sessions = VarArray.repeat<Nat>(0, n);
    bounces = VarArray.repeat<Nat>(0, n);
  };

  // Counts views, visitors, sessions and bounces of the matching page views of one block.
  func countBlock(p : Prepared, hourBase : ?Nat, hours : Hours) : Counts {
    let c = newCounts();
    let visSeen = VarArray.repeat<Bool>(false, p.visitorSlots);
    let sesSeen = VarArray.repeat<Bool>(false, p.pvCount.size());
    var i = 0;
    while (i < p.n) {
      let w0 = p.cols.w0[i];
      if (Hits.eventNameOfWord(p.cols.w2[i]) == 0 and rowMatches(p, i)) {
        let h = switch (hourBase) {
          case (?base) base + Nat.min(Hits.minuteOfWord(w0), 1439) / 60;
          case null 0;
        };
        let counting = hourBase != null;
        c.views += 1;
        if counting hours.views[h] += 1;
        let slot = slotOf(p, i);
        if (slot != noSlot) {
          let v = Hits.visitorOfWord(w0);
          if (not visSeen[v]) {
            visSeen[v] := true;
            c.visitors += 1;
            if counting hours.visitors[h] += 1;
          };
          if (not sesSeen[slot]) {
            sesSeen[slot] := true;
            c.sessions += 1;
            if counting hours.sessions[h] += 1;
            if (p.pvCount[slot] == 1) {
              c.bounces += 1;
              if counting hours.bounces[h] += 1;
            };
          };
        };
      };
      i += 1;
    };
    c;
  };

  func emptyResult(site : Text, from : Nat, to : Nat, firstDay : ?Nat, partial : Bool, total : Types.Count, days : [Types.DayRow], hours : [Types.HourRow]) : Types.FilteredStats = {
    site; from; to; firstDay; partial; total; days; hours;
    paths = []; referrers = []; utmSources = []; utmMediums = []; utmCampaigns = []; refs = [];
    devices = []; browsers = []; oses = []; languages = []; timeZones = [];
    events = []; pages = []; exitPages = [];
  };

  /// Computes the filtered stats of `site` for [from, to] from the raw hits. Checks the filters
  /// (`Errors.invalidFilter`), clamps the range, and returns `Errors.rangeTooLarge` when the
  /// blocks of the range hold more than `maxRows` rows, before any row is read.
  public func compute(
    hits : Hits.State,
    site : Text,
    from : Nat,
    to : Nat,
    filters : [Types.Filter],
    nowNs : Int,
    maxRows : Nat,
  ) : Result.Result<Types.FilteredStats, Text> {
    if (not validate(filters)) return #err(Errors.invalidFilter);
    let first = Hits.firstDay(hits, site);
    let today = Visitor.dayOf(nowNs);
    let f = switch first { case (?d) Nat.max(from, d); case null from };
    let t = Nat.min(to, today);
    let blocks = if (f > t) [] else Hits.blocksIn(hits, site, f, t);
    var rows = 0;
    var partial = false;
    for (b in blocks.vals()) {
      rows += b.count;
      if (b.full) partial := true;
    };
    if (rows > maxRows) return #err(Errors.rangeTooLarge);

    let wantHours = f <= t and t <= f + 1;
    let hours = newHours(if wantHours (Nat.sub(t + 1, f)) * 24 else 0);
    var total : Types.Count = { views = 0; sessions = 0; visitors = 0; bounces = 0 };
    let dayRows = Array.map<Hits.BlockRef, Types.DayRow>(
      blocks,
      func(r) {
        let c = switch (prepare(r.block, r.count, filters)) {
          case (?p) countBlock(p, if wantHours ?(Nat.sub(r.day, f) * 24) else null, hours);
          case null newCounts();
        };
        total := {
          views = total.views + c.views;
          sessions = total.sessions + c.sessions;
          visitors = total.visitors + c.visitors;
          bounces = total.bounces + c.bounces;
        };
        { day = r.day; views = c.views; sessions = c.sessions; visitors = c.visitors; bounces = c.bounces };
      },
    );
    let hourRows = if wantHours {
      Array.tabulate<Types.HourRow>(hours.views.size(), func(i) = {
        hour = f * 24 + i;
        views = hours.views[i];
        sessions = hours.sessions[i];
        visitors = hours.visitors[i];
        bounces = hours.bounces[i];
      });
    } else [];
    #ok(emptyResult(site, from, to, first, partial, total, dayRows, hourRows));
  };
};
