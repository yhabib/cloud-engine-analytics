import { suite; test } "mo:test";
import Hourly "../src/Hourly";
import Sites "../src/Sites";
import Store "../src/Store";
import Types "../src/Types";

let hourNs : Int = 3_600_000_000_000;
let big = Store.maxVisitorsPerDay;

func hit() : Types.Hit = {
  name = Types.pageview; path = "/"; referrer = "(none)"; utmSource = "(none)"; utmMedium = "(none)"; utmCampaign = "(none)"; ref = "(none)"; device = "desktop";
  browser = "firefox"; os = "linux"; language = "en"; timeZone = "UTC";
};

type Both = (Store.State, Hourly.State);
func rec(b : Both, site : Text, v : Text, h : Nat) : Both {
  let ns : Int = h * hourNs + 5;
  let (s, c) = Store.recordCounted(b.0, site, v, ns, hit(), big);
  (s, Hourly.record(b.1, site, ns, c));
};

let sites : [Sites.Site] = [
  { id = "a"; origins = ["https://a.com"] },
  { id = "b"; origins = ["https://b.com"] },
  { id = "c"; origins = ["https://c.com"] },
];
let pub = ["b"];

suite("Hourly.overview", func() {
  var b : Both = (Store.empty(), Hourly.empty());
  b := rec(b, "a", "v1", 1000);
  b := rec(b, "b", "v1", 1000);
  b := rec(b, "b", "v2", 1001);
  b := rec(b, "b", "v3", 1100);

  test("readableIds gives the public sites to a non-owner and all sites to the owner", func() {
    assert Sites.readableIds(sites, pub, false) == ["b"];
    assert Sites.readableIds(sites, pub, true) == ["a", "b", "c"];
    assert Sites.readableIds(sites, [], false) == [];
  });

  test("non-owner: only the public site, same rows as Hourly.rows", func() {
    let ov = Hourly.overview(b.1, Sites.readableIds(sites, pub, false), 900, 1050, 1100);
    assert ov.size() == 1;
    assert ov[0].site == "b";
    assert ov[0].hours == Hourly.rows(b.1, "b", 900, 1050, 1100);
    assert ov[0].hours.size() == 2; // hour 1100 is outside the range
  });

  test("owner: all sites in order; a site without hits has no hours", func() {
    let all = Hourly.overview(b.1, Sites.readableIds(sites, pub, true), 900, 1200, 1100);
    assert all.size() == 3;
    assert all[0].site == "a" and all[0].hours.size() == 1;
    assert all[1].site == "b" and all[1].hours.size() == 3;
    assert all[2].site == "c" and all[2].hours == [];
  });

  test("hours older than the 192 kept hours are left out", func() {
    let old = Hourly.overview(b.1, ["a", "b"], 0, 5000, 1000 + 192);
    assert old[0].hours == [];
    assert old[1].hours.size() == 2;
  });
});
