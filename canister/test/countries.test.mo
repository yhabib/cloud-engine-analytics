// @testmode wasi
import { suite; test } "mo:test";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Countries "../src/Countries";
import Country "../src/Country";
import Stats "../src/Stats";
import Store "../src/Store";
import Types "../src/Types";

let ns : Int = 1_000_000_000;
let d0 : Nat = 20_000;

let hit : Types.Hit = {
  name = Types.pageview; path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)";
  ref = "(none)"; device = "desktop"; browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};

var cs = Countries.empty();
var st = Store.empty();

func reset() { cs := Countries.empty(); st := Store.empty() };

func view(site : Text, visitor : Text, sec : Int, country : Text, maxVisitors : Nat) {
  let (s1, counted) = Store.recordCountedOn(st, site, visitor, sec * ns, d0, hit, maxVisitors);
  let (c, s2) = Countries.record(cs, s1, site, visitor, d0, country, counted);
  cs := c;
  st := s2;
};

func get(site : Text, key : Text) : Types.KeyCount {
  let ms = Countries.maps(cs, site, d0, d0);
  if (ms.size() == 0) return { views = 0; sessions = 0; visitors = 0 };
  switch (PureMap.get(ms[0], Text.compare, key)) { case (?c) c; case null ({ views = 0; sessions = 0; visitors = 0 }) };
};

func eq(c : Types.KeyCount, v : Nat, s : Nat, vi : Nat) : Bool = c.views == v and c.sessions == s and c.visitors == vi;

suite("Countries", func() {
  test("two visitors from two countries, and a repeat view", func() {
    reset();
    view("s", "a", 100, "FR", Store.maxVisitorsPerDay);
    view("s", "b", 101, "DE", Store.maxVisitorsPerDay);
    assert eq(get("s", "FR"), 1, 1, 1);
    assert eq(get("s", "DE"), 1, 1, 1);
    view("s", "a", 160, "FR", Store.maxVisitorsPerDay);
    assert eq(get("s", "FR"), 2, 1, 1);
  });

  test("no match counts under (none)", func() {
    reset();
    view("s", "a", 100, Country.none, Store.maxVisitorsPerDay);
    assert eq(get("s", "(none)"), 1, 1, 1);
  });

  test("no header gives (none)", func() {
    reset();
    view("s", "a", 100, Country.fromHeader(null), Store.maxVisitorsPerDay);
    assert eq(get("s", "(none)"), 1, 1, 1);
  });

  test("a new visitor over the cap adds a view only", func() {
    reset();
    view("s", "a", 100, "FR", 1);
    view("s", "b", 101, "FR", 1);
    assert eq(get("s", "FR"), 2, 1, 1);
  });

  test("a full seen set counts the view and the session of a new country, not the visitor", func() {
    reset();
    view("s", "a", 100, "FR", Store.maxVisitorsPerDay);
    let x = Store.session(st, "s");
    st := Store.withSession(st, "s", { x with seen = { x.seen with size = Store.maxSeenPerDay } });
    view("s", "b", 101, "DE", Store.maxVisitorsPerDay);
    assert eq(get("s", "DE"), 1, 1, 0);
    view("s", "a", 102, "FR", Store.maxVisitorsPerDay);
    assert eq(get("s", "FR"), 2, 1, 1);
  });

  test("a custom event does not change the country maps", func() {
    reset();
    view("s", "a", 100, "FR", Store.maxVisitorsPerDay);
    let before = cs;
    let (s1, _) = Store.recordCountedOn(st, "s", "a", 101 * ns, d0, { hit with name = "signup" }, Store.maxVisitorsPerDay);
    st := s1;
    assert cs == before;
  });

  test("a full day map sends new keys to (other)", func() {
    reset();
    for (i in Nat.range(0, Store.maxKeys)) view("s", "v" # Nat.toText(i), 100, "K" # Nat.toText(i), Store.maxVisitorsPerDay);
    view("s", "x", 100, "NEW", Store.maxVisitorsPerDay);
    assert eq(get("s", "NEW"), 0, 0, 0);
    assert eq(get("s", "(other)"), 1, 1, 1);
  });

  test("deleteSite removes only that site", func() {
    reset();
    view("s", "a", 100, "FR", Store.maxVisitorsPerDay);
    view("t", "a", 100, "FR", Store.maxVisitorsPerDay);
    cs := Countries.deleteSite(cs, "s");
    assert Countries.maps(cs, "s", 0, d0 + 1).size() == 0;
    assert Countries.maps(cs, "t", 0, d0 + 1).size() == 1;
  });

  test("rows are sorted by views descending, then key", func() {
    reset();
    view("s", "a", 100, "FR", Store.maxVisitorsPerDay);
    view("s", "b", 100, "DE", Store.maxVisitorsPerDay);
    view("s", "c", 100, "AT", Store.maxVisitorsPerDay);
    view("s", "c", 101, "AT", Store.maxVisitorsPerDay);
    let r = Stats.rows(Countries.maps(cs, "s", d0, d0));
    assert r.size() == 3;
    assert r[0].key == "AT" and r[1].key == "DE" and r[2].key == "FR";
  });
});
