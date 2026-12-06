import Array "mo:core/Array";
import Cycles "mo:core/Cycles";
import Prim "mo:⛔";
import Beacon "Beacon";
import DailyReset "DailyReset";
import Errors "Errors";
import Event "Event";
import Health "Health";
import Hourly "Hourly";
import Http "Http";
import Live "Live";
import Migration "Migration";
import Minutes "Minutes";
import Owners "Owners";
import PathPatterns "PathPatterns";
import Nat "mo:core/Nat";
import Option "mo:core/Option";
import Principal "mo:core/Principal";
import PureMap "mo:core/pure/Map";
import Random "mo:core/Random";
import Result "mo:core/Result";
import RateLimit "RateLimit";
import Rejects "Rejects";
import Rollup "Rollup";
import Runtime "mo:core/Runtime";
import Sites "Sites";
import Stats "Stats";
import Store "Store";
import Text "mo:core/Text";
import Time "mo:core/Time";
import Timer "mo:core/Timer";
import Types "Types";
import UserAgent "UserAgent";
import Viewers "Viewers";
import Visitor "Visitor";

persistent actor Analytics {
  var publicSites : [Text] = [];
  var owners : [Principal] = [];
  var sites : [Sites.Site] = [];
  // Only the current day's salt is kept; replacing it discards the old one.
  var salt : ?Visitor.Salt = null;
  var visitorWindow : RateLimit.Window = RateLimit.empty();
  var siteWindow : RateLimit.Window = RateLimit.empty();
  // Stable migration chain:
  // - `store`/`rollups` (V1, before `bounces`) upgrade to `days`/`months` (V2, with `bounces`).
  // - `days`/`months` (V2, events as Nat) upgrade to `dayState`/`monthState` (V3, events as KeyCount).
  // - `dayState`/`monthState` (V3, without `pages` and `lastPath`) upgrade to `dayStateV4`/`monthStateV4` (V4, with per-page counts).
  // - `dayStateV4`/`monthStateV4` upgrade to `dayStateV5`/`monthStateV5` (V5, with campaign and ref maps).
  // Old vars keep their stored types; their initializers run once on upgrade and `postupgrade` empties them.
  var store : Migration.StoreV1 = Migration.emptyStore();
  var rollups : Migration.RollupV1 = Migration.emptyRollups();
  var days : Migration.StoreV2 = Migration.storeV2(store);
  var months : Migration.RollupV2 = Migration.rollupsV2(rollups);
  var dayState : Migration.StoreV3 = Migration.storeV3(days);
  var monthState : Migration.RollupV3 = Migration.rollupsV3(months);
  var dayStateV4 : Migration.StoreV4 = Migration.storeV4(dayState);
  var monthStateV4 : Migration.RollupV4 = Migration.rollupsV4(monthState);
  var dayStateV5 : Store.State = Migration.storeV5(dayStateV4);
  var monthStateV5 : Rollup.State = Migration.rollupsV5(monthStateV4);

  // Visitors of the last 5 minutes, for `live`. Added after the first deploy; `store` is unchanged.
  var liveState : Live.State = Live.empty();

  // Totals per UTC hour of the last 192 hours, for `hourly`. Added after the first deploy: it
  // starts empty on the upgrade that adds it; the other vars are unchanged.
  var hourlyState : Hourly.State = Hourly.empty();

  // Page views and visitors per minute of the last 30 minutes, for `realtime`. Added after the
  // first deploy: it starts empty on the upgrade that adds it; the other vars are unchanged.
  var minutes : Minutes.State = Minutes.empty();

  // HTTP 429 counts per site and UTC day. Added after the first deploy, this starts empty on
  // the upgrade that adds it.
  var rejects : Rejects.State = Rejects.empty();

  // Viewers per site, for the read-only viewer role. Added after the first deploy: it starts
  // empty on the upgrade that adds it; the other vars are unchanged.
  var siteViewers : Viewers.State = Viewers.empty();

  // Path patterns per site ID. Added after the first deploy: it starts empty on the upgrade that
  // adds it; the other vars are unchanged. A site without patterns has no entry.
  var pathPatterns : PureMap.Map<Text, [Text]> = PureMap.empty();

  func patternsOf(site : Text) : [Text] {
    Option.get(PureMap.get(pathPatterns, Text.compare, site), []);
  };

  // Timers do not survive an upgrade, so this is transient and `postupgrade` arms it again.
  transient var midnightTimer : ?Timer.TimerId = null;

  func resetNow() {
    let s = DailyReset.run({ days = dayStateV5; live = liveState; salt; visitorWindow; siteWindow }, Time.now());
    dayStateV5 := s.days;
    liveState := s.live;
    salt := s.salt;
    visitorWindow := s.visitorWindow;
    siteWindow := s.siteWindow;
  };

  // A one-shot timer for the next 00:00 UTC, re-armed by `onMidnight`.
  func armMidnight<system>() {
    switch (midnightTimer) {
      case (?id) Timer.cancelTimer(id);
      case null {};
    };
    midnightTimer := ?Timer.setTimer<system>(#nanoseconds(DailyReset.nsUntilNextDay(Time.now())), onMidnight);
  };

  func onMidnight() : async () {
    resetNow();
    armMidnight<system>();
  };

  armMidnight<system>();

  system func postupgrade() {
    store := Migration.emptyStore();
    rollups := Migration.emptyRollups();
    days := Migration.emptyStoreV2();
    months := Migration.emptyRollupsV2();
    dayState := Migration.emptyStoreV3();
    monthState := Migration.emptyRollupsV3();
    dayStateV4 := Migration.emptyStoreV4();
    monthStateV4 := Migration.emptyRollupsV4();
    resetNow();
    armMidnight<system>();
  };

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

  // Refuses abusive direct ingress calls before they are executed (and paid for). It does not
  // run for calls from other canisters, so `http_request_update` keeps every check.
  system func inspect({
    arg = _ : Blob;
    caller = _ : Principal;
    msg : {
      #add_owner : () -> (p : Principal);
      #add_site : () -> (id : Text, origins : [Text]);
      #add_viewer : () -> (site : Text, p : Principal);
      #delete_site_data : () -> (site : Text);
      #get_owners : () -> ();
      #health : () -> ();
      #hourly : () -> (site : Text, fromHour : Nat, toHour : Nat);
      #http_request : () -> (req : Http.HttpRequest);
      #http_request_update : () -> (req : Http.HttpUpdateRequest);
      #list_public_sites : () -> ();
      #list_sites : () -> ();
      #list_viewers : () -> (site : Text);
      #live : () -> (site : Text);
      #overview : () -> (fromHour : Nat, toHour : Nat);
      #realtime : () -> (site : Text);
      #remove_owner : () -> (p : Principal);
      #remove_site : () -> (id : Text);
      #remove_viewer : () -> (site : Text, p : Principal);
      #resources : () -> ();
      #set_owners : () -> (list : [Principal]);
      #set_path_patterns : () -> (site : Text, patterns : [Text]);
      #set_site_public : () -> (id : Text, isPublic : Bool);
      #stats : () -> (site : Text, from : Nat, to : Nat);
    };
  }) : Bool {
    switch (msg) {
      case (#http_request_update f) Beacon.admits(sites, siteWindow, RateLimit.minuteOf(Time.now()), siteLimitPerMinute, f());
      case _ true;
    };
  };

  public query func health() : async Text {
    Health.status();
  };

  public shared query ({ caller }) func resources() : async Types.Resources {
    // Prim.rts_stable_memory_size() is the IC stable memory size in 64 KiB pages (Nat),
    // Prim.rts_memory_size() the Wasm main memory size in bytes (Nat).
    switch (Health.resources(Owners.isOwner(owners, caller), Cycles.balance(), Prim.rts_stable_memory_size(), Prim.rts_memory_size())) {
      case (?r) r;
      case null Runtime.trap(Errors.notAnOwner);
    };
  };

  public query func http_request(req : Http.HttpRequest) : async Http.HttpResponse {
    Beacon.queryResponse(sites, req.method, req.url, req.headers);
  };

  public func http_request_update(req : Http.HttpUpdateRequest) : async Http.HttpResponse {
    if (Http.isEventPost(req.method, req.url)) {
      let ?site = Beacon.siteFor(sites, req.url, req.headers) else return Http.forbidden();
      switch (Http.header(req.headers, "x-real-ip")) {
        case (null or ?"") return Http.badRequest();
        case (?_) {};
      };
      let ua = Option.get(Http.header(req.headers, "user-agent"), "");
      if (UserAgent.isBot(ua)) return Http.noContent();
      let today = Visitor.dayOf(Time.now());
      let saltBytes = switch (salt) {
        case (?s) if (s.day == today) { s.bytes } else { await* freshSalt(today) };
        case null { await* freshSalt(today) };
      };
      let ?keys = Beacon.keys(saltBytes, req.headers, site.id) else return Http.badRequest();
      let d = Beacon.limit(visitorWindow, siteWindow, RateLimit.minuteOf(Time.now()), keys.limitKey, site.id, visitorLimitPerMinute, siteLimitPerMinute);
      if (d.response.status_code == 429) {
        rejects := Rejects.record(rejects, site.id, Visitor.dayOf(Time.now()));
      };
      visitorWindow := d.visitorWindow;
      siteWindow := d.siteWindow;
      if (d.response.status_code != 204) return d.response;
      let ?parsed = Event.parse(req.body, site) else return Http.badRequest();
      let payload = { parsed with path = PathPatterns.apply(patternsOf(site.id), parsed.path) };
      let c = UserAgent.classify(ua);
      let hit : Types.Hit = { payload with device = c.device; browser = c.browser; os = c.os };
      monthStateV5 := Rollup.close(monthStateV5, dayStateV5, today);
      let now = Time.now();
      let (nextDays, counted) = Store.recordCounted(dayStateV5, site.id, keys.visitorKey, now, hit, Store.maxVisitorsPerDay);
      dayStateV5 := nextDays;
      if (hit.name == Types.pageview) {
        hourlyState := Hourly.record(hourlyState, site.id, now, counted);
        // Read the visitor's last page view before `Live.record` updates it.
        let newInMinute = switch (Live.lastSeen(liveState, site.id, keys.visitorKey)) {
          case (?t) Minutes.minuteOf(t) < Minutes.minuteOf(now);
          case null true;
        };
        minutes := Minutes.record(minutes, site.id, newInMinute, now);
        liveState := Live.record(liveState, site.id, keys.visitorKey, now);
      };
      d.response;
    } else {
      Http.notFound();
    };
  };

  func requireOwner(caller : Principal) {
    if (not Owners.isOwner(owners, caller)) Runtime.trap(Errors.notAnOwner);
  };

  func deleteData(site : Text) {
    dayStateV5 := Store.deleteSite(dayStateV5, site);
    monthStateV5 := Rollup.deleteSite(monthStateV5, site);
    liveState := Live.deleteSite(liveState, site);
    minutes := Minutes.deleteSite(minutes, site);
    hourlyState := Hourly.deleteSite(hourlyState, site);
    rejects := Rejects.deleteSite(rejects, site);
  };

  public shared query ({ caller }) func get_owners() : async Result.Result<[Principal], Text> {
    if (not (Principal.isController(caller) or Owners.isOwner(owners, caller))) return #err(Errors.notAuthorized);
    #ok owners;
  };

  public shared ({ caller }) func set_owners(list : [Principal]) : async Result.Result<(), Text> {
    if (not Principal.isController(caller)) return #err(Errors.onlyController);
    owners := Owners.normalize(list);
    #ok;
  };

  public shared ({ caller }) func add_owner(p : Principal) : async Result.Result<(), Text> {
    if (not (Principal.isController(caller) or Owners.isOwner(owners, caller))) return #err(Errors.notAnOwner);
    switch (Owners.add(owners, p)) {
      case (#err msg) #err msg;
      case (#ok list) { owners := list; #ok };
    };
  };

  public shared ({ caller }) func remove_owner(p : Principal) : async Result.Result<(), Text> {
    if (not (Principal.isController(caller) or Owners.isOwner(owners, caller))) return #err(Errors.notAnOwner);
    switch (Owners.remove(owners, p)) {
      case (#err msg) #err msg;
      case (#ok list) { owners := list; #ok };
    };
  };

  public shared ({ caller }) func add_viewer(site : Text, p : Principal) : async () {
    requireOwner(caller);
    if (Sites.find(sites, site) == null) Runtime.trap(Errors.unknownSite);
    switch (Viewers.add(siteViewers, site, p)) {
      case (#err msg) Runtime.trap(msg);
      case (#ok s) { siteViewers := s };
    };
  };

  public shared ({ caller }) func remove_viewer(site : Text, p : Principal) : async () {
    requireOwner(caller);
    siteViewers := Viewers.remove(siteViewers, site, p);
  };

  public shared query ({ caller }) func list_viewers(site : Text) : async [Principal] {
    requireOwner(caller);
    Viewers.list(siteViewers, site);
  };

  public shared ({ caller }) func add_site(id : Text, origins : [Text]) : async Result.Result<(), Text> {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    switch (Sites.make(id, origins)) {
      case (#err msg) #err msg;
      case (#ok site) { sites := Sites.put(sites, site); #ok };
    };
  };

  public shared query ({ caller }) func list_sites() : async Result.Result<[Types.SiteInfo], Text> {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    #ok(Array.map<Sites.Site, Types.SiteInfo>(
      sites,
      func(s) { { id = s.id; origins = s.origins; isPublic = Sites.isPublic(publicSites, s.id); pathPatterns = patternsOf(s.id) } },
    ));
  };

  public query func list_public_sites() : async [Text] {
    Sites.publicIds(sites, publicSites);
  };

  public shared ({ caller }) func set_path_patterns(site : Text, patterns : [Text]) : async () {
    requireOwner(caller);
    if (Sites.find(sites, site) == null) Runtime.trap(Errors.unknownSite);
    switch (PathPatterns.normalize(patterns)) {
      case (#err msg) Runtime.trap(msg);
      case (#ok list) {
        pathPatterns := if (list.size() == 0) PureMap.remove(pathPatterns, Text.compare, site) else PureMap.add(pathPatterns, Text.compare, site, list);
      };
    };
  };

  public shared ({ caller }) func remove_site(id : Text) : async Result.Result<(), Text> {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    sites := Sites.remove(sites, id);
    publicSites := Sites.setPublic(publicSites, id, false);
    deleteData(id);
    siteViewers := Viewers.deleteSite(siteViewers, id);
    pathPatterns := PureMap.remove(pathPatterns, Text.compare, id);
    #ok;
  };

  public shared ({ caller }) func set_site_public(id : Text, isPublic : Bool) : async Result.Result<(), Text> {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    if (Sites.find(sites, id) == null) return #err(Errors.unknownSite);
    publicSites := Sites.setPublic(publicSites, id, isPublic);
    #ok;
  };

  public shared query ({ caller }) func stats(site : Text, from : Nat, to : Nat) : async Result.Result<Types.Stats, Text> {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    let (f, t) = Stats.clampRange(from, to, Visitor.dayOf(Time.now()));
    let ds = Store.days(dayStateV5, site, f, t);
    #ok { Stats.computeParts(site, from, to, ds, Rollup.parts(monthStateV5, site, f, t, ds)) with
      rejected = Rejects.total(rejects, site, f, t)
    };
  };

  public shared query ({ caller }) func hourly(site : Text, fromHour : Nat, toHour : Nat) : async Result.Result<[Types.HourRow], Text> {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (fromHour > toHour) return #err(Errors.invalidRange);
    let nowHour = Hourly.hourOf(Time.now());
    #ok(Hourly.rows(hourlyState, site, fromHour, Nat.min(toHour, nowHour), nowHour));
  };

  public shared query ({ caller }) func overview(fromHour : Nat, toHour : Nat) : async Result.Result<[Types.SiteHours], Text> {
    let all = Array.map<Sites.Site, Text>(sites, func(s) { s.id });
    let ids = Viewers.readableIds(all, Sites.publicIds(sites, publicSites), siteViewers, caller, Owners.isOwner(owners, caller));
    if (fromHour > toHour) return #err(Errors.invalidRange);
    let nowHour = Hourly.hourOf(Time.now());
    #ok(Hourly.overview(hourlyState, ids, fromHour, Nat.min(toHour, nowHour), nowHour));
  };

  public shared query ({ caller }) func realtime(site : Text) : async Result.Result<Types.Realtime, Text> {
    let now = Time.now();
    switch (Live.read(liveState, sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller), now)) {
      case (?n) { #ok { live = n; minutes = Minutes.rows(minutes, site, now) } };
      case null #err(Errors.notAuthorized);
    };
  };

  public shared query ({ caller }) func live(site : Text) : async Result.Result<Nat, Text> {
    switch (Live.read(liveState, sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller), Time.now())) {
      case (?n) #ok n;
      case null #err(Errors.notAuthorized);
    };
  };

  public shared ({ caller }) func delete_site_data(site : Text) : async Result.Result<(), Text> {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    deleteData(site);
    #ok;
  };
};
