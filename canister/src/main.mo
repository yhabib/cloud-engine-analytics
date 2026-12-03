import Array "mo:core/Array";
import Beacon "Beacon";
import Event "Event";
import Health "Health";
import Http "Http";
import Live "Live";
import Owners "Owners";
import Nat "mo:core/Nat";
import Option "mo:core/Option";
import Principal "mo:core/Principal";
import Random "mo:core/Random";
import RateLimit "RateLimit";
import Rollup "Rollup";
import Runtime "mo:core/Runtime";
import Sites "Sites";
import Stats "Stats";
import Store "Store";
import Time "mo:core/Time";
import Types "Types";
import UserAgent "UserAgent";
import Visitor "Visitor";

persistent actor Analytics {
  var publicSites : [Text] = [];
  var owners : [Principal] = [];
  var sites : [Sites.Site] = [];
  // Only the current day's salt is kept; replacing it discards the old one.
  var salt : ?Visitor.Salt = null;
  var visitorWindow : RateLimit.Window = RateLimit.empty();
  var siteWindow : RateLimit.Window = RateLimit.empty();
  var store : Store.State = Store.empty();
  // Month rollups of closed days. Added after the first deploy; `store` is unchanged.
  var rollups : Rollup.State = Rollup.empty();
  // Visitors of the last 5 minutes, for `live`. Added after the first deploy; `store` is unchanged.
  var liveState : Live.State = Live.empty();

  let visitorLimitPerMinute : Nat = Beacon.visitorLimitPerMinute;
  let siteLimitPerMinute : Nat = Beacon.siteLimitPerMinute;

  // Today's salt bytes. After the await, an existing salt for today wins, so
  // all beacons of one day share the same salt.
  func freshSalt(today : Nat) : async* Blob {
    let bytes = await Random.blob();
    switch (salt) {
      case (?s) if (s.day == today) { return s.bytes };
      case _ {};
    };
    salt := ?{ day = today; bytes };
    bytes;
  };

  public query func health() : async Text {
    Health.status();
  };

  public query func http_request(req : Http.HttpRequest) : async Http.HttpResponse {
    if (Http.isEventPost(req.method, req.url)) Http.upgrade() else Http.notFound();
  };

  public func http_request_update(req : Http.HttpUpdateRequest) : async Http.HttpResponse {
    if (Http.isEventPost(req.method, req.url)) {
      let ?site = Beacon.siteFor(sites, req.url, req.headers) else return Http.forbidden();
      switch (Http.header(req.headers, "x-real-ip")) {
        case (?ip) if (ip == "") return Http.badRequest();
        case null return Http.badRequest();
        case _ {};
      };
      let today = Visitor.dayOf(Time.now());
      let saltBytes = switch (salt) {
        case (?s) if (s.day == today) { s.bytes } else { await* freshSalt(today) };
        case null { await* freshSalt(today) };
      };
      let ?keys = Beacon.keys(saltBytes, req.headers, site.id) else return Http.badRequest();
      let ua = Option.get(Http.header(req.headers, "user-agent"), "");
      let d = Beacon.limit(visitorWindow, siteWindow, RateLimit.minuteOf(Time.now()), keys.limitKey, site.id, visitorLimitPerMinute, siteLimitPerMinute);
      visitorWindow := d.visitorWindow;
      siteWindow := d.siteWindow;
      if (d.response.status_code != 204) return d.response;
      let ?payload = Event.parse(req.body, site) else return Http.badRequest();
      let c = UserAgent.classify(ua);
      let hit : Types.Hit = { payload with device = c.device; browser = c.browser; os = c.os };
      rollups := Rollup.close(rollups, store, today);
      let now = Time.now();
      store := Store.record(store, site.id, keys.visitorKey, now, hit);
      if (hit.name == Types.pageview) {
        liveState := Live.record(liveState, site.id, keys.visitorKey, now);
      };
      d.response;
    } else {
      Http.notFound();
    };
  };

  public shared query ({ caller }) func get_owners() : async [Principal] {
    if (not (Principal.isController(caller) or Owners.isOwner(owners, caller))) {
      Runtime.trap("not authorized");
    };
    owners;
  };

  public shared ({ caller }) func set_owners(list : [Principal]) : async () {
    if (not Principal.isController(caller)) Runtime.trap("only a controller can set owners");
    owners := Owners.normalize(list);
  };

  public shared ({ caller }) func add_owner(p : Principal) : async () {
    if (not (Principal.isController(caller) or Owners.isOwner(owners, caller))) Runtime.trap("not an owner");
    switch (Owners.add(owners, p)) {
      case (#err msg) Runtime.trap(msg);
      case (#ok list) { owners := list };
    };
  };

  public shared ({ caller }) func remove_owner(p : Principal) : async () {
    if (not (Principal.isController(caller) or Owners.isOwner(owners, caller))) Runtime.trap("not an owner");
    switch (Owners.remove(owners, p)) {
      case (#err msg) Runtime.trap(msg);
      case (#ok list) { owners := list };
    };
  };

  public shared ({ caller }) func add_site(id : Text, origins : [Text]) : async () {
    if (not Owners.isOwner(owners, caller)) Runtime.trap("not an owner");
    switch (Sites.make(id, origins)) {
      case (#err msg) Runtime.trap(msg);
      case (#ok site) { sites := Sites.put(sites, site) };
    };
  };

  public shared query ({ caller }) func list_sites() : async [Types.SiteInfo] {
    if (not Owners.isOwner(owners, caller)) Runtime.trap("not an owner");
    Array.map<Sites.Site, Types.SiteInfo>(
      sites,
      func(s) { { id = s.id; origins = s.origins; isPublic = Sites.isPublic(publicSites, s.id) } },
    );
  };

  public query func list_public_sites() : async [Text] {
    Sites.publicIds(sites, publicSites);
  };

  public shared ({ caller }) func remove_site(id : Text) : async () {
    if (not Owners.isOwner(owners, caller)) Runtime.trap("not an owner");
    sites := Sites.remove(sites, id);
    publicSites := Sites.setPublic(publicSites, id, false);
    store := Store.deleteSite(store, id);
    rollups := Rollup.deleteSite(rollups, id);
    liveState := Live.deleteSite(liveState, id);
  };

  public shared ({ caller }) func set_site_public(id : Text, isPublic : Bool) : async () {
    if (not Owners.isOwner(owners, caller)) Runtime.trap("not an owner");
    if (Sites.find(sites, id) == null) Runtime.trap("unknown site");
    publicSites := Sites.setPublic(publicSites, id, isPublic);
  };

  public shared query ({ caller }) func stats(_site : Text, _from : Nat, _to : Nat) : async Types.Stats {
    let (site, from, to) = (_site, _from, _to);
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller))) Runtime.trap("not authorized");
    if (from > to) Runtime.trap("invalid range");
    let oldest = Store.oldestDay(Visitor.dayOf(Time.now()));
    let f = Nat.max(from, oldest);
    let ds = Store.days(store, site, f, to);
    Stats.computeParts(site, from, to, ds, Rollup.parts(rollups, site, f, to, ds));
  };

  public shared query ({ caller }) func live(site : Text) : async Nat {
    switch (Live.read(liveState, sites, publicSites, site, Owners.isOwner(owners, caller), Time.now())) {
      case (?n) n;
      case null Runtime.trap("not authorized");
    };
  };

  public shared ({ caller }) func delete_site_data(_site : Text) : async () {
    let site = _site;
    if (not Owners.isOwner(owners, caller)) Runtime.trap("not an owner");
    store := Store.deleteSite(store, site);
    rollups := Rollup.deleteSite(rollups, site);
    liveState := Live.deleteSite(liveState, site);
  };
};
