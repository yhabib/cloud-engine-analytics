import { suite; test } "mo:test";
import Blob "mo:core/Blob";
import Nat "mo:core/Nat";
import Int "mo:core/Int";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import HitProps "../src/HitProps";
import HitRevenue "../src/HitRevenue";
import Hits "../src/Hits";
import Live "../src/Live";
import SiteDays "../src/SiteDays";
import SiteReset "../src/SiteReset";
import Store "../src/Store";
import Types "../src/Types";
import Visitor "../src/Visitor";
import Zone "../src/Zone";
import Countries "../src/Countries";
import Durations "../src/Durations";

let ns : Int = 1_000_000_000;
let day : Int = 86_400;
let d0 : Nat = 20_000;

let plus13 : [Types.ZoneOffset] = [{ from = 0; minutes = 780 }];
let minus8 : [Types.ZoneOffset] = [{ from = 0; minutes = -480 }];
let utc : [Types.ZoneOffset] = [];

let hit : Types.Hit = {
  name = Types.pageview; path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)";
  ref = "(none)"; device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};
let input : Hits.Input = {
  path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)";
  device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC"; eventName = ""; eventValue = "";
};

// The state of main.mo that the reset and a beacon touch.
var st : SiteReset.State = {
  days = Store.empty();
  countries = Countries.empty();
  live = Live.empty();
  hits = Hits.empty();
  hitProps = HitProps.empty();
  hitRevenue = HitRevenue.empty();
  durations = Durations.empty();
  salts = PureMap.empty();
};
var days : SiteDays.State = SiteDays.empty();

// One page view driven as main.mo does: step, salt, record.
func view(site : Text, offsets : [Types.ZoneOffset], visitor : Text, nowSec : Int) {
  let nowNs = nowSec * ns;
  let (s, d, e) = SiteReset.step(st, days, site, offsets, nowNs, 0);
  st := s;
  days := d;
  switch (PureMap.get(st.salts, Text.compare, site)) {
    case (?x) assert x.day == e.day;
    case null { st := { st with salts = PureMap.add(st.salts, Text.compare, site, { day = e.day; bytes = Blob.fromArray([1]) }) } };
  };
  let (nextDays, counted) = Store.recordCountedOn(st.days, site, visitor, nowNs, e.day, hit, Store.maxVisitorsPerDay);
  st := { st with days = nextDays };
  st := { st with hits = Hits.recordOn(st.hits, site, visitor, nowNs, e.day, Int.abs(e.start), input, counted.sessions == 1, Hits.maxRowsPerDay) };
  st := { st with live = Live.recordOn(st.live, site, visitor, nowNs) };
};

func count(site : Text, d : Nat) : Types.Count {
  let r = Store.days(st.days, site, d, d);
  if (r.size() == 0) return { views = 0; sessions = 0; visitors = 0; bounces = 0 };
  r[0].1.total;
};

func hasPrefix(k : Text) : Bool = Text.startsWith(k, #text "m\n");

// Local midnight (Unix seconds) that begins day `d`.
func mid(offsets : [Types.ZoneOffset], d : Nat) : Int = Zone.startOf(offsets, d);

suite("SiteReset", func() {
  test("page views around each local midnight go to the right day, and the visitor is new", func() {
    // chronological: p midnight, u midnight, m midnight
    let midP = mid(plus13, d0 + 1);
    let midU = mid(utc, d0 + 1);
    let midM = mid(minus8, d0 + 1);
    assert midP < midU and midU < midM;

    view("m", minus8, "v", midP - 120);
    view("p", plus13, "v", midP - 60);
    view("u", utc, "v", midP - 30);
    assert count("p", d0).views == 1;
    assert count("m", d0).views == 1;

    // snapshot of m before p resets
    let saltM = PureMap.get(st.salts, Text.compare, "m");
    let lastM = PureMap.get(Store.session(st.days, "m").last, Text.compare, "m\nv");
    let pathM = PureMap.get(Store.session(st.days, "m").lastPath, Text.compare, "m\nv");
    let seenM = PureSet.size(PureSet.filter<Text>(Store.session(st.days, "m").seen, Text.compare, hasPrefix));
    let bouncingM = PureSet.contains(Store.session(st.days, "m").bouncing, Text.compare, "m\nv");
    let hitNumM = PureMap.get(Hits.numbers(st.hits, "m"), Text.compare, "m\nv");
    assert saltM != null and lastM != null and pathM != null and bouncingM and hitNumM != null and seenM > 0;
    let saltP = PureMap.get(st.salts, Text.compare, "p");

    view("p", plus13, "v", midP + 60);
    assert count("p", d0).views == 1;
    assert count("p", d0 + 1).views == 1;
    // a new visitor after the local midnight of its site, and a new salt (day D + 1)
    assert count("p", d0).visitors == 1;
    assert count("p", d0 + 1).visitors == 1;
    assert count("p", d0 + 1).sessions == 1;
    switch (PureMap.get(st.salts, Text.compare, "p"), saltP) {
      case (?a, ?b) { assert a.day == d0 + 1 and b.day == d0 };
      case _ assert false;
    };
    // the first row of the new block counts its minute from the local midnight
    let rows = Hits.rawRowsOf(st.hits, "p", d0 + 1);
    assert rows.size() == 1 and rows[0].minute == 1 and rows[0].visitor == 1;

    // the reset of p keeps everything of m
    assert PureMap.get(st.salts, Text.compare, "m") == saltM;
    assert PureMap.get(Store.session(st.days, "m").last, Text.compare, "m\nv") == lastM;
    assert PureMap.get(Store.session(st.days, "m").lastPath, Text.compare, "m\nv") == pathM;
    assert PureSet.size(PureSet.filter<Text>(Store.session(st.days, "m").seen, Text.compare, hasPrefix)) == seenM;
    assert PureSet.contains(Store.session(st.days, "m").bouncing, Text.compare, "m\nv") == bouncingM;
    assert PureMap.get(Hits.numbers(st.hits, "m"), Text.compare, "m\nv") == hitNumM;
    assert count("m", d0).views == 1;

    // u (no zone) cuts at 00:00 UTC
    view("u", utc, "v", midU - 1);
    view("u", utc, "v", midU + 1);
    assert count("u", d0).views == 2;
    assert count("u", d0 + 1).views == 1;
    assert count("u", d0 + 1).visitors == 1;
    assert (Hits.rawRowsOf(st.hits, "u", d0 + 1))[0].minute == 0;
    assert Hits.rawRowsOf(st.hits, "u", d0 + 1).size() == 1;

    // m cuts at its own midnight
    view("m", minus8, "v", midM - 60);
    assert count("m", d0).views == 2;
    assert count("m", d0).visitors == 1;
    view("m", minus8, "v", midM + 60);
    assert count("m", d0).views == 2;
    assert count("m", d0 + 1).views == 1;
    assert count("m", d0 + 1).visitors == 1;
    assert PureMap.get(st.salts, Text.compare, "m") != saltM;
    // p kept its new state (m reset did not touch it)
    assert PureMap.get(Store.session(st.days, "p").last, Text.compare, "p\nv") != null;
    assert PureMap.get(Hits.numbers(st.hits, "p"), Text.compare, "p\nv") != null;
  });

  test("run removes the site's session state only", func() {
    let nowNs = (mid(utc, d0 + 5) + 10) * ns;
    var s : SiteReset.State = {
      days = Store.empty(); countries = Countries.empty(); live = Live.empty(); hits = Hits.empty(); hitProps = HitProps.empty(); hitRevenue = HitRevenue.empty(); durations = Durations.empty(); salts = PureMap.empty();
    };
    for (site in ["x", "y"].vals()) {
      let (nd, counted) = Store.recordCountedOn(s.days, site, "v", nowNs, d0 + 5, hit, Store.maxVisitorsPerDay);
      s := {
        days = nd;
        countries = s.countries;
        live = Live.recordOn(s.live, site, "v", nowNs);
        hits = Hits.recordOn(s.hits, site, "v", nowNs, d0 + 5, Int.abs(mid(utc, d0 + 5)), input, counted.sessions == 1, Hits.maxRowsPerDay);
        hitProps = s.hitProps;
        hitRevenue = s.hitRevenue;
        durations = Durations.add(s.durations, site, d0 + 5, 7);
        salts = PureMap.add(s.salts, Text.compare, site, { day = d0 + 5; bytes = Blob.fromArray([2]) });
      };
    };
    let r = SiteReset.run(s, "x", d0 + 6);
    assert PureMap.get(r.salts, Text.compare, "x") == null;
    assert PureMap.get(r.salts, Text.compare, "y") != null;
    assert Live.countSince(r.live, "x", nowNs, 0) == 0;
    assert Live.countSince(r.live, "y", nowNs, 0) == 1;
    assert PureMap.get(Store.session(r.days, "x").last, Text.compare, "x\nv") == null;
    assert PureMap.get(Store.session(r.days, "y").last, Text.compare, "y\nv") != null;
    assert PureMap.get(Hits.numbers(r.hits, "x"), Text.compare, "x\nv") == null;
    assert PureMap.get(Hits.numbers(r.hits, "y"), Text.compare, "y\nv") != null;
    // the day totals stay
    assert Store.days(r.days, "x", d0 + 5, d0 + 5).size() == 1;
    assert Durations.rows(r.durations, "x", d0 + 5, d0 + 5).size() == 1;
  });

  test("run drops the side lists of a pruned block and freezes those of a past day, for its site only", func() {
    let ev : Hits.Input = { input with eventName = "buy" };
    func rec(h : Hits.State, p : HitProps.State, rev : HitRevenue.State, site : Text, d : Nat) : (Hits.State, HitProps.State, HitRevenue.State) =
      Hits.recordWithRevenue(h, p, rev, site, "v", Int.abs(mid(utc, d) * ns), d, Int.abs(mid(utc, d)), ev, false, Hits.maxRowsPerDay, [("plan", "pro")], ?{ amount = 19_990; currency = "USD" });
    var h = Hits.empty();
    var p = HitProps.empty();
    var rev = HitRevenue.empty();
    for (site in ["x", "y"].vals()) {
      for (d in [d0, d0 + 50, d0 + 95].vals()) {
        let (h1, p1, rev1) = rec(h, p, rev, site, d);
        h := h1;
        p := p1;
        rev := rev1;
      };
    };
    let s : SiteReset.State = {
      days = Store.empty(); countries = Countries.empty(); live = Live.empty(); hits = h; hitProps = p; hitRevenue = rev; durations = Durations.empty(); salts = PureMap.empty();
    };
    // today is d0 + 95: d0 is older than 90 days
    let r = SiteReset.run(s, "x", d0 + 95);
    assert HitProps.size(r.hitProps, "x", d0) == 0;
    assert HitProps.size(r.hitProps, "x", d0 + 50) == 1;
    assert HitProps.size(r.hitProps, "x", d0 + 95) == 1;
    switch (HitProps.get(r.hitProps, "x", d0 + 50)) {
      case (?side) assert side.active.size() == 0 and side.chunks.size() == 1;
      case null assert false;
    };
    switch (HitProps.get(r.hitProps, "x", d0 + 95)) {
      case (?side) assert side.active.size() > 0;
      case null assert false;
    };
    assert HitRevenue.size(r.hitRevenue, "x", d0) == 0;
    assert HitRevenue.size(r.hitRevenue, "x", d0 + 50) == 1;
    assert HitRevenue.size(r.hitRevenue, "x", d0 + 95) == 1;
    switch (HitRevenue.get(r.hitRevenue, "x", d0 + 50)) {
      case (?side) assert side.active.size() == 0 and side.chunks.size() == 1;
      case null assert false;
    };
    switch (HitRevenue.get(r.hitRevenue, "x", d0 + 95)) {
      case (?side) assert side.active.size() > 0;
      case null assert false;
    };
    // the other site is untouched
    assert HitProps.size(r.hitProps, "y", d0) == 1;
    assert HitRevenue.size(r.hitRevenue, "y", d0) == 1;
  });
  test("start leaves the old days, and tidy drops them without the session state of today", func() {
    let today = d0 + Store.retentionDays;
    var s : SiteReset.State = {
      days = Store.empty(); countries = Countries.empty(); live = Live.empty(); hits = Hits.empty(); hitProps = HitProps.empty(); hitRevenue = HitRevenue.empty(); durations = Durations.empty(); salts = PureMap.empty();
    };
    func add(d : Nat) {
      let nowNs = (mid(utc, d) + 10) * ns;
      let (days, counted) = Store.recordCountedOn(s.days, "x", "v", nowNs, d, hit, Store.maxVisitorsPerDay);
      s := { s with days; hits = Hits.recordOn(s.hits, "x", "v", nowNs, d, Int.abs(mid(utc, d)), input, counted.sessions == 1, Hits.maxRowsPerDay) };
    };
    add(d0);
    s := SiteReset.start(s, "x");
    assert Store.days(s.days, "x", d0, d0).size() == 1 and Hits.hasBlock(s.hits, "x", d0);
    // A page view of the new day comes before `tidy`.
    add(today);
    assert Store.days(s.days, "x", today, today)[0].1.total.visitors == 1;
    let t = SiteReset.tidy(s, "x", today);
    assert Store.days(t.days, "x", d0, d0).size() == 0 and not Hits.hasBlock(t.hits, "x", d0);
    assert Store.days(t.days, "x", today, today).size() == 1 and Hits.hasBlock(t.hits, "x", today);
    assert PureMap.size(Store.session(t.days, "x").last) == 1 and PureMap.size(Hits.numbers(t.hits, "x")) == 1;
  });

  test("dropOrphans drops the salt and the session state of a site that is gone, and nothing else", func() {
    var s : SiteReset.State = {
      days = Store.empty(); countries = Countries.empty(); live = Live.empty(); hits = Hits.empty(); hitProps = HitProps.empty(); hitRevenue = HitRevenue.empty(); durations = Durations.empty(); salts = PureMap.empty();
    };
    let nowNs = (mid(utc, d0) + 10) * ns;
    for (site in ["shop", "shop2"].vals()) {
      let (days, counted) = Store.recordCountedOn(s.days, site, "v", nowNs, d0, hit, Store.maxVisitorsPerDay);
      s := {
        s with days;
        hits = Hits.recordOn(s.hits, site, "v", nowNs, d0, Int.abs(mid(utc, d0)), input, counted.sessions == 1, Hits.maxRowsPerDay);
        salts = PureMap.add(s.salts, Text.compare, site, { day = d0; bytes = Blob.fromArray([1]) });
      };
    };
    let t = SiteReset.dropOrphans(s, func(site) = site == "shop2" or site == "new");
    assert PureMap.size(t.days.sessions) == 1 and PureMap.size(t.hits.visitors) == 1 and PureMap.size(t.salts) == 1;
    assert PureMap.size(Store.session(t.days, "shop2").last) == 1 and PureMap.size(Hits.numbers(t.hits, "shop2")) == 1;
    assert PureMap.containsKey(t.salts, Text.compare, "shop2");
    assert Store.days(t.days, "shop2", d0, d0).size() == 1 and Hits.hasBlock(t.hits, "shop2", d0);
  });

  test("run drops country days older than the oldest kept day", func() {
    var cs = Countries.empty();
    var store = Store.empty();
    for (d in [d0, d0 + 50, d0 + 95].vals()) {
      let (ns1, counted) = Store.recordCountedOn(store, "x", "v" # Nat.toText(d), 1, d, hit, Store.maxVisitorsPerDay);
      let (c2, ns2) = Countries.record(cs, ns1, "x", "v" # Nat.toText(d), d, "FR", counted);
      cs := c2;
      store := ns2;
    };
    let s : SiteReset.State = {
      days = Store.empty(); countries = cs; live = Live.empty(); hits = Hits.empty(); hitProps = HitProps.empty(); hitRevenue = HitRevenue.empty(); durations = Durations.empty(); salts = PureMap.empty();
    };
    // retention is 396 days here: use a today where d0 is too old
    let today = d0 + Store.retentionDays;
    let r = SiteReset.run(s, "x", today);
    assert Countries.maps(r.countries, "x", 0, today).size() == 2;
    assert Countries.maps(r.countries, "x", d0, d0).size() == 0;
    assert Countries.maps(r.countries, "x", d0 + 50, d0 + 50).size() == 1;
  });
});
