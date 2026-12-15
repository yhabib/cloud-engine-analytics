import Array "mo:core/Array";
import Blob "mo:core/Blob";
import Int "mo:core/Int";
import Iter "mo:core/Iter";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Nat32 "mo:core/Nat32";
import Nat64 "mo:core/Nat64";
import Result "mo:core/Result";
import Text "mo:core/Text";
import VarArray "mo:core/VarArray";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Errors "Errors";
import HitProps "HitProps";
import HitRevenue "HitRevenue";
import Hits "Hits";
import Stats "Stats";
import Types "Types";
import Visitor "Visitor";
import Zone "Zone";

/// `filtered_stats`: totals, days and hours counted from the raw-hit rows of `Hits`.
module {
  /// Most keys of one filter.
  public let maxKeys : Nat = 64;

  let noSlot : Nat = 0x3FFF_FFFF_FFFF_FFFF;
  let maxVisitorSlots : Nat = 131_072;

  // The filter dimensions in Hits dimension numbers; `event` and `goal` have no dimension number.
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
    ("country", Hits.dimCountry),
  ];
  let eventDimension : Text = "event";
  let goalDimension : Text = "goal";

  let propPrefix : Text = "prop:";
  let maxPropName : Nat = 32;

  // The property name of a `prop:<name>` dimension; null for another dimension or an invalid name
  // (1 to 32 characters, each A-Z, a-z, 0-9 or _).
  func propNameOf(dimension : Text) : ?Text {
    let ?name = Text.stripStart(dimension, #text propPrefix) else return null;
    if (name == "" or Text.size(name) > maxPropName) return null;
    for (c in name.chars()) {
      if (not ((c >= 'A' and c <= 'Z') or (c >= 'a' and c <= 'z') or (c >= '0' and c <= '9') or c == '_')) return null;
    };
    ?name;
  };

  // The entry page filter: a path filter on the first page view of the session of a row.
  let entryPageDimension : Text = "entryPage";
  // Its `DimSet.dim`; the sets of this dimension are path id sets.
  let entryDim : Nat = 1000;
  let maxContainsKey : Nat = 100;

  func isDimension(name : Text) : Bool {
    if (name == eventDimension or name == entryPageDimension or name == goalDimension or propNameOf(name) != null) return true;
    for ((n, _) in dimensions.vals()) { if (n == name) return true };
    false;
  };

  func dimNumber(name : Text) : ?Nat {
    if (name == entryPageDimension) return ?entryDim;
    for ((n, d) in dimensions.vals()) { if (n == name) return ?d };
    null;
  };

  /// The rules of a valid filter list: each dimension is a known one, occurs at most once (whatever
  /// its op), and has 1 to 64 keys; with op `contains` each key has 1 to 100 characters. An empty
  /// list is valid.
  public func validate(filters : [Types.Filter]) : Bool {
    var seen : [Text] = [];
    for (f in filters.vals()) {
      if (not isDimension(f.dimension)) return false;
      if (f.keys.size() == 0 or f.keys.size() > maxKeys) return false;
      if (f.op == ?#contains) {
        for (k in f.keys.vals()) {
          let n = Text.size(k);
          if (n == 0 or n > maxContainsKey) return false;
        };
      };
      for (d in seen.vals()) { if (d == f.dimension) return false };
      seen := Array.concat(seen, [f.dimension]);
    };
    true;
  };

  /// The matching sets of one block: a filter on dimension `dim` keeps rows whose id is set (an
  /// `isNot` set is already negated). For `entryPage` (`entryDim`) the ids are path ids of the
  /// entry page, and `noEntry` tells whether a row without an entry page matches.
  type DimSet = { dim : Nat; ids : [var Bool]; noEntry : Bool };

  /// A block prepared for the scans: its columns, the session slots, the page views of each
  /// session and the filter sets. Every accumulation over the matching rows of the block
  /// (`rowMatches`, `slotOf`) works on this value.
  type Prepared = {
    n : Nat;
    cols : Hits.Columns;
    visitorSlots : Nat;
    offsets : [var Nat];
    pvCount : [var Nat];
    // last page view row + 1 of each session slot (0 = none), over the whole block
    lastPv : [var Nat];
    // first page view row + 1 of each session slot (0 = none), over the whole block
    firstPv : [var Nat];
    sets : [DimSet];
    // for each `prop:<name>` filter: the sessions holding an event row with a matching value
    propSessions : [[var Bool]];
    // for each `prop:<name>` filter: true for `isNot` (the session must hold no matching row)
    propNeg : [Bool];
    // sessions holding a matching event row; null without an `event` filter
    eventSessions : ?[var Bool];
    eventNeg : Bool;
    // the goal bit masks of the block (bit g = goal g of the list); null without goals to resolve
    goalMasks : ?GoalMasks;
    // sessions holding a row that matches a goal of a `goal` filter; null without a `goal` filter
    goalSessions : ?[var Bool];
    goalNeg : Bool;
  };

  // The goals of a block resolved once: bit g of `path[id]` is set when a page view row with path id
  // `id` matches goal g, bit g of `name[id]` when a custom event row with event name id `id` does.
  // (stored as Nat below 2^20: a Nat64 in an array would be boxed)
  type GoalMasks = { path : [var Nat]; name : [var Nat] };

  func goalMasksOf(b : Hits.Block, goals : [Types.Goal]) : GoalMasks {
    let path = VarArray.repeat<Nat>(0, Hits.tableSize(b, Hits.dimPath) + 1);
    let name = VarArray.repeat<Nat>(0, Hits.tableSize(b, Hits.dimEventName) + 1);
    var prefixes : [(Nat, Blob, Blob)] = [];
    var g = 0;
    for (goal in goals.vals()) {
      let bit = 2 ** g;
      g += 1;
      switch (goal.kind) {
        case (#event e) {
          switch (Hits.idOf(b, Hits.dimEventName, e)) {
            case (?id) { if (id != 0 and id < name.size()) name[id] += bit };
            case null {};
          };
        };
        case (#path p) {
          // only a last `*` is special
          switch (Text.stripEnd(p, #text "*")) {
            case (?prefix) {
              let lo = Text.encodeUtf8(prefix);
              // FF cannot occur in UTF-8, so this upper bound covers every extension of lo.
              let hi = Array.toBlob(Array.concat<Nat8>(Blob.toArray(lo), [0xFF]));
              prefixes := Array.concat(prefixes, [(bit, lo, hi)]);
            };
            case null {
              switch (Hits.idOf(b, Hits.dimPath, p)) {
                case (?id) { if (id < path.size()) path[id] += bit };
                case null {};
              };
            };
          };
        };
      };
    };
    if (prefixes.size() > 0) {
      let texts = Hits.textsOf(b, Hits.dimPath);
      var id = 0;
      while (id < texts.size()) {
        let bytes = Text.encodeUtf8(texts[id]);
        for ((bit, lo, hi) in prefixes.vals()) {
          if (Blob.compare(bytes, lo) != #less and Blob.compare(bytes, hi) == #less) {
            path[id] += bit;
          };
        };
        id += 1;
      };
    };
    { path; name };
  };

  // The goals row `i` matches, as a bit mask.
  func goalsOfRow(p : Prepared, i : Nat) : Nat {
    switch (p.goalMasks) {
      case (?m) {
        let w2 = p.cols.w2[i];
        let ev = Hits.eventNameOfWord(w2);
        if (ev == 0) {
          let id = Hits.dimOfWords(Hits.dimPath, p.cols.w0[i], p.cols.w1[i], w2);
          if (id < m.path.size()) m.path[id] else 0;
        } else if (ev < m.name.size()) m.name[ev] else 0;
      };
      case null 0;
    };
  };

  func emptySet(b : Hits.Block, dim : Nat) : [var Bool] = VarArray.repeat<Bool>(false, Hits.tableSize(b, dim) + 1);

  // The ids of the texts that contain one of the lowercased keys; the work is per table entry.
  func containsIds(texts : [Text], first : Nat, keys : [Text], ids : [var Bool]) : Bool {
    let lowered = Array.map<Text, Text>(keys, Text.toLower);
    var any = false;
    var id = first;
    while (id < texts.size()) {
      let t = Text.toLower(texts[id]);
      if (Array.any<Text>(lowered, func k = Text.contains(t, #text k))) { ids[id] := true; any := true };
      id += 1;
    };
    any;
  };

  func isContains(op : ?Types.FilterOp) : Bool = op == ?#contains;
  func isNegated(op : ?Types.FilterOp) : Bool = op == ?#isNot;

  // The set of a row dimension for op `is`, `isNot` or `contains`. For `isNot` and `contains` over
  // an `isNot` set nothing is skipped: null only when no row of the block can match (`is`,
  // `contains` without a hit).
  func dimSet(b : Hits.Block, dim : Nat, keys : [Text], op : ?Types.FilterOp) : ?DimSet {
    let table = if (dim == entryDim) Hits.dimPath else dim;
    let ids = emptySet(b, table);
    var any = false;
    if (isContains(op)) {
      // "(none)" is id 0 of the country dimension; the other dimensions have no text at id 0
      if (table == Hits.dimCountry) {
        any := containsIds(Hits.countryTexts(b), 0, keys, ids);
      } else {
        any := containsIds(Hits.textsOf(b, table), 1, keys, ids);
      };
    } else {
      for (k in keys.vals()) {
        // "(none)" is id 0 of the country dimension, and is not in the block tables
        let found = if (table == Hits.dimCountry) Hits.countryIdOf(b, k) else Hits.idOf(b, table, k);
        switch found {
          case (?id) { ids[id] := true; any := true };
          case null {};
        };
      };
    };
    if (isNegated(op)) {
      var id = 0;
      while (id < ids.size()) { ids[id] := not ids[id]; id += 1 };
      return ?{ dim; ids; noEntry = true };
    };
    if any ?{ dim; ids; noEntry = false } else null;
  };

  // The (name id, value id) pairs and name ids of the block that the keys of an `event` filter
  // match: a key is an event name, or name # ":" # value for a non-empty value.
  func eventSets(b : Hits.Block, keys : [Text], op : ?Types.FilterOp) : ?([var Bool], PureSet.Set<Nat>) {
    let names = emptySet(b, Hits.dimEventName);
    var pairs = PureSet.empty<Nat>();
    var any = false;
    if (isContains(op)) {
      // event names only, not the name:value form
      return if (containsIds(Hits.textsOf(b, Hits.dimEventName), 1, keys, names)) ?(names, pairs) else null;
    };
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

  // Prepares a block for the filters; null when no row of the block can match. The goal masks are
  // resolved when a `goal` filter needs them or `withGoals` is set.
  func prepare(b : Hits.Block, n : Nat, filters : [Types.Filter], goals : [Types.Goal], withGoals : Bool, side : ?HitProps.Side) : ?Prepared {
    var dimSets : [DimSet] = [];
    // (name id, matching value ids) of each `prop:<name>` filter
    var propSets : [(Nat, [var Bool])] = [];
    var events : ?([var Bool], PureSet.Set<Nat>) = null;
    var hasEvent = false;
    var hasGoal = false;
    var goalFilter = 0;
    var eventNeg = false;
    var goalNeg = false;
    var propNeg : [Bool] = [];
    for (f in filters.vals()) {
      if (f.dimension == goalDimension) {
        let lowered = Array.map<Text, Text>(f.keys, Text.toLower);
        var mask = 0;
        var g = 0;
        for (goal in goals.vals()) {
          let hit = if (isContains(f.op)) {
            let name = Text.toLower(goal.name);
            Array.any<Text>(lowered, func k = Text.contains(name, #text k));
          } else Array.any<Text>(f.keys, func k = k == goal.name);
          if hit mask += 2 ** g;
          g += 1;
        };
        if (mask == 0) {
          // nothing is excluded by an `isNot` filter without a goal of that name
          if (isNegated(f.op)) {} else return null;
        } else {
          hasGoal := true;
          goalFilter := mask;
          goalNeg := isNegated(f.op);
        };
      } else if (f.dimension == eventDimension) {
        switch (eventSets(b, f.keys, f.op)) {
          case null { if (not isNegated(f.op)) return null };
          case (?e) {
            hasEvent := true;
            events := ?e;
            eventNeg := isNegated(f.op);
          };
        };
      } else switch (propNameOf(f.dimension)) {
        case (?name) {
          // without a block value that matches, `isNot` excludes nothing and the others match nothing
          let nidOpt = if (Hits.hasProps(b)) Hits.propNameId(b, name) else null;
          switch (nidOpt) {
            case null { if (not isNegated(f.op)) return null };
            case (?nid) {
              let values = Hits.propValues(b, nid);
              let ids = VarArray.repeat<Bool>(false, Array.size(values));
              var any = false;
              if (isContains(f.op)) {
                any := containsIds(values, 1, f.keys, ids);
              } else {
                for (k in f.keys.vals()) {
                  switch (Hits.propValueId(b, nid, k)) {
                    case (?id) { if (id < ids.size()) { ids[id] := true; any := true } };
                    case null {};
                  };
                };
              };
              if (any) {
                propSets := Array.concat(propSets, [(nid, ids)]);
                propNeg := Array.concat(propNeg, [isNegated(f.op)]);
              } else if (not isNegated(f.op)) return null;
            };
          };
        };
        case null {
          switch (dimNumber(f.dimension)) {
            case (?d) {
              switch (dimSet(b, d, f.keys, f.op)) {
                case (?s) dimSets := Array.concat(dimSets, [s]);
                case null return null;
              };
            };
            case null return null;
          };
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
    let lastPv = VarArray.repeat<Nat>(0, slots + 1);
    let firstPv = VarArray.repeat<Nat>(0, slots + 1);
    let eventSessions : ?[var Bool] = if hasEvent ?VarArray.repeat<Bool>(false, slots + 1) else null;
    let masks : ?GoalMasks = if (hasGoal or withGoals) ?goalMasksOf(b, goals) else null;
    let goalSessions : ?[var Bool] = if hasGoal ?VarArray.repeat<Bool>(false, slots + 1) else null;
    let gf = Nat.toNat64(goalFilter);
    let propSessions = Array.tabulate<[var Bool]>(propSets.size(), func _ = VarArray.repeat<Bool>(false, slots + 1));
    let prep = { n; cols; visitorSlots = nv; offsets; pvCount; lastPv; firstPv; sets = dimSets; propSessions; propNeg; eventSessions; eventNeg; goalMasks = masks; goalSessions; goalNeg };
    i := 0;
    while (i < n) {
      let w0 = cols.w0[i];
      let vis = Hits.visitorOfWord(w0);
      if (vis != 0 and vis < nv) {
        let slot = offsets[vis] + Nat.max(Hits.sessionOfWord(w0), 1);
        let w2 = cols.w2[i];
        let name = Hits.eventNameOfWord(w2);
        switch (goalSessions) {
          case (?gs) { if (Nat.toNat64(goalsOfRow(prep, i)) & gf != 0) gs[slot] := true };
          case null {};
        };
        if (name == 0) {
          pvCount[slot] += 1;
          lastPv[slot] := i + 1;
          if (firstPv[slot] == 0) firstPv[slot] := i + 1;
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
    if (propSets.size() > 0) {
      let pc = Hits.propColumns(b, side);
      var e = 0;
      while (e < pc.rows.size()) {
        let r = pc.rows[e];
        if (r < n) {
          let slot = slotOf(prep, r);
          if (slot != noSlot) {
            var j = 0;
            while (j < propSets.size()) {
              let (nid, ids) = propSets[j];
              if (pc.names[e] == nid and pc.values[e] < ids.size() and ids[pc.values[e]]) propSessions[j][slot] := true;
              j += 1;
            };
          };
        };
        e += 1;
      };
    };
    ?prep;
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
      if (s.dim == entryDim) {
        let slot = slotOf(p, i);
        let first = if (slot == noSlot) 0 else p.firstPv[slot];
        if (first == 0) {
          if (not s.noEntry) return false;
        } else {
          let r = Nat.sub(first, 1);
          let id = Hits.dimOfWords(Hits.dimPath, p.cols.w0[r], p.cols.w1[r], p.cols.w2[r]);
          if (id >= s.ids.size() or not s.ids[id]) return false;
        };
      } else {
        let id = if (s.dim == Hits.dimCountry) Hits.countryOfWord(w2) else Hits.dimOfWords(s.dim, w0, w1, w2);
        if (id >= s.ids.size() or not s.ids[id]) return false;
      };
    };
    var k = 0;
    for (ps in p.propSessions.vals()) {
      if (not sessionOk(slotOf(p, i), ps, p.propNeg[k])) return false;
      k += 1;
    };
    switch (p.eventSessions) {
      case (?es) { if (not sessionOk(slotOf(p, i), es, p.eventNeg)) return false };
      case null {};
    };
    switch (p.goalSessions) {
      case (?gs) { if (not sessionOk(slotOf(p, i), gs, p.goalNeg)) return false };
      case null {};
    };
    true;
  };

  // A session filter: the session holds a matching row (or, negated, holds none); a row without a
  // session matches only a negated filter.
  func sessionOk(slot : Nat, sessions : [var Bool], negated : Bool) : Bool =
    if (slot == noSlot) negated else sessions[slot] != negated;

  type Counts = { var views : Nat; var visitors : Nat; var sessions : Nat; var bounces : Nat; var seconds : Nat };

  func newCounts() : Counts = { var views = 0; var visitors = 0; var sessions = 0; var bounces = 0; var seconds = 0 };

  // Hour accumulators for a range of at most two days (empty otherwise).
  type Hours = { views : [var Nat]; visitors : [var Nat]; sessions : [var Nat]; bounces : [var Nat] };

  func newHours(n : Nat) : Hours = {
    views = VarArray.repeat<Nat>(0, n);
    visitors = VarArray.repeat<Nat>(0, n);
    sessions = VarArray.repeat<Nat>(0, n);
    bounces = VarArray.repeat<Nat>(0, n);
  };

  func hourRowsOf(f : Nat, hours : Hours) : [Types.HourRow] =
    Array.tabulate<Types.HourRow>(hours.views.size(), func(i) = {
      hour = f * 24 + i;
      views = hours.views[i];
      sessions = hours.sessions[i];
      visitors = hours.visitors[i];
      bounces = hours.bounces[i];
    });

  // Counts the matching page views in a row range [lo, hi) of one block.
  func countBlock(p : Prepared, lo : Nat, hi : Nat, hourBase : ?Nat, hours : Hours) : Counts {
    let c = newCounts();
    let visSeen = VarArray.repeat<Bool>(false, p.visitorSlots);
    let sesSeen = VarArray.repeat<Bool>(false, p.pvCount.size());
    var i = lo;
    while (i < hi) {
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
            // duration of the session: first to last page view row of the whole block
            let last = p.lastPv[slot];
            let first = p.firstPv[slot];
            if (last != 0 and first > lo and first <= hi) {
              let lm = Hits.minuteOfWord(p.cols.w0[Nat.sub(last, 1)]);
              let fm = Hits.minuteOfWord(p.cols.w0[Nat.sub(first, 1)]);
              c.seconds += Nat.sub(lm, Nat.min(lm, fm)) * 60;
            };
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

  // The lists merged over the blocks by text key: an open-addressing hash table of the keys
  // (`index` holds entry + 1, 0 is free) and `stride` counts for each entry.
  type Table = {
    var cap : Nat;
    var index : [var Nat];
    var n : Nat;
    var keys : [var Text];
    var hashes : [var Nat32];
    var counts : [var Nat];
  };

  // The counts of an entry: views (event count), visitors, sessions, exits, bounces.
  let stride : Nat = 5;
  let cViews : Nat = 0;
  let cVisitors : Nat = 1;
  let cSessions : Nat = 2;
  let cExits : Nat = 3;
  let cBounces : Nat = 4;
  let firstCap : Nat = 2048;

  type Merged = { dims : [Table]; events : Table; countries : Table };

  let nDims : Nat = 11;

  func newTable() : Table = {
    var cap = firstCap;
    var index = VarArray.repeat<Nat>(0, firstCap);
    var n = 0;
    var keys = VarArray.repeat<Text>("", firstCap / 2);
    var hashes = VarArray.repeat<Nat32>(0, firstCap / 2);
    var counts = VarArray.repeat<Nat>(0, firstCap / 2 * stride);
  };

  func newMerged() : Merged = {
    dims = Array.tabulate<Table>(nDims, func _ = newTable());
    events = newTable();
    countries = newTable();
  };

  func grow(t : Table) {
    let cap = t.cap * 2;
    let half = cap / 2;
    let mask = Nat.toNat32(cap - 1);
    let index = VarArray.repeat<Nat>(0, cap);
    let keys = VarArray.repeat<Text>("", half);
    let hashes = VarArray.repeat<Nat32>(0, half);
    let counts = VarArray.repeat<Nat>(0, half * stride);
    var e = 0;
    while (e < t.n) {
      keys[e] := t.keys[e];
      hashes[e] := t.hashes[e];
      var pos = Nat32.toNat(t.hashes[e] & mask);
      while (index[pos] != 0) { pos := if (pos + 1 == cap) 0 else pos + 1 };
      index[pos] := e + 1;
      var c = 0;
      while (c < stride) { counts[e * stride + c] := t.counts[e * stride + c]; c += 1 };
      e += 1;
    };
    t.cap := cap;
    t.index := index;
    t.keys := keys;
    t.hashes := hashes;
    t.counts := counts;
  };

  // The entry of `key`, added with zero counts when new.
  func entryOf(t : Table, key : Text) : Nat {
    let h = Blob.hash(Text.encodeUtf8(key));
    var pos = Nat32.toNat(h & Nat.toNat32(Nat.sub(t.cap, 1)));
    loop {
      let e = t.index[pos];
      if (e == 0) {
        if ((t.n + 1) * 2 > t.cap) {
          grow(t);
          return entryOf(t, key);
        };
        let id = t.n;
        t.n += 1;
        t.keys[id] := key;
        t.hashes[id] := h;
        t.index[pos] := id + 1;
        return id;
      };
      if (t.hashes[Nat.sub(e, 1)] == h and t.keys[Nat.sub(e, 1)] == key) return Nat.sub(e, 1);
      pos := if (pos + 1 == t.cap) 0 else pos + 1;
    };
  };

  func zeros(b : Hits.Block, dim : Nat) : [var Nat] = VarArray.repeat<Nat>(0, Hits.tableSize(b, dim) + 1);

  // Counts by block-local id, shared by the segments and resolved to text once per block.
  type BlockLists = {
    views : [[var Nat]];
    visitors : [[var Nat]];
    sessions : [[var Nat]];
    // by country id (index 0 = "(none)"); counted outside the loops over the generic dimensions
    countryViews : [var Nat];
    countryVisitors : [var Nat];
    countrySessions : [var Nat];
    evCount : [var Nat];
    evVisitors : [var Nat];
    exits : [var Nat];
    bounces : [var Nat];
  };

  func newBlockLists(b : Hits.Block) : BlockLists = {
    views = Array.tabulate<[var Nat]>(nDims, func d = zeros(b, d));
    visitors = Array.tabulate<[var Nat]>(nDims, func d = zeros(b, d));
    sessions = Array.tabulate<[var Nat]>(nDims, func d = zeros(b, d));
    countryViews = zeros(b, Hits.dimCountry);
    countryVisitors = zeros(b, Hits.dimCountry);
    countrySessions = zeros(b, Hits.dimCountry);
    evCount = zeros(b, Hits.dimEventName);
    evVisitors = zeros(b, Hits.dimEventName);
    exits = zeros(b, Hits.dimPath);
    bounces = zeros(b, Hits.dimPath);
  };

  func listBlock(p : Prepared, lo : Nat, hi : Nat, lists : BlockLists) {
    let { views; visitors; sessions; countryViews; countryVisitors; countrySessions; evCount; evVisitors; exits; bounces } = lists;
    let stamp = Array.tabulate<[var Nat]>(nDims, func d = VarArray.repeat<Nat>(0, views[d].size()));
    let evStamp = VarArray.repeat<Nat>(0, evCount.size());
    let countryStamp = VarArray.repeat<Nat>(0, countryViews.size());
    let head = VarArray.repeat<Nat>(0, p.visitorSlots);
    let next = VarArray.repeat<Nat>(0, Nat.sub(hi, lo));
    let cols = p.cols;

    // Pass 1, from the last row to the first: views and event counts; the matching rows of each
    // visitor are chained in row order (head, next; row + 1, 0 ends a chain).
    var i = hi;
    while (i > lo) {
      i := Nat.sub(i, 1);
      if (rowMatches(p, i)) {
        let w0 = cols.w0[i];
        let w1 = cols.w1[i];
        let w2 = cols.w2[i];
        let name = Hits.eventNameOfWord(w2);
        if (name == 0) {
          var d = 0;
          while (d < nDims) {
            views[d][Hits.dimOfWords(d, w0, w1, w2)] += 1;
            d += 1;
          };
          countryViews[Hits.countryOfWord(w2)] += 1;
        } else evCount[name] += 1;
        let v = Hits.visitorOfWord(w0);
        if (v != 0 and v < p.visitorSlots) {
          next[Nat.sub(i, lo)] := head[v];
          head[v] := i + 1;
        };
      };
    };

    // Pass 2, visitor by visitor: distinct visitors, sessions (on the key of the first matching
    // page view), exits (last page view of the session in the block) and bounces.
    var v = 1;
    while (v < p.visitorSlots) {
      var r = head[v];
      var prevSession = noSlot;
      while (r != 0) {
        let k = Nat.sub(r, 1);
        r := next[Nat.sub(k, lo)];
        let w0 = cols.w0[k];
        let w1 = cols.w1[k];
        let w2 = cols.w2[k];
        let name = Hits.eventNameOfWord(w2);
        if (name == 0) {
          let session = Nat.max(Hits.sessionOfWord(w0), 1);
          let fresh = session != prevSession;
          prevSession := session;
          var d = 0;
          while (d < nDims) {
            let id = Hits.dimOfWords(d, w0, w1, w2);
            if (stamp[d][id] != v) {
              stamp[d][id] := v;
              visitors[d][id] += 1;
            };
            if fresh sessions[d][id] += 1;
            d += 1;
          };
          let cid = Hits.countryOfWord(w2);
          if (countryStamp[cid] != v) {
            countryStamp[cid] := v;
            countryVisitors[cid] += 1;
          };
          if fresh countrySessions[cid] += 1;
          if fresh {
            let slot = p.offsets[v] + session;
            if (p.pvCount[slot] == 1) bounces[Hits.dimOfWords(Hits.dimPath, w0, w1, w2)] += 1;
            let last = p.lastPv[slot];
            if (last > lo and last <= hi and rowMatches(p, Nat.sub(last, 1))) {
              let l = Nat.sub(last, 1);
              exits[Hits.dimOfWords(Hits.dimPath, cols.w0[l], cols.w1[l], cols.w2[l])] += 1;
            };
          };
        } else if (evStamp[name] != v) {
          evStamp[name] := v;
          evVisitors[name] += 1;
        };
      };
      v += 1;
    };
  };

  func mergeBlockLists(b : Hits.Block, lists : BlockLists, m : Merged) {
    let { views; visitors; sessions; countryViews; countryVisitors; countrySessions; evCount; evVisitors; exits; bounces } = lists;
    var d = 0;
    while (d < nDims) {
      let texts = Hits.textsOf(b, d);
      var id = 1;
      while (id < texts.size()) {
        if (views[d][id] > 0) {
          let t = m.dims[d];
          let c = entryOf(t, texts[id]) * stride;
          t.counts[c + cViews] += views[d][id];
          t.counts[c + cVisitors] += visitors[d][id];
          t.counts[c + cSessions] += sessions[d][id];
          if (d == Hits.dimPath) {
            t.counts[c + cExits] += exits[id];
            t.counts[c + cBounces] += bounces[id];
          };
        };
        id += 1;
      };
      d += 1;
    };
    let countries = Hits.countryTexts(b);
    var cid = 0;
    while (cid < countries.size()) {
      if (countryViews[cid] > 0) {
        let t = m.countries;
        let c = entryOf(t, countries[cid]) * stride;
        t.counts[c + cViews] += countryViews[cid];
        t.counts[c + cVisitors] += countryVisitors[cid];
        t.counts[c + cSessions] += countrySessions[cid];
      };
      cid += 1;
    };
    let names = Hits.textsOf(b, Hits.dimEventName);
    var id = 1;
    while (id < names.size()) {
      if (evCount[id] > 0) {
        let c = entryOf(m.events, names[id]) * stride;
        m.events.counts[c + cViews] += evCount[id];
        m.events.counts[c + cVisitors] += evVisitors[id];
      };
      id += 1;
    };
  };

  // The entries with a non-zero `metric` count, best first (count descending, then key
  // ascending), at most Stats.maxRows. One pass with an insertion buffer: only the entries that
  // rank in the first rows are placed.
  func top(t : Table, metric : Nat) : [Nat] {
    let k = Stats.maxRows;
    let sel = VarArray.repeat<Nat>(0, k);
    var m = 0;
    var e = 0;
    while (e < t.n) {
      let v = t.counts[e * stride + metric];
      if (v > 0) {
        var admit = true;
        if (m == k) {
          let l = sel[k - 1];
          let lv = t.counts[l * stride + metric];
          admit := v > lv or (v == lv and Text.compare(t.keys[e], t.keys[l]) == #less);
        };
        if admit {
          var pos = if (m < k) m else Nat.sub(k, 1);
          label shift while (pos > 0) {
            let a = sel[pos - 1];
            let av = t.counts[a * stride + metric];
            if (av < v or (av == v and Text.compare(t.keys[a], t.keys[e]) == #greater)) {
              sel[pos] := a;
              pos -= 1;
            } else break shift;
          };
          sel[pos] := e;
          if (m < k) m += 1;
        };
      };
      e += 1;
    };
    Array.tabulate<Nat>(m, func i = sel[i]);
  };

  func rowsOf(t : Table) : [Types.Row] = Array.map<Nat, Types.Row>(
    top(t, cViews),
    func e = { key = t.keys[e]; views = t.counts[e * stride + cViews]; sessions = t.counts[e * stride + cSessions]; visitors = t.counts[e * stride + cVisitors] },
  );

  func pageRows(t : Table, metric : Nat) : [Types.PageRow] = Array.map<Nat, Types.PageRow>(
    top(t, metric),
    func e = {
      key = t.keys[e];
      views = t.counts[e * stride + cViews];
      sessions = t.counts[e * stride + cSessions];
      exits = t.counts[e * stride + cExits];
      bounces = t.counts[e * stride + cBounces];
    },
  );

  func result(site : Text, from : Nat, to : Nat, firstDay : ?Nat, partial : Bool, total : Types.Count, days : [Types.DayRow], durations : [Types.DurationRow], hours : [Types.HourRow], m : Merged) : Types.FilteredStats {
    {
      site; from; to; firstDay; partial; total; days; hours; durations;
      paths = rowsOf(m.dims[0]);
      referrers = rowsOf(m.dims[1]);
      utmSources = rowsOf(m.dims[2]);
      utmMediums = rowsOf(m.dims[3]);
      utmCampaigns = rowsOf(m.dims[4]);
      refs = rowsOf(m.dims[5]);
      devices = rowsOf(m.dims[6]);
      browsers = rowsOf(m.dims[7]);
      oses = rowsOf(m.dims[8]);
      languages = rowsOf(m.dims[9]);
      timeZones = rowsOf(m.dims[10]);
      countries = rowsOf(m.countries);
      events = Array.map<Nat, Types.EventRow>(
        top(m.events, cViews),
        func e = { name = m.events.keys[e]; count = m.events.counts[e * stride + cViews]; visitors = m.events.counts[e * stride + cVisitors] },
      );
      pages = pageRows(m.dims[Hits.dimPath], cViews);
      exitPages = pageRows(m.dims[Hits.dimPath], cExits);
    };
  };

  // The part `compute` and `conversions` share: the blocks of the range, `firstDay` and `partial`.
  type Scan = { first : ?Nat; f : Nat; t : Nat; blocks : [Hits.BlockRef]; partial : Bool };

  // Checks the filters (`Errors.invalidFilter`), clamps the range, and returns `Errors.rangeTooLarge`
  // when the blocks of the range hold more than `maxRows` rows, before any row is read.
  func scanOf(hits : Hits.State, site : Text, from : Nat, to : Nat, filters : [Types.Filter], today : Nat, maxRows : Nat) : Result.Result<Scan, Text> {
    if (not validate(filters)) return #err(Errors.invalidFilter);
    let first = Hits.firstDay(hits, site);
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
    #ok { first; f; t; blocks; partial };
  };

  /// Computes the filtered stats of `site` for [from, to] from the raw hits. Checks the filters
  /// (`Errors.invalidFilter`), clamps the range, and returns `Errors.rangeTooLarge` when the
  /// blocks of the range hold more than `maxRows` rows, before any row is read. `goals` are the
  /// goals of the site, named by the keys of a `goal` filter.
  public func computeOn(
    hits : Hits.State,
    site : Text,
    from : Nat,
    to : Nat,
    filters : [Types.Filter],
    goals : [Types.Goal],
    today : Nat,
    maxRows : Nat,
  ) : Result.Result<Types.FilteredStats, Text> = computeWithProps(hits, HitProps.empty(), site, from, to, filters, goals, today, maxRows);

  // Finds the overlapping blocks and checks their full row counts before decoding any rows.
  func recutScan(hits : Hits.State, site : Text, from : Nat, to : Nat, offsets : [Types.ZoneOffset], today : Nat, maxRows : Nat) : Result.Result<Scan, Text> {
    let ?oldest = Hits.firstDay(hits, site) else return #ok { first = null; f = from; t = Nat.min(to, today); blocks = []; partial = false };
    let start = Hits.blocksIn(hits, site, oldest, oldest)[0].block.start;
    let d0 = Zone.dayOf(offsets, start);
    let first = Int.abs(if (Zone.startOf(offsets, d0) == start) d0 else d0 + 1);
    let f = Nat.max(from, first);
    let t = Nat.min(to, today);
    let blocks = List.empty<Hits.BlockRef>();
    var partial = false;
    if (f <= t) {
      let lower = Zone.startOf(offsets, f);
      let upper = Zone.startOf(offsets, t + 1);
      let kept = Hits.days(hits, site);
      // Include the successor of the last possible candidate so its span can be capped.
      var last = t + 2;
      for (r in kept.vals()) {
        if (r.day > last) { last := r.day; break };
      };
      let earliest = if (f < 2) 0 else Nat.sub(f, 2);
      let candidates = Hits.blocksIn(hits, site, earliest, last);
      var rows = 0;
      var i = 0;
      while (i < candidates.size()) {
        let r = candidates[i];
        if (r.day > t + 2) break;
        let start = r.block.start;
        var end = start + (Hits.maxMinute + 1) * 60;
        i += 1;
        if (i < candidates.size()) end := Nat.min(end, candidates[i].block.start);
        if (start < end and lower < upper and start < upper and end > lower) {
          rows += r.count;
          if (rows > maxRows) return #err(Errors.rangeTooLarge);
          if (r.full) partial := true;
          List.add(blocks, r);
        };
      };
    };
    #ok { first = ?first; f; t; blocks = List.toArray(blocks); partial };
  };

  func addCounts(to : Counts, from : Counts) {
    to.views += from.views;
    to.visitors += from.visitors;
    to.sessions += from.sessions;
    to.bounces += from.bounces;
    to.seconds += from.seconds;
  };

  /// The filtered stats with the rows grouped by the local day of the current zone (`offsets`).
  public func recutOn(
    hits : Hits.State,
    site : Text,
    from : Nat,
    to : Nat,
    filters : [Types.Filter],
    goals : [Types.Goal],
    offsets : [Types.ZoneOffset],
    today : Nat,
    maxRows : Nat,
  ) : Result.Result<Types.FilteredStats, Text> {
    if (not validate(filters)) return #err(Errors.invalidFilter);
    let { first; f; t; blocks; partial } = switch (recutScan(hits, site, from, to, offsets, today, maxRows)) {
      case (#ok x) x;
      case (#err e) return #err e;
    };

    // Hour rows use the original block-day range, even when it differs from the recut range.
    let hourFrom = switch (Hits.firstDay(hits, site)) { case (?d) Nat.max(from, d); case null from };
    let wantHours = hourFrom <= t and t <= hourFrom + 1;
    let hours = newHours(if wantHours Nat.sub(t + 1, hourFrom) * 24 else 0);
    let merged = newMerged();
    let total = newCounts();
    var days = PureMap.empty<Nat, Counts>();
    func countsOf(day : Nat) : Counts {
      switch (PureMap.get(days, Nat.compare, day)) {
        case (?c) c;
        case null {
          let c = newCounts();
          days := PureMap.add(days, Nat.compare, day, c);
          c;
        };
      };
    };

    for (r in blocks.vals()) {
      let b = r.block;
      let startDay = Zone.dayOf(offsets, b.start);
      if (startDay >= f and startDay <= t) ignore countsOf(Int.abs(startDay));
      let prep = prepare(b, r.count, filters, goals, false, null);
      let cols = switch prep {
        case (?p) {
          if (wantHours and r.day >= hourFrom and r.day <= t) {
            ignore countBlock(p, 0, p.n, ?(Nat.sub(r.day, hourFrom) * 24), hours);
          };
          p.cols;
        };
        case null Hits.columns(b);
      };
      let lists = switch prep { case (?_) ?newBlockLists(b); case null null };
      func localDay(i : Nat) : Int = Zone.dayOf(offsets, b.start + Hits.minuteOfWord(cols.w0[i]) * 60);
      var lo = 0;
      while (lo < r.count) {
        let day = localDay(lo);
        // The rows of this day are contiguous, so find the end without converting every row.
        var hi = r.count;
        var after = lo + 1;
        while (after < hi) {
          let mid = (after + hi) / 2;
          if (localDay(mid) == day) after := mid + 1 else hi := mid;
        };
        if (day >= f and day <= t) {
          let counts = countsOf(Int.abs(day));
          switch (prep, lists) {
            case (?p, ?blockLists) {
              listBlock(p, lo, hi, blockLists);
              let c = countBlock(p, lo, hi, null, hours);
              addCounts(counts, c);
              addCounts(total, c);
            };
            case _ {};
          };
        };
        lo := hi;
      };
      switch lists {
        case (?blockLists) mergeBlockLists(b, blockLists, merged);
        case null {};
      };
    };

    if wantHours {
      for (r in Hits.blocksIn(hits, site, hourFrom, t).vals()) {
        if (Array.any<Hits.BlockRef>(blocks, func b = b.day == r.day)) continue;
        let ?p = prepare(r.block, r.count, filters, goals, false, null) else continue;
        ignore countBlock(p, 0, p.n, ?(Nat.sub(r.day, hourFrom) * 24), hours);
      };
    };

    let entries = Iter.toArray(PureMap.entries(days));
    let dayRows = Array.map<(Nat, Counts), Types.DayRow>(entries, func((day, c)) = {
      day; views = c.views; sessions = c.sessions; visitors = c.visitors; bounces = c.bounces;
    });
    let durations = Array.map<(Nat, Counts), Types.DurationRow>(entries, func((day, c)) = { day; seconds = c.seconds });
    let counts = { views = total.views; sessions = total.sessions; visitors = total.visitors; bounces = total.bounces };
    #ok(result(site, from, to, first, partial, counts, dayRows, durations, hourRowsOf(hourFrom, hours), merged));
  };

  /// `computeOn` with the property side lists `props`, for the `prop:<name>` filters.
  public func computeWithProps(
    hits : Hits.State,
    props : HitProps.State,
    site : Text,
    from : Nat,
    to : Nat,
    filters : [Types.Filter],
    goals : [Types.Goal],
    today : Nat,
    maxRows : Nat,
  ) : Result.Result<Types.FilteredStats, Text> {
    let { first; f; t; blocks; partial } = switch (scanOf(hits, site, from, to, filters, today, maxRows)) {
      case (#ok x) x;
      case (#err e) return #err e;
    };
    let wantHours = f <= t and t <= f + 1;
    let hours = newHours(if wantHours (Nat.sub(t + 1, f)) * 24 else 0);
    var total : Types.Count = { views = 0; sessions = 0; visitors = 0; bounces = 0 };
    let merged = newMerged();
    let secondsOf = VarArray.repeat<Nat>(0, blocks.size());
    var bi = 0;
    let dayRows = Array.map<Hits.BlockRef, Types.DayRow>(
      blocks,
      func(r) {
        let c = switch (prepare(r.block, r.count, filters, goals, false, HitProps.get(props, site, r.day))) {
          case (?p) {
            let lists = newBlockLists(r.block);
            listBlock(p, 0, p.n, lists);
            mergeBlockLists(r.block, lists, merged);
            countBlock(p, 0, p.n, if wantHours ?(Nat.sub(r.day, f) * 24) else null, hours);
          };
          case null newCounts();
        };
        secondsOf[bi] := c.seconds;
        bi += 1;
        total := {
          views = total.views + c.views;
          sessions = total.sessions + c.sessions;
          visitors = total.visitors + c.visitors;
          bounces = total.bounces + c.bounces;
        };
        { day = r.day; views = c.views; sessions = c.sessions; visitors = c.visitors; bounces = c.bounces };
      },
    );
    let durations = Array.tabulate<Types.DurationRow>(blocks.size(), func(i) = { day = blocks[i].day; seconds = secondsOf[i] });
    #ok(result(site, from, to, first, partial, total, dayRows, durations, hourRowsOf(f, hours), merged));
  };

  /// `computeOn` for the UTC day of `nowNs`.
  public func compute(
    hits : Hits.State,
    site : Text,
    from : Nat,
    to : Nat,
    filters : [Types.Filter],
    goals : [Types.Goal],
    nowNs : Int,
    maxRows : Nat,
  ) : Result.Result<Types.FilteredStats, Text> = computeOn(hits, site, from, to, filters, goals, Visitor.dayOf(nowNs), maxRows);

  /// The conversions of the goals of `site` for [from, to]: for each goal, the rows that match it in a
  /// session that matches the filters, and their distinct visitors within a day summed over the days.
  /// A session matches when it holds a page view row that `compute` counts; with no filter every row
  /// counts. Same errors as `compute`.
  public func conversionsOn(
    hits : Hits.State,
    site : Text,
    from : Nat,
    to : Nat,
    filters : [Types.Filter],
    goals : [Types.Goal],
    today : Nat,
    maxRows : Nat,
  ) : Result.Result<Types.Conversions, Text> = conversionsWithRevenue(hits, HitProps.empty(), HitRevenue.empty(), site, from, to, filters, goals, today, maxRows);

  /// `conversionsOn` with the property side lists `props`, for the `prop:<name>` filters.
  public func conversionsWithProps(
    hits : Hits.State,
    props : HitProps.State,
    site : Text,
    from : Nat,
    to : Nat,
    filters : [Types.Filter],
    goals : [Types.Goal],
    today : Nat,
    maxRows : Nat,
  ) : Result.Result<Types.Conversions, Text> = conversionsWithRevenue(hits, props, HitRevenue.empty(), site, from, to, filters, goals, today, maxRows);

  /// `conversionsWithProps` with the revenue side lists `revenue`.
  public func conversionsWithRevenue(
    hits : Hits.State,
    props : HitProps.State,
    revenue : HitRevenue.State,
    site : Text,
    from : Nat,
    to : Nat,
    filters : [Types.Filter],
    goals : [Types.Goal],
    today : Nat,
    maxRows : Nat,
  ) : Result.Result<Types.Conversions, Text> {
    let { first; blocks; partial } = switch (scanOf(hits, site, from, to, filters, today, maxRows)) {
      case (#ok x) x;
      case (#err e) return #err e;
    };
    let ng = goals.size();
    let convs = VarArray.repeat<Nat>(0, ng);
    let visitors = VarArray.repeat<Nat>(0, ng);
    let revSum = VarArray.repeat<Nat>(0, ng);
    let revCount = VarArray.repeat<Nat>(0, ng);
    let anyGoalCurrency = Array.any<Types.Goal>(goals, func g = g.currency != null);
    var total = 0;
    let all = filters.size() == 0;
    for (r in blocks.vals()) {
      switch (prepare(r.block, r.count, filters, goals, true, HitProps.get(props, site, r.day))) {
        case (?p) {
          // Pass 1: the sessions holding a matching page view, and the visitors of the range.
          let sessionOk = VarArray.repeat<Bool>(false, p.pvCount.size());
          let visSeen = VarArray.repeat<Bool>(false, p.visitorSlots);
          var i = 0;
          while (i < p.n) {
            if (Hits.eventNameOfWord(p.cols.w2[i]) == 0 and rowMatches(p, i)) {
              let slot = slotOf(p, i);
              if (slot != noSlot) {
                sessionOk[slot] := true;
                let v = Hits.visitorOfWord(p.cols.w0[i]);
                if (not visSeen[v]) { visSeen[v] := true; total += 1 };
              };
            };
            i += 1;
          };
          // Revenue columns for this block, with currency ids mapped to text once per block.
          let revCols = if anyGoalCurrency Hits.revenueColumns(r.block, HitRevenue.get(revenue, site, r.day)) else HitRevenue.columns(null);
          let revN = revCols.rows.size();
          let curTexts : [Text] = if (revN > 0) {
            Array.tabulate<Text>(Hits.tableSize(r.block, Hits.dimCurrency) + 1, func id = Hits.currencyOf(r.block, id));
          } else [];
          var ri = 0;
          // Pass 2: the rows that match a goal, in a matching session.
          let goalSeen = VarArray.repeat<Nat>(0, p.visitorSlots);
          i := 0;
          while (i < p.n) {
            let rowMask = goalsOfRow(p, i);
            if (rowMask != 0) {
              var mask = Nat.toNat64(rowMask);
              let slot = slotOf(p, i);
              if (if (slot == noSlot) all else (all or sessionOk[slot])) {
                let v = if (slot == noSlot) 0 else Hits.visitorOfWord(p.cols.w0[i]);
                var fresh : Nat64 = 0;
                if (v != 0) {
                  let seen = Nat.toNat64(goalSeen[v]);
                  fresh := mask & ^seen;
                  goalSeen[v] := Nat64.toNat(seen | mask);
                };
                while (ri < revN and revCols.rows[ri] < i) { ri += 1 };
                let hasRev = ri < revN and revCols.rows[ri] == i;
                let rowCur = if hasRev {
                  let cid = revCols.currencies[ri];
                  if (cid < curTexts.size()) curTexts[cid] else "";
                } else "";
                let rowAmt = if hasRev revCols.amounts[ri] else 0;
                while (mask != 0) {
                  let g = Nat64.toNat(Nat64.bitcountTrailingZero(mask));
                  convs[g] += 1;
                  if (fresh >> Nat.toNat64(g) & 1 == 1) visitors[g] += 1;
                  if hasRev {
                    switch (goals[g].currency) {
                      case (?c) {
                        if (c == rowCur) {
                          revSum[g] += rowAmt;
                          revCount[g] += 1;
                        };
                      };
                      case null {};
                    };
                  };
                  mask := mask & (mask - 1);
                };
              };
            };
            i += 1;
          };
        };
        case null {};
      };
    };
    #ok { firstDay = first; partial; visitors = total; goals = Array.tabulate<Types.GoalConversions>(ng, func g = {
      name = goals[g].name;
      conversions = convs[g];
      visitors = visitors[g];
      currency = goals[g].currency;
      revenue = switch (goals[g].currency) { case (?_) ?revSum[g]; case null null };
      revenueCount = switch (goals[g].currency) { case (?_) ?revCount[g]; case null null };
    }) };
  };

  /// `conversionsOn` for the UTC day of `nowNs`.
  public func conversions(
    hits : Hits.State,
    site : Text,
    from : Nat,
    to : Nat,
    filters : [Types.Filter],
    goals : [Types.Goal],
    nowNs : Int,
    maxRows : Nat,
  ) : Result.Result<Types.Conversions, Text> = conversionsOn(hits, site, from, to, filters, goals, Visitor.dayOf(nowNs), maxRows);

  /// Sums daily visitor counts for each step reached in stored row order, one step per row.
  /// Skips visitor 0. With filters, a visitor needs a matching page view that day.
  /// Steps match like goals and the range and errors are the same as `computeOn`.
  public func funnelOn(
    hits : Hits.State,
    props : HitProps.State,
    site : Text,
    from : Nat,
    to : Nat,
    steps : [Types.GoalKind],
    filters : [Types.Filter],
    goals : [Types.Goal],
    today : Nat,
    maxRows : Nat,
  ) : Result.Result<{ firstDay : ?Nat; partial : Bool; visitors : [Nat] }, Text> {
    let { first; blocks; partial } = switch (scanOf(hits, site, from, to, filters, today, maxRows)) {
      case (#ok x) x;
      case (#err e) return #err e;
    };
    let stepGoals = Array.map<Types.GoalKind, Types.Goal>(steps, func kind = { name = ""; kind; currency = null });
    let stepBits = Array.tabulate<Nat64>(steps.size(), func i = 1 << Nat.toNat64(i));
    let visitors = VarArray.repeat<Nat>(0, steps.size());
    let all = filters.size() == 0;
    for (r in blocks.vals()) {
      let ?prepared = prepare(r.block, r.count, filters, goals, false, HitProps.get(props, site, r.day)) else continue;
      // prepare has resolved the site's goal filters. Use the row mask lookup for the steps now.
      let p = { prepared with goalMasks = ?goalMasksOf(r.block, stepGoals) };
      let reached = VarArray.repeat<Nat>(0, p.visitorSlots);
      let inFunnel = VarArray.repeat<Bool>(false, if all 0 else p.visitorSlots);
      var i = 0;
      while (i < p.n) {
        let v = Hits.visitorOfWord(p.cols.w0[i]);
        if (v != 0 and v < p.visitorSlots) {
          if (not all and not inFunnel[v] and Hits.eventNameOfWord(p.cols.w2[i]) == 0 and rowMatches(p, i)) {
            inFunnel[v] := true;
          };
          let next = reached[v];
          if (next < stepBits.size() and Nat.toNat64(goalsOfRow(p, i)) & stepBits[next] != 0) {
            reached[v] := next + 1;
          };
        };
        i += 1;
      };
      var v = 1;
      while (v < p.visitorSlots) {
        if (all or inFunnel[v]) {
          var step = 0;
          while (step < reached[v]) {
            visitors[step] += 1;
            step += 1;
          };
        };
        v += 1;
      };
    };
    #ok { firstDay = first; partial; visitors = VarArray.toArray(visitors) };
  };

  // The most values of one property name in the result.
  let maxPropValues : Nat = 100;

  /// The property values of the rows of event `event` for [from, to]: for each property name that
  /// occurs, at most 100 values sorted by count descending, then value ascending. Rows count when their
  /// session matches the filters (a session holds a page view row that `computeOn` counts); with no
  /// filter every row counts. `visitors` are the distinct visitors of the rows within a day, summed over
  /// the days (a row without a session adds none). Same errors as `computeOn`.
  public func eventPropsOn(
    hits : Hits.State,
    props : HitProps.State,
    site : Text,
    from : Nat,
    to : Nat,
    event : Text,
    filters : [Types.Filter],
    goals : [Types.Goal],
    today : Nat,
    maxRows : Nat,
  ) : Result.Result<Types.EventProps, Text> {
    let { first; blocks; partial } = switch (scanOf(hits, site, from, to, filters, today, maxRows)) {
      case (#ok x) x;
      case (#err e) return #err e;
    };
    let all = filters.size() == 0;
    // key: name # "\n" # value (a property name has no newline); counts: rows, visitors
    let t = newTable();
    for (r in blocks.vals()) {
      let b = r.block;
      let side = HitProps.get(props, site, r.day);
      let ?evId = Hits.idOf(b, Hits.dimEventName, event) else continue;
      let ?_ = side else continue;
      if (not Hits.hasProps(b)) continue;
      let ?p = prepare(b, r.count, filters, goals, false, side) else continue;
      let sessionOk = VarArray.repeat<Bool>(false, if all 0 else p.pvCount.size());
      if (not all) {
        var i = 0;
        while (i < p.n) {
          if (Hits.eventNameOfWord(p.cols.w2[i]) == 0 and rowMatches(p, i)) {
            let slot = slotOf(p, i);
            if (slot != noSlot) sessionOk[slot] := true;
          };
          i += 1;
        };
      };
      let pc = Hits.propColumns(b, side);
      let names = Hits.propNames(b);
      let values = Array.tabulate<[Text]>(names.size(), func i = Hits.propValues(b, i));
      // counts and visitor stamps by (name id, value id); matching entries are chained by visitor so
      // Pass 2 can count distinct visitors with `stamp` even when visitors interleave in row order.
      let counts = Array.tabulate<[var Nat]>(names.size(), func i = VarArray.repeat<Nat>(0, values[i].size()));
      let visitors = Array.tabulate<[var Nat]>(names.size(), func i = VarArray.repeat<Nat>(0, values[i].size()));
      let stamp = Array.tabulate<[var Nat]>(names.size(), func i = VarArray.repeat<Nat>(0, values[i].size()));
      let head = VarArray.repeat<Nat>(0, p.visitorSlots);
      let next = VarArray.repeat<Nat>(0, pc.rows.size());
      var anyVis = false;
      var e = 0;
      while (e < pc.rows.size()) {
        let row = pc.rows[e];
        if (row < p.n and Hits.eventNameOfWord(p.cols.w2[row]) == evId) {
          let slot = slotOf(p, row);
          if (if (slot == noSlot) all else (all or sessionOk[slot])) {
            let nid = pc.names[e];
            let vid = pc.values[e];
            if (nid < counts.size() and vid < counts[nid].size()) {
              counts[nid][vid] += 1;
              if (slot != noSlot) {
                let v = Hits.visitorOfWord(p.cols.w0[row]);
                next[e] := head[v];
                head[v] := e + 1;
                anyVis := true;
              };
            };
          };
        };
        e += 1;
      };
      if anyVis {
        var v = 1;
        while (v < p.visitorSlots) {
          var k = head[v];
          while (k != 0) {
            let idx = Nat.sub(k, 1);
            k := next[idx];
            let nid = pc.names[idx];
            let vid = pc.values[idx];
            if (stamp[nid][vid] != v) {
              stamp[nid][vid] := v;
              visitors[nid][vid] += 1;
            };
          };
          v += 1;
        };
      };
      var nid = 1;
      while (nid < names.size()) {
        var vid = 1;
        while (vid < values[nid].size()) {
          if (counts[nid][vid] > 0) {
            let c = entryOf(t, names[nid] # "\n" # values[nid][vid]) * stride;
            t.counts[c + cViews] += counts[nid][vid];
            t.counts[c + cVisitors] += visitors[nid][vid];
          };
          vid += 1;
        };
        nid += 1;
      };
    };
    // group the entries by name
    let groups = Array.tabulate<(Text, Text, Nat, Nat)>(t.n, func e {
      let key = t.keys[e];
      let chars = Text.toArray(key);
      var cut = 0;
      while (chars[cut] != '\n') { cut += 1 };
      (
        Text.fromArray(Array.sliceToArray(chars, 0, cut)),
        Text.fromArray(Array.sliceToArray(chars, cut + 1, chars.size())),
        t.counts[e * stride + cViews],
        t.counts[e * stride + cVisitors],
      );
    });
    let sorted = Array.sort<(Text, Text, Nat, Nat)>(groups, func(a, b) {
      switch (Text.compare(a.0, b.0)) {
        case (#equal) {
          if (a.2 > b.2) #less else if (a.2 < b.2) #greater else Text.compare(a.1, b.1);
        };
        case o o;
      };
    });
    var out : [Types.PropRows] = [];
    var i = 0;
    while (i < sorted.size()) {
      let name = sorted[i].0;
      var j = i;
      while (j < sorted.size() and sorted[j].0 == name) { j += 1 };
      let n = Nat.min(j - i, maxPropValues);
      let rows = Array.tabulate<Types.PropValueRow>(n, func k = { value = sorted[i + k].1; count = sorted[i + k].2; visitors = sorted[i + k].3 });
      out := Array.concat(out, [{ name; values = rows }]);
      i := j;
    };
    #ok { firstDay = first; partial; props = out };
  };

  /// `eventPropsOn` for the UTC day of `nowNs`.
  public func eventProps(
    hits : Hits.State,
    props : HitProps.State,
    site : Text,
    from : Nat,
    to : Nat,
    event : Text,
    filters : [Types.Filter],
    goals : [Types.Goal],
    nowNs : Int,
    maxRows : Nat,
  ) : Result.Result<Types.EventProps, Text> = eventPropsOn(hits, props, site, from, to, event, filters, goals, Visitor.dayOf(nowNs), maxRows);
};
