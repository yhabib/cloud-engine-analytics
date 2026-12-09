import Int "mo:core/Int";
import Iter "mo:core/Iter";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Types "Types";
import Visitor "Visitor";

module {
  /// Days kept: a day d is kept only while d + retentionDays > today.
  public let retentionDays : Nat = 396;
  /// A visitor idle for at least this long starts a new session.
  public let sessionTimeoutNs : Int = 1_800_000_000_000;
  /// Most keys in one dimension map of one day; further keys become "(other)".
  public let maxKeys : Nat = 1000;

  /// Most distinct visitors of one site counted in one day. After that, page views of
  /// new visitors are still counted as views, but not as visitors or sessions, and no
  /// session state is kept for them.
  public let maxVisitorsPerDay : Nat = 100_000;

  let other : Text = "(other)";

  type Days = PureMap.Map<Nat, Types.Day>;

  /// Aggregates plus the session state of the current day only.
  public type State = {
    sites : PureMap.Map<Text, Days>;
    day : Nat;
    /// "site\nvisitor" -> time of the last page view
    last : PureMap.Map<Text, Int>;
    /// "site\nvisitor" (keys of `last`) -> stored path key of the visitor's last page view today
    lastPath : PureMap.Map<Text, Text>;
    /// "site\nvisitor\ndimension\nkey" seen today
    seen : PureSet.Set<Text>;
    /// "site\nvisitor" (keys of `last`) whose current session has had exactly one page view
    bouncing : PureSet.Set<Text>;
  };

  public func empty() : State = {
    sites = PureMap.empty<Text, Days>();
    day = 0;
    last = PureMap.empty<Text, Int>();
    lastPath = PureMap.empty<Text, Text>();
    seen = PureSet.empty<Text>();
    bouncing = PureSet.empty<Text>();
  };

  let zero : Types.KeyCount = { views = 0; sessions = 0; visitors = 0 };
  let zeroTotal : Types.Count = { views = 0; sessions = 0; visitors = 0; bounces = 0 };

  func emptyDay() : Types.Day = {
    total = zeroTotal;
    path = PureMap.empty<Text, Types.KeyCount>();
    referrer = PureMap.empty<Text, Types.KeyCount>();
    utmSource = PureMap.empty<Text, Types.KeyCount>();
    utmMedium = PureMap.empty<Text, Types.KeyCount>();
    utmCampaign = PureMap.empty<Text, Types.KeyCount>();
    ref = PureMap.empty<Text, Types.KeyCount>();
    device = PureMap.empty<Text, Types.KeyCount>();
    browser = PureMap.empty<Text, Types.KeyCount>();
    os = PureMap.empty<Text, Types.KeyCount>();
    language = PureMap.empty<Text, Types.KeyCount>();
    timeZone = PureMap.empty<Text, Types.KeyCount>();
    events = PureMap.empty<Text, Types.KeyCount>();
    pages = PureMap.empty<Text, Types.PageCount>();
  };

  /// The oldest kept day for `today` (0 if that would be negative).
  public func oldestDay(today : Nat) : Nat {
    if (today + 1 > retentionDays) today + 1 - retentionDays else 0;
  };

  /// Removes every day d with d + retentionDays <= today, and sites left empty.
  public func prune(s : State, today : Nat) : State {
    let oldest = oldestDay(today);
    var sites = PureMap.empty<Text, Days>();
    for ((site, ds) in PureMap.entries(s.sites)) {
      let kept = PureMap.filter<Nat, Types.Day>(ds, Nat.compare, func(d, _) = d >= oldest);
      if (not PureMap.isEmpty(kept)) sites := PureMap.add(sites, Text.compare, site, kept);
    };
    { s with sites };
  };

  /// True when the `path` map of `site` on `day` has `path` as a key. Read-only.
  public func hasPath(s : State, site : Text, day : Nat, path : Text) : Bool {
    let ?ds = PureMap.get(s.sites, Text.compare, site) else return false;
    let ?d = PureMap.get(ds, Nat.compare, day) else return false;
    PureMap.containsKey(d.path, Text.compare, path);
  };

  /// Stored days of `site` in [from, to], ascending.
  public func days(s : State, site : Text, from : Nat, to : Nat) : [(Nat, Types.Day)] {
    if (from > to) return [];
    switch (PureMap.get(s.sites, Text.compare, site)) {
      case null [];
      case (?ds) {
        Iter.toArray(Iter.filter(PureMap.entries(ds), func((d, _) : (Nat, Types.Day)) : Bool = d >= from and d <= to));
      };
    };
  };

  /// The per-site reset: removes the session state of `site` and its days older than
  /// `oldestDay(today)`; the site goes when no day is left. Other sites and `day` stay.
  public func resetSite(s : State, site : Text, today : Nat) : State {
    let prefix = site # "\n";
    let oldest = oldestDay(today);
    let sites = switch (PureMap.get(s.sites, Text.compare, site)) {
      case null s.sites;
      case (?ds) {
        let kept = PureMap.filter<Nat, Types.Day>(ds, Nat.compare, func(d, _) = d >= oldest);
        if (PureMap.isEmpty(kept)) PureMap.remove(s.sites, Text.compare, site) else PureMap.add(s.sites, Text.compare, site, kept);
      };
    };
    {
      s with
      sites;
      last = PureMap.filter<Text, Int>(s.last, Text.compare, func(k, _) = not Text.startsWith(k, #text prefix));
      lastPath = PureMap.filter<Text, Text>(s.lastPath, Text.compare, func(k, _) = not Text.startsWith(k, #text prefix));
      seen = PureSet.filter<Text>(s.seen, Text.compare, func(k) = not Text.startsWith(k, #text prefix));
      bouncing = PureSet.filter<Text>(s.bouncing, Text.compare, func(k) = not Text.startsWith(k, #text prefix));
    };
  };

  /// Removes all days of `site` and its session state.
  public func deleteSite(s : State, site : Text) : State {
    let prefix = site # "\n";
    {
      s with
      sites = PureMap.remove(s.sites, Text.compare, site);
      last = PureMap.filter<Text, Int>(s.last, Text.compare, func(k, _) = not Text.startsWith(k, #text prefix));
      lastPath = PureMap.filter<Text, Text>(s.lastPath, Text.compare, func(k, _) = not Text.startsWith(k, #text prefix));
      seen = PureSet.filter<Text>(s.seen, Text.compare, func(k) = not Text.startsWith(k, #text prefix));
      bouncing = PureSet.filter<Text>(s.bouncing, Text.compare, func(k) = not Text.startsWith(k, #text prefix));
    };
  };

  // The stored key for `key` in a dimension map: "(other)" when it is new and the map is full.
  func capped<V>(m : PureMap.Map<Text, V>, key : Text) : Text {
    if (PureMap.size(m) >= maxKeys and not PureMap.containsKey(m, Text.compare, key)) other else key;
  };

  /// The keys the day map of `site` and `day` holds for `hit` (the rule of the aggregates: the
  /// key when the map has it or is not full, else "(other)"). Pure. Called after `recordCounted`,
  /// it gives exactly the keys that the aggregates used. The path is taken as it is.
  public func storedHit(s : State, site : Text, day : Nat, hit : Types.Hit) : Types.Hit {
    let d = switch (PureMap.get(s.sites, Text.compare, site)) {
      case (?ds) PureMap.get(ds, Nat.compare, day);
      case null null;
    };
    let dd = switch (d) { case (?x) x; case null emptyDay() };
    {
      name = if (hit.name == Types.pageview) hit.name else capped(dd.events, hit.name);
      path = capped(dd.path, hit.path);
      referrer = capped(dd.referrer, hit.referrer);
      utmSource = capped(dd.utmSource, hit.utmSource);
      utmMedium = capped(dd.utmMedium, hit.utmMedium);
      utmCampaign = capped(dd.utmCampaign, hit.utmCampaign);
      ref = capped(dd.ref, hit.ref);
      device = capped(dd.device, hit.device);
      browser = capped(dd.browser, hit.browser);
      os = capped(dd.os, hit.os);
      language = capped(dd.language, hit.language);
      timeZone = capped(dd.timeZone, hit.timeZone);
    };
  };

  func addKey(c : Types.KeyCount, views : Nat, sessions : Nat, visitors : Nat) : Types.KeyCount = {
    views = c.views + views;
    sessions = c.sessions + sessions;
    visitors = c.visitors + visitors;
  };

  func addCount(c : Types.Count, views : Nat, sessions : Nat, visitors : Nat) : Types.Count = {
    views = c.views + views;
    sessions = c.sessions + sessions;
    visitors = c.visitors + visitors;
    bounces = c.bounces;
  };

  // Records one page view on a dimension map. Returns the map and the stored key.
  func bump(
    m : PureMap.Map<Text, Types.KeyCount>,
    key : Text,
    newSession : Bool,
    seenKey : Text -> Bool,
  ) : (PureMap.Map<Text, Types.KeyCount>, Text) {
    let k = capped(m, key);
    let c = switch (PureMap.get(m, Text.compare, k)) { case (?c) c; case null zero };
    let nc = addKey(c, 1, if newSession 1 else 0, if (seenKey(k)) 0 else 1);
    (PureMap.add(m, Text.compare, k, nc), k);
  };

  // Counts one page view on a dimension map as a view only.
  func bumpViews(m : PureMap.Map<Text, Types.KeyCount>, key : Text) : PureMap.Map<Text, Types.KeyCount> {
    let k = capped(m, key);
    let c = switch (PureMap.get(m, Text.compare, k)) { case (?c) c; case null zero };
    PureMap.add(m, Text.compare, k, addKey(c, 1, 0, 0));
  };

  /// The day-change step: if `today > s.day`, moves to `today`, clears the visitor state
  /// (`last`, `lastPath`, `seen`, `bouncing`) and prunes old days; otherwise returns `s` unchanged.
  public func resetDay(s : State, today : Nat) : State {
    if (today > s.day) {
      prune({ s with day = today; last = PureMap.empty<Text, Int>(); lastPath = PureMap.empty<Text, Text>(); seen = PureSet.empty<Text>(); bouncing = PureSet.empty<Text>() }, today);
    } else s;
  };

  /// What one recorded hit added to the total of its day.
  /// `bounceRemovedFrom` is the start time (ns) of the session whose bounce was removed by
  /// this page view: the time of the visitor's previous page view.
  /// `seconds` is the time since the visitor's previous page view, in whole seconds, when this
  /// page view continues a session (else 0); its sums are the session durations.
  public type Counted = {
    views : Nat;
    sessions : Nat;
    visitors : Nat;
    bounceAdded : Bool;
    bounceRemovedFrom : ?Int;
    seconds : Nat;
  };

  let nothing : Counted = { views = 0; sessions = 0; visitors = 0; bounceAdded = false; bounceRemovedFrom = null; seconds = 0 };

  /// A day change is `resetDay`.
  /// Records a page view or custom event of `visitor` on `site` at `nowNs`, and returns what
  /// it counted for the total of the day. A page view of a visitor not yet in `last` today,
  /// when the site already has `maxVisitors` visitors today, only adds views (total and every
  /// dimension); no session, visitor, `last` or `seen` entry is added. Visitors already in
  /// `last` and custom events are counted as usual.
  /// A custom event counts nothing; a page view over the cap counts one view only.
  public func recordCounted(s0 : State, site : Text, visitor : Text, nowNs : Int, hit : Types.Hit, maxVisitors : Nat) : (State, Counted) {
    let d = Visitor.dayOf(nowNs);
    recordCountedOn(resetDay(s0, d), site, visitor, nowNs, d, hit, maxVisitors);
  };

  /// `recordCounted` without the day-change step: records into day `today` (the day of the
  /// site) and leaves `s.day` as it is.
  public func recordCountedOn(s : State, site : Text, visitor : Text, nowNs : Int, today : Nat, hit : Types.Hit, maxVisitors : Nat) : (State, Counted) {
    let ds = switch (PureMap.get(s.sites, Text.compare, site)) { case (?x) x; case null PureMap.empty<Nat, Types.Day>() };
    let day = switch (PureMap.get(ds, Nat.compare, today)) { case (?x) x; case null emptyDay() };

    let vkey = site # "\n" # visitor;
    if (hit.name != Types.pageview) {
      let k = capped(day.events, hit.name);
      let c = switch (PureMap.get(day.events, Text.compare, k)) { case (?c) c; case null zero };
      var seen = s.seen;
      var newVisitor = false;
      if (PureMap.containsKey(s.last, Text.compare, vkey)) {
        let id = vkey # "\nevent\n" # k;
        if (not PureSet.contains(seen, Text.compare, id)) {
          seen := PureSet.add(seen, Text.compare, id);
          newVisitor := true;
        };
      };
      let nc = addKey(c, 1, 0, if newVisitor 1 else 0);
      let nd = { day with events = PureMap.add(day.events, Text.compare, k, nc) };
      return (put({ s with seen }, site, ds, today, nd), nothing);
    };

    if (not PureMap.containsKey(s.last, Text.compare, vkey) and day.total.visitors >= maxVisitors) {
      let nd : Types.Day = {
        day with
        total = addCount(day.total, 1, 0, 0);
        path = bumpViews(day.path, hit.path);
        referrer = bumpViews(day.referrer, hit.referrer);
        utmSource = bumpViews(day.utmSource, hit.utmSource);
        utmMedium = bumpViews(day.utmMedium, hit.utmMedium);
        utmCampaign = bumpViews(day.utmCampaign, hit.utmCampaign);
        ref = bumpViews(day.ref, hit.ref);
        device = bumpViews(day.device, hit.device);
        browser = bumpViews(day.browser, hit.browser);
        os = bumpViews(day.os, hit.os);
        language = bumpViews(day.language, hit.language);
        timeZone = bumpViews(day.timeZone, hit.timeZone);
      };
      return (put(s, site, ds, today, nd), { nothing with views = 1 });
    };
    let newSession = switch (PureMap.get(s.last, Text.compare, vkey)) {
      case null true;
      case (?t) nowNs - t >= sessionTimeoutNs;
    };
    var seen = s.seen;
    // Marks (dimension, key) as seen; true if it already was.
    func mark(dim : Text, key : Text) : Bool {
      let id = vkey # "\n" # dim # "\n" # key;
      let was = PureSet.contains(seen, Text.compare, id);
      if (not was) seen := PureSet.add(seen, Text.compare, id);
      was;
    };
    let totalSeen = mark("total", "");
    var total = addCount(day.total, 1, if newSession 1 else 0, if totalSeen 0 else 1);
    var bouncing = s.bouncing;
    var bounceAdded = false;
    var bounceRemovedFrom : ?Int = null;
    if newSession {
      bounceAdded := true;
      total := { total with bounces = total.bounces + 1 };
      bouncing := PureSet.add(bouncing, Text.compare, vkey);
    } else if (PureSet.contains(bouncing, Text.compare, vkey)) {
      if (total.bounces > 0) total := { total with bounces = total.bounces - 1 };
      bounceRemovedFrom := PureMap.get(s.last, Text.compare, vkey);
      bouncing := PureSet.remove(bouncing, Text.compare, vkey);
    };
    func dim(name : Text, m : PureMap.Map<Text, Types.KeyCount>, key : Text) : PureMap.Map<Text, Types.KeyCount> {
      bump(m, key, newSession, func(k) = mark(name, k)).0;
    };
    let (path, k) = bump(day.path, hit.path, newSession, func(k) = mark("path", k));
    let prev = PureMap.get(s.lastPath, Text.compare, vkey);
    let zeroPage : Types.PageCount = { exits = 0; bounces = 0 };
    func pageAdd(m : PureMap.Map<Text, Types.PageCount>, key : Text, exits : Nat, bounces : Nat) : PureMap.Map<Text, Types.PageCount> {
      let c = switch (PureMap.get(m, Text.compare, key)) { case (?c) c; case null zeroPage };
      PureMap.add(m, Text.compare, key, { exits = c.exits + exits; bounces = c.bounces + bounces });
    };
    func pageSub(m : PureMap.Map<Text, Types.PageCount>, key : Text, exits : Nat, bounces : Nat) : PureMap.Map<Text, Types.PageCount> {
      let c = switch (PureMap.get(m, Text.compare, key)) { case (?c) c; case null zeroPage };
      PureMap.add(m, Text.compare, key, { exits = if (c.exits >= exits) Nat.sub(c.exits, exits) else 0; bounces = if (c.bounces >= bounces) Nat.sub(c.bounces, bounces) else 0 });
    };
    var pages = day.pages;
    if newSession {
      pages := pageAdd(pages, k, 1, 1);
    } else {
      switch prev {
        case (?p) pages := pageSub(pages, p, 1, if (bounceRemovedFrom == null) 0 else 1);
        case null {};
      };
      pages := pageAdd(pages, k, 1, 0);
    };
    let nd : Types.Day = {
      day with
      total;
      path;
      pages;
      referrer = dim("referrer", day.referrer, hit.referrer);
      utmSource = dim("utmSource", day.utmSource, hit.utmSource);
      utmMedium = dim("utmMedium", day.utmMedium, hit.utmMedium);
      utmCampaign = dim("utmCampaign", day.utmCampaign, hit.utmCampaign);
      ref = dim("ref", day.ref, hit.ref);
      device = dim("device", day.device, hit.device);
      browser = dim("browser", day.browser, hit.browser);
      os = dim("os", day.os, hit.os);
      language = dim("language", day.language, hit.language);
      timeZone = dim("timeZone", day.timeZone, hit.timeZone);
    };
    let last = PureMap.add(s.last, Text.compare, vkey, nowNs);
    let lastPath = PureMap.add(s.lastPath, Text.compare, vkey, k);
    (
      put({ s with last; lastPath; seen; bouncing }, site, ds, today, nd),
      {
        views = 1;
        sessions = if newSession 1 else 0;
        visitors = if totalSeen 0 else 1;
        bounceAdded;
        bounceRemovedFrom;
        seconds = switch (PureMap.get(s.last, Text.compare, vkey)) {
          case (?t) { if newSession 0 else Int.abs(nowNs / 1_000_000_000 - t / 1_000_000_000) };
          case null 0;
        };
      },
    );
  };

  func put(s : State, site : Text, ds : Days, today : Nat, d : Types.Day) : State {
    { s with sites = PureMap.add(s.sites, Text.compare, site, PureMap.add(ds, Nat.compare, today, d)) };
  };
}
