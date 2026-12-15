import Array "mo:core/Array";
import Cycles "mo:core/Cycles";
import Debug "mo:core/Debug";
import Int "mo:core/Int";
import Prim "mo:⛔";
import Beacon "Beacon";
import Countries "Countries";
import Errors "Errors";
import Event "Event";
import FilteredStats "FilteredStats";
import Geo "Geo";
import Funnels "Funnels";
import Goals "Goals";
import Health "Health";
import HitProps "HitProps";
import HitRevenue "HitRevenue";
import Hits "Hits";
import Hourly "Hourly";
import Http "Http";
import Live "Live";
import Minutes "Minutes";
import Owners "Owners";
import PathPatterns "PathPatterns";
import Nat "mo:core/Nat";
import Option "mo:core/Option";
import Principal "mo:core/Principal";
import PureMap "mo:core/pure/Map";
import Random "mo:core/Random";
import RateLimit "RateLimit";
import Durations "Durations";
import Engagement "Engagement";
import Rejects "Rejects";
import Rollup "Rollup";
import Runtime "mo:core/Runtime";
import SiteDays "SiteDays";
import SiteReset "SiteReset";
import Sites "Sites";
import Stats "Stats";
import Store "Store";
import Text "mo:core/Text";
import Time "mo:core/Time";
import Timer "mo:core/Timer";
import Types "Types";
import UserAgent "UserAgent";
import Viewers "Viewers";
import Zone "Zone";
import Visitor "Visitor";

persistent actor Analytics {
  var publicSites : [Text] = [];
  var owners : [Principal] = [];
  var sites : [Sites.Site] = [];
  // No longer used: the salts are in `siteSalts`. It stays for the stable signature and is null after the upgrade.
  var salt : ?Visitor.Salt = null;
  var visitorWindow : RateLimit.Window = RateLimit.empty();
  var siteWindow : RateLimit.Window = RateLimit.empty();
  var dayStateV5 : Store.State = Store.empty();
  var monthStateV5 : Rollup.State = Rollup.empty();

  // Daily page views, sessions and visitors by country. Added after the first deploy: it starts empty on the upgrade that adds it; the other vars are unchanged.
  var siteCountries : Countries.State = Countries.empty();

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

  // Raw hit rows of the last 90 days, one block for each site and day. Added after the first
  // deploy: it starts empty on the upgrade that adds it; the other vars are unchanged.
  var hits : Hits.State = Hits.empty();

  // Custom properties of the event rows of `hits`, one side list for each site and day (a side list
  // goes with its block). Added after the first deploy: it starts empty on the upgrade that adds
  // it; the other vars are unchanged.
  var hitProps : HitProps.State = HitProps.empty();

  // Revenue of the event rows of `hits`, one side list for each site and day (a side list goes
  // with its block). Added after the first deploy: it starts empty on the upgrade that adds it;
  // the other vars are unchanged.
  var hitRevenue : HitRevenue.State = HitRevenue.empty();

  // Sum of the session durations in seconds per site and UTC day. Added after the first deploy:
  // it starts empty on the upgrade that adds it; the other vars are unchanged.
  var durations : Durations.State = Durations.empty();

  // Engaged seconds, scroll depth and first-beacon count per site, UTC day and path. Added after
  // the first deploy: it starts empty on the upgrade that adds it; the other vars are unchanged.
  var engagement : Engagement.State = Engagement.empty();

  // Time zone of a site, by site ID. Added after the first deploy: it starts empty on the upgrade
  // that adds it; the other vars are unchanged. A site without an entry is in UTC.
  var siteTimeZones : PureMap.Map<Text, { zone : Text; offsets : [Types.ZoneOffset]; setAt : Int }> = PureMap.empty();

  // Goals per site ID. Added after the first deploy: it starts empty on the upgrade that adds it; the
  // other vars are unchanged. A site without goals has no entry.
  var siteGoals : Goals.State = Goals.empty();

  // Funnels per site ID. Added after the first deploy: it starts empty on the upgrade that adds it; the
  // other vars are unchanged. A site without funnels has no entry.
  var siteFunnels : Funnels.State = Funnels.empty();

  // Current day of each site in its time zone, by site ID. Added after the first deploy: it starts
  // empty on the upgrade that adds it; the other vars are unchanged. `postupgrade` fills it.
  var siteDays : SiteDays.State = SiteDays.empty();

  // Salt of each site for its current day, by site ID (`Salt.day` is the day of the site). Added
  // after the first deploy: it starts empty on the upgrade that adds it; the other vars are
  // unchanged. It replaces `salt`, which stays null.
  var siteSalts : PureMap.Map<Text, Visitor.Salt> = PureMap.empty();

  func patternsOf(site : Text) : [Text] {
    Option.get(PureMap.get(pathPatterns, Text.compare, site), []);
  };

  // The IP-to-country table (see Geo.mo): its version and its IPv4 and IPv6 records. Added after the
  // first deploy: it starts empty on the upgrade that adds it; the other vars are unchanged. The
  // table lives in these Blobs in the heap of the persistent actor.
  var geoVersion : Text = "";
  var geoV4 : Blob = "";
  var geoV6 : Blob = "";

  // The table upload in progress. An upgrade drops an upload that is not complete.
  transient var geoUpload : ?Geo.Upload = null;

  func geoTable() : Geo.Table = { version = geoVersion; v4 = geoV4; v6 = geoV6 };

  // Timers do not survive an upgrade, so this is transient and `postupgrade` arms it again.
  transient var midnightTimer : ?Timer.TimerId = null;

  func offsetsOf(site : Text) : [Types.ZoneOffset] {
    switch (PureMap.get(siteTimeZones, Text.compare, site)) {
      case (?z) z.offsets;
      case null [];
    };
  };

  func siteState() : SiteReset.State {
    { days = dayStateV5; countries = siteCountries; live = liveState; hits; hitProps; hitRevenue; durations; salts = siteSalts };
  };

  func storeSiteState(s : SiteReset.State) {
    dayStateV5 := s.days;
    siteCountries := s.countries;
    liveState := s.live;
    hits := s.hits;
    hitProps := s.hitProps;
    hitRevenue := s.hitRevenue;
    durations := s.durations;
    siteSalts := s.salts;
  };

  // Advances the day of `site` and resets it when its local midnight has passed.
  func stepSite(site : Text, now : Int) : SiteDays.Entry {
    let (s, d, e) = SiteReset.step(siteState(), siteDays, site, offsetsOf(site), now, monthStateV5.upTo);
    storeSiteState(s);
    siteDays := d;
    e;
  };

  // Resets `site` for its stored day (after its zone changed).
  func resetSiteNow(site : Text) {
    let ?e = SiteDays.get(siteDays, site) else return;
    storeSiteState(SiteReset.run(siteState(), site, e.day));
  };

  // The lowest current day of all sites (the UTC day when there is none).
  func lowestDay(now : Int) : Nat {
    var low : ?Nat = null;
    for (site in sites.vals()) {
      let d = SiteDays.current(siteDays, site.id, offsetsOf(site.id), now, monthStateV5.upTo).day;
      switch (low) {
        case (?l) { if (d < l) low := ?d };
        case null { low := ?d };
      };
    };
    switch (low) {
      case (?l) l;
      case null Visitor.dayOf(now);
    };
  };

  func resetNow() {
    let now = Time.now();
    let minute = RateLimit.minuteOf(now);
    visitorWindow := RateLimit.roll(visitorWindow, minute);
    siteWindow := RateLimit.roll(siteWindow, minute);
    for (site in sites.vals()) { ignore stepSite(site.id, now) };
    engagement := Engagement.prune(engagement, lowestDay(now));
  };

  // A one-shot timer for the earliest next local midnight of all sites, re-armed by `onMidnight`.
  func armMidnight<system>() {
    switch (midnightTimer) {
      case (?id) Timer.cancelTimer(id);
      case null {};
    };
    let list = Array.map<Sites.Site, [Types.ZoneOffset]>(sites, func(s) = offsetsOf(s.id));
    midnightTimer := ?Timer.setTimer<system>(#nanoseconds(SiteDays.nextDelay(list, Time.now())), onMidnight);
  };

  func onMidnight() : async () {
    resetNow();
    armMidnight<system>();
  };

  armMidnight<system>();

  system func postupgrade() {
    let now = Time.now();
    let floor = monthStateV5.upTo;
    for (site in sites.vals()) {
      if (SiteDays.get(siteDays, site.id) == null) {
        // Its stored days are UTC days.
        let (d, _) = SiteDays.advance(siteDays, site.id, [], now, floor);
        siteDays := d;
        switch (PureMap.get(siteTimeZones, Text.compare, site.id)) {
          case (?z) {
            let (d2, _) = SiteDays.setZone(siteDays, site.id, [], z.offsets, false, now, floor);
            siteDays := d2;
            resetSiteNow(site.id);
          };
          case null {};
        };
      };
    };
    switch (salt) {
      case (?s) {
        if (s.day == Visitor.dayOf(now)) {
          for (site in sites.vals()) {
            switch (SiteDays.get(siteDays, site.id)) {
              case (?e) {
                if (e.day == s.day and PureMap.get(siteSalts, Text.compare, site.id) == null) {
                  siteSalts := PureMap.add(siteSalts, Text.compare, site.id, s);
                };
              };
              case null {};
            };
          };
        };
      };
      case null {};
    };
    salt := null;
    resetNow();
    armMidnight<system>();
  };

  transient let visitorLimitPerMinute : Nat = Beacon.visitorLimitPerMinute;
  transient let siteLimitPerMinute : Nat = Beacon.siteLimitPerMinute;

  // The salt bytes of `site` for its day `today`. After the await, a salt stored meanwhile for
  // that site and day wins, so all beacons of one site and day share the same salt.
  func freshSalt(site : Text, today : Nat) : async* Blob {
    let bytes = await Random.blob();
    switch (PureMap.get(siteSalts, Text.compare, site)) {
      case (?s) { if (s.day == today) return s.bytes };
      case null {};
    };
    siteSalts := PureMap.add(siteSalts, Text.compare, site, { day = today; bytes });
    bytes;
  };

  // Refuses abusive direct ingress calls before they are executed (and paid for). It does not
  // run for calls from other canisters, so `http_request_update` keeps every check.
  system func inspect({
    arg = _ : Blob;
    caller : Principal;
    msg : {
      #add_owner : () -> (p : Principal);
      #add_site : () -> (id : Text, origins : [Text]);
      #add_viewer : () -> (site : Text, p : Principal);
      #conversions : () -> (site : Text, from : Nat, to : Nat, filters : [Types.Filter]);
      #delete_site_data : () -> (site : Text);
      #event_props : () -> (site : Text, from : Nat, to : Nat, event : Text, filters : [Types.Filter]);
      #geo_begin : () -> (version : Text);
      #geo_chunk : () -> (index : Nat, data : Blob);
      #geo_commit : () -> (sha256 : Blob);
      #geo_info : () -> ();
      #get_owners : () -> ();
      #funnel : () -> (site : Text, name : Text, from : Nat, to : Nat, filters : [Types.Filter]);
      #filtered_stats : () -> (site : Text, from : Nat, to : Nat, filters : [Types.Filter], recut : ?Bool);
      #health : () -> ();
      #hourly : () -> (site : Text, fromHour : Nat, toHour : Nat);
      #http_request : () -> (req : Http.HttpRequest);
      #http_request_update : () -> (req : Http.HttpUpdateRequest);
      #list_funnels : () -> (site : Text);
      #list_goals : () -> (site : Text);
      #list_public_sites : () -> ();
      #list_sites : () -> ();
      #list_viewers : () -> (site : Text);
      #live : () -> (site : Text);
      #overview : () -> (fromHour : Nat, toHour : Nat);
      #raw_hit_days : () -> (site : Text);
      #realtime : () -> (site : Text);
      #remove_owner : () -> (p : Principal);
      #remove_site : () -> (id : Text);
      #remove_viewer : () -> (site : Text, p : Principal);
      #resources : () -> ();
      #set_funnels : () -> (site : Text, funnels : [Types.Funnel]);
      #set_goals : () -> (site : Text, goals : [Types.Goal]);
      #set_owners : () -> (list : [Principal]);
      #set_path_patterns : () -> (site : Text, patterns : [Text]);
      #set_site_public : () -> (id : Text, isPublic : Bool);
      #set_site_time_zone : () -> (site : Text, zone : Text, offsets : [Types.ZoneOffset]);
      #site_time_zone : () -> (site : Text);
      #stats : () -> (site : Text, from : Nat, to : Nat);
      #version : () -> ();
    };
  }) : Bool {
    switch (msg) {
      case (#http_request_update f) Beacon.admits(sites, siteWindow, RateLimit.minuteOf(Time.now()), siteLimitPerMinute, f());
      case (#add_owner _ or #remove_owner _ or #set_owners _ or #add_site _ or #remove_site _ or #set_site_public _ or #set_path_patterns _ or #set_goals _ or #set_funnels _ or #set_site_time_zone _ or #delete_site_data _ or #add_viewer _ or #remove_viewer _) {
        if (not Owners.isOwner(owners, caller) and not Principal.isController(caller)) Runtime.trap(Errors.notAnOwner);
        true;
      };
      case (#geo_begin _ or #geo_chunk _ or #geo_commit _) {
        if (not Owners.isOwner(owners, caller)) Runtime.trap(Errors.notAnOwner);
        true;
      };
      case _ true;
    };
  };

  public query func health() : async Text {
    Health.status();
  };

  // The IC calls this when the Wasm memory is below the wasm_memory_threshold of free room. It writes one
  // log line and changes no state.
  system func lowmemory() : async* () {
    Debug.print("low memory: " # Nat.toText(Prim.rts_memory_size()) # " of " # Nat.toText(Health.memoryLimitBytes) # " bytes used");
  };

  public query func version() : async Text {
    Health.version();
  };

  public shared query ({ caller }) func resources() : async Types.ResourcesResult {
    // Prim.rts_stable_memory_size() is the IC stable memory size in 64 KiB pages (Nat),
    // Prim.rts_memory_size() the Wasm main memory size in bytes (Nat).
    switch (Health.resources(Owners.isOwner(owners, caller), Cycles.balance(), Prim.rts_stable_memory_size(), Prim.rts_memory_size(), Prim.rts_heap_size())) {
      case (?r) #ok r;
      case null #err(Errors.notAnOwner);
    };
  };

  public query func http_request(req : Http.HttpRequest) : async Http.HttpResponse {
    Beacon.queryResponse(sites, req.method, req.url, req.headers);
  };

  public func http_request_update(req : Http.HttpUpdateRequest) : async Http.HttpResponse {
    if (Http.isEventPost(req.method, req.url)) {
      let ?site = Beacon.siteFor(sites, req.url, req.headers) else return Http.forbidden();
      // Out of memory soon: store nothing, so owners can still delete data.
      if (Health.lowMemory(Prim.rts_heap_size(), Health.memoryLimitBytes, Health.memoryReserveBytes)) return Http.serviceUnavailable();
      let ip = switch (Http.header(req.headers, "x-real-ip")) {
        case (null or ?"") return Http.badRequest();
        case (?v) v;
      };
      let ua = Option.get(Http.header(req.headers, "user-agent"), "");
      if (UserAgent.isBot(ua)) return Http.noContent();
      let country = Geo.requestCountryKey(geoTable(), Http.header(req.headers, "x-country-code"), ip);
      let entry = stepSite(site.id, Time.now());
      let today = entry.day;
      let saltBytes = switch (PureMap.get(siteSalts, Text.compare, site.id)) {
        case (?s) { if (s.day == today) { s.bytes } else { await* freshSalt(site.id, today) } };
        case null { await* freshSalt(site.id, today) };
      };
      let ?keys = Beacon.keys(saltBytes, req.headers, site.id) else return Http.badRequest();
      let d = Beacon.limit(visitorWindow, siteWindow, RateLimit.minuteOf(Time.now()), keys.limitKey, site.id, visitorLimitPerMinute, siteLimitPerMinute);
      if (d.response.status_code == 429) {
        rejects := Rejects.record(rejects, site.id, today);
      };
      visitorWindow := d.visitorWindow;
      siteWindow := d.siteWindow;
      if (d.response.status_code != 204) return d.response;
      if (Event.isEngagement(req.body)) {
        // Adds only to a path that already has a page view today; never a new key. It is not a page view or an event.
        let ?e = Event.parseEngagement(req.body, site) else return Http.badRequest();
        let path = PathPatterns.apply(patternsOf(site.id), e.path);
        if (Store.hasPath(dayStateV5, site.id, today, path)) {
          engagement := Engagement.add(engagement, site.id, today, path, e.seconds, e.depth, e.first);
        };
        return d.response;
      };
      let ?pv = Event.parseWithValue(req.body, site) else return Http.badRequest();
      let parsed = pv.payload;
      let payload = { parsed with path = PathPatterns.apply(patternsOf(site.id), parsed.path) };
      let c = UserAgent.classify(ua);
      let hit : Types.Hit = { payload with device = c.device; browser = c.browser; os = c.os };
      let now = Time.now();
      monthStateV5 := Rollup.close(monthStateV5, dayStateV5, lowestDay(now));
      let (nextDays, counted) = Store.recordCountedOn(dayStateV5, site.id, keys.visitorKey, now, today, hit, Store.maxVisitorsPerDay);
      dayStateV5 := nextDays;
      if (hit.name == Types.pageview) {
        let (nextCountries, nextStore) = Countries.record(siteCountries, dayStateV5, site.id, keys.visitorKey, today, country, counted);
        siteCountries := nextCountries;
        dayStateV5 := nextStore;
      };
      let stored = Store.storedHit(dayStateV5, site.id, today, hit);
      let (eventName, eventValue) = if (hit.name == Types.pageview) ("", "") else if (stored.name == "(other)") ("(other)", "") else (pv.eventName, pv.eventValue);
      let input : Hits.Input = {
        path = stored.path; referrer = stored.referrer; utmSource = stored.utmSource; utmMedium = stored.utmMedium;
        utmCampaign = stored.utmCampaign; ref = stored.ref; device = stored.device; browser = stored.browser;
        os = stored.os; language = stored.language; timeZone = stored.timeZone; eventName; eventValue;
      };
      let props = if (hit.name == Types.pageview) [] else pv.props;
      let (nextHits, nextHitProps, nextHitRevenue) = Hits.recordWithRevenue(hits, hitProps, hitRevenue, site.id, keys.visitorKey, now, today, Int.abs(entry.start), input, counted.sessions == 1 and hit.name == Types.pageview, Hits.maxRowsPerDay, props, pv.revenue);
      hits := nextHits;
      hitProps := nextHitProps;
      hitRevenue := nextHitRevenue;
      if (hit.name == Types.pageview) {
        durations := Durations.add(durations, site.id, today, counted.seconds);
        hourlyState := Hourly.record(hourlyState, site.id, now, counted);
        // Read the visitor's last page view before `Live.record` updates it.
        let newInMinute = switch (Live.lastSeen(liveState, site.id, keys.visitorKey)) {
          case (?t) Minutes.minuteOf(t) < Minutes.minuteOf(now);
          case null true;
        };
        minutes := Minutes.record(minutes, site.id, newInMinute, now);
        liveState := Live.recordOn(liveState, site.id, keys.visitorKey, now);
      };
      d.response;
    } else {
      Http.notFound();
    };
  };

  func deleteData(site : Text) {
    dayStateV5 := Store.deleteSite(dayStateV5, site);
    siteCountries := Countries.deleteSite(siteCountries, site);
    monthStateV5 := Rollup.deleteSite(monthStateV5, site);
    liveState := Live.deleteSite(liveState, site);
    minutes := Minutes.deleteSite(minutes, site);
    hourlyState := Hourly.deleteSite(hourlyState, site);
    rejects := Rejects.deleteSite(rejects, site);
    hits := Hits.deleteSite(hits, site);
    hitProps := HitProps.deleteSite(hitProps, site);
    hitRevenue := HitRevenue.deleteSite(hitRevenue, site);
    durations := Durations.deleteSite(durations, site);
    engagement := Engagement.deleteSite(engagement, site);
  };

  public shared query ({ caller }) func get_owners() : async Types.PrincipalsResult {
    if (not (Principal.isController(caller) or Owners.isOwner(owners, caller))) return #err(Errors.notAuthorized);
    #ok owners;
  };

  public shared ({ caller }) func set_owners(list : [Principal]) : async Types.UnitResult {
    if (not Principal.isController(caller)) return #err(Errors.onlyController);
    owners := Owners.normalize(list);
    #ok;
  };

  public shared ({ caller }) func add_owner(p : Principal) : async Types.UnitResult {
    if (not (Principal.isController(caller) or Owners.isOwner(owners, caller))) return #err(Errors.notAnOwner);
    switch (Owners.add(owners, p)) {
      case (#err msg) #err msg;
      case (#ok list) { owners := list; #ok };
    };
  };

  public shared ({ caller }) func remove_owner(p : Principal) : async Types.UnitResult {
    if (not (Principal.isController(caller) or Owners.isOwner(owners, caller))) return #err(Errors.notAnOwner);
    switch (Owners.remove(owners, p)) {
      case (#err msg) #err msg;
      case (#ok list) { owners := list; #ok };
    };
  };

  public shared ({ caller }) func add_viewer(site : Text, p : Principal) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    if (Sites.find(sites, site) == null) return #err(Errors.unknownSite);
    switch (Viewers.add(siteViewers, site, p)) {
      case (#err msg) #err msg;
      case (#ok s) { siteViewers := s; #ok };
    };
  };

  public shared ({ caller }) func remove_viewer(site : Text, p : Principal) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    siteViewers := Viewers.remove(siteViewers, site, p);
    #ok;
  };

  public shared query ({ caller }) func list_viewers(site : Text) : async Types.PrincipalsResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    #ok(Viewers.list(siteViewers, site));
  };

  // Owners upload a new table in chunks: geo_begin, geo_chunk 0, 1, ..., geo_commit. The old table
  // answers until a commit succeeds.
  public shared ({ caller }) func geo_begin(version : Text) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    switch (Geo.begin(version)) {
      case (#err msg) #err msg;
      case (#ok u) { geoUpload := ?u; #ok };
    };
  };

  public shared ({ caller }) func geo_chunk(index : Nat, data : Blob) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    switch (Geo.chunk(geoUpload, index, data)) {
      case (#err msg) #err msg;
      case (#ok u) { geoUpload := ?u; #ok };
    };
  };

  public shared ({ caller }) func geo_commit(sha256 : Blob) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    let pending = geoUpload;
    geoUpload := null;
    switch (Geo.commit(pending, sha256)) {
      case (#err msg) #err msg;
      case (#ok t) {
        geoVersion := t.version;
        geoV4 := t.v4;
        geoV6 := t.v6;
        #ok;
      };
    };
  };

  public query func geo_info() : async Geo.GeoInfo {
    Geo.info(geoTable());
  };

  public shared ({ caller }) func add_site(id : Text, origins : [Text]) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    switch (Sites.make(id, origins)) {
      case (#err msg) #err msg;
      case (#ok site) {
        sites := Sites.put(sites, site);
        armMidnight<system>();
        #ok;
      };
    };
  };

  public shared query ({ caller }) func list_sites() : async Types.SiteInfosResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    #ok(Array.map<Sites.Site, Types.SiteInfo>(
      sites,
      func(s) { { id = s.id; origins = s.origins; isPublic = Sites.isPublic(publicSites, s.id); pathPatterns = patternsOf(s.id) } },
    ));
  };

  public query func list_public_sites() : async [Text] {
    Sites.publicIds(sites, publicSites);
  };

  public shared ({ caller }) func set_path_patterns(site : Text, patterns : [Text]) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    if (Sites.find(sites, site) == null) return #err(Errors.unknownSite);
    switch (PathPatterns.normalize(patterns)) {
      case (#err msg) #err msg;
      case (#ok list) {
        pathPatterns := if (list.size() == 0) PureMap.remove(pathPatterns, Text.compare, site) else PureMap.add(pathPatterns, Text.compare, site, list);
        #ok;
      };
    };
  };

  public shared ({ caller }) func set_goals(site : Text, goals : [Types.Goal]) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    if (Sites.find(sites, site) == null) return #err(Errors.unknownSite);
    switch (Goals.validate(goals)) {
      case (#err msg) #err msg;
      case (#ok) { siteGoals := Goals.set(siteGoals, site, goals); #ok };
    };
  };

  public shared query ({ caller }) func list_goals(site : Text) : async Types.GoalsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    #ok(Goals.get(siteGoals, site));
  };

  public shared ({ caller }) func set_funnels(site : Text, funnels : [Types.Funnel]) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    if (Sites.find(sites, site) == null) return #err(Errors.unknownSite);
    switch (Funnels.validate(funnels)) {
      case (#err msg) #err msg;
      case (#ok) { siteFunnels := Funnels.set(siteFunnels, site, funnels); #ok };
    };
  };

  public shared query ({ caller }) func list_funnels(site : Text) : async Types.FunnelsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    #ok(Funnels.get(siteFunnels, site));
  };

  public shared ({ caller }) func remove_site(id : Text) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    sites := Sites.remove(sites, id);
    publicSites := Sites.setPublic(publicSites, id, false);
    deleteData(id);
    siteViewers := Viewers.deleteSite(siteViewers, id);
    pathPatterns := PureMap.remove(pathPatterns, Text.compare, id);
    siteTimeZones := PureMap.remove(siteTimeZones, Text.compare, id);
    siteDays := SiteDays.remove(siteDays, id);
    siteSalts := PureMap.remove(siteSalts, Text.compare, id);
    siteGoals := Goals.deleteSite(siteGoals, id);
    siteFunnels := Funnels.deleteSite(siteFunnels, id);
    #ok;
  };

  public shared ({ caller }) func set_site_public(id : Text, isPublic : Bool) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    if (Sites.find(sites, id) == null) return #err(Errors.unknownSite);
    publicSites := Sites.setPublic(publicSites, id, isPublic);
    #ok;
  };

  public shared ({ caller }) func set_site_time_zone(site : Text, zone : Text, offsets : [Types.ZoneOffset]) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    if (Sites.find(sites, site) == null) return #err(Errors.unknownSite);
    let now = Time.now();
    switch (Zone.validate(zone, offsets, now / 1_000_000_000)) {
      case (#err msg) #err msg;
      case (#ok) {
        let sameZone = switch (PureMap.get(siteTimeZones, Text.compare, site)) {
          case (?e) e.zone == zone;
          case null false;
        };
        let (days, reset) = SiteDays.setZone(siteDays, site, offsetsOf(site), offsets, sameZone, now, monthStateV5.upTo);
        siteDays := days;
        siteTimeZones := PureMap.add(siteTimeZones, Text.compare, site, { zone; offsets; setAt = now });
        if (reset) resetSiteNow(site);
        armMidnight<system>();
        #ok;
      };
    };
  };

  public shared query ({ caller }) func site_time_zone(site : Text) : async Types.SiteTimeZoneResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    switch (PureMap.get(siteTimeZones, Text.compare, site)) {
      case (?e) #ok({ zone = e.zone; offsets = e.offsets; setAt = ?e.setAt; since = ?SiteDays.current(siteDays, site, e.offsets, Time.now(), monthStateV5.upTo).since });
      case null #ok({ zone = "UTC"; offsets = [{ from = 0; minutes = 0 }]; setAt = null; since = null });
    };
  };

  // The current day of `site`.
  func siteDay(site : Text) : Nat {
    SiteDays.current(siteDays, site, offsetsOf(site), Time.now(), monthStateV5.upTo).day;
  };

  public shared query ({ caller }) func stats(site : Text, from : Nat, to : Nat) : async Types.StatsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    let (f, t) = Stats.clampRange(from, to, siteDay(site));
    let ds = Store.days(dayStateV5, site, f, t);
    let page = Stats.computeParts(site, from, to, ds, Rollup.parts(monthStateV5, site, f, t, ds));
    #ok { page with
      countries = Stats.rows(Countries.maps(siteCountries, site, f, t));
      rejected = Rejects.total(rejects, site, f, t);
      durations = Durations.rows(durations, site, f, t);
      engagement = Engagement.rows(engagement, site, f, t, Array.map<Types.PageRow, Text>(page.pages, func r = r.key));
    };
  };

  // Totals, days and hours of the raw hits that match the filters. `recut` null or ?false groups them by
  // the day of their block, as before; ?true groups them by the day of the current zone of the site.
  public shared query ({ caller }) func filtered_stats(site : Text, from : Nat, to : Nat, filters : [Types.Filter], recut : ?Bool) : async Types.FilteredStatsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    if (recut == ?true) {
      FilteredStats.recutOn(hits, site, from, to, filters, Goals.get(siteGoals, site), offsetsOf(site), siteDay(site), Hits.maxScanRows);
    } else {
      FilteredStats.computeWithProps(hits, hitProps, site, from, to, filters, Goals.get(siteGoals, site), siteDay(site), Hits.maxScanRows);
    };
  };

  // Per step of a stored funnel: the visitors that reach it, in time order inside one day, over the raw hits.
  public shared query ({ caller }) func funnel(site : Text, name : Text, from : Nat, to : Nat, filters : [Types.Filter]) : async Types.FunnelResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    switch (Funnels.find(siteFunnels, site, name)) {
      case null #err(Errors.unknownFunnel);
      case (?f) FilteredStats.funnelOn(hits, hitProps, site, from, to, f.steps, filters, Goals.get(siteGoals, site), siteDay(site), Hits.maxScanRows);
    };
  };

  // Per goal of the site: the rows that match it and their visitors, in the sessions that match the filters.
  public shared query ({ caller }) func conversions(site : Text, from : Nat, to : Nat, filters : [Types.Filter]) : async Types.ConversionsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    FilteredStats.conversionsWithRevenue(hits, hitProps, hitRevenue, site, from, to, filters, Goals.get(siteGoals, site), siteDay(site), Hits.maxScanRows);
  };

  // The property values of the rows of one event in the sessions that match the filters.
  public shared query ({ caller }) func event_props(site : Text, from : Nat, to : Nat, event : Text, filters : [Types.Filter]) : async Types.EventPropsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    FilteredStats.eventPropsOn(hits, hitProps, site, from, to, event, filters, Goals.get(siteGoals, site), siteDay(site), Hits.maxScanRows);
  };

  public shared query ({ caller }) func hourly(site : Text, fromHour : Nat, toHour : Nat) : async Types.HourRowsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (fromHour > toHour) return #err(Errors.invalidRange);
    let nowHour = Hourly.hourOf(Time.now());
    #ok(Hourly.rows(hourlyState, site, fromHour, Nat.min(toHour, nowHour), nowHour));
  };

  public shared query ({ caller }) func overview(fromHour : Nat, toHour : Nat) : async Types.SiteHoursResult {
    let all = Array.map<Sites.Site, Text>(sites, func(s) { s.id });
    let ids = Viewers.readableIds(all, Sites.publicIds(sites, publicSites), siteViewers, caller, Owners.isOwner(owners, caller));
    if (fromHour > toHour) return #err(Errors.invalidRange);
    let nowHour = Hourly.hourOf(Time.now());
    #ok(Hourly.overview(hourlyState, ids, fromHour, Nat.min(toHour, nowHour), nowHour));
  };

  // Visitors of the last 5 minutes who came since the local midnight of the site.
  func liveCount(site : Text, now : Int) : Nat {
    let offsets = offsetsOf(site);
    Live.countSince(liveState, site, now, Zone.startOf(offsets, Zone.dayOf(offsets, now / 1_000_000_000)) * 1_000_000_000);
  };

  public shared query ({ caller }) func realtime(site : Text) : async Types.RealtimeResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    let now = Time.now();
    #ok { live = liveCount(site, now); minutes = Minutes.rows(minutes, site, now) };
  };

  public shared query ({ caller }) func live(site : Text) : async Types.NatResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    #ok(liveCount(site, Time.now()));
  };

  public shared ({ caller }) func delete_site_data(site : Text) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    deleteData(site);
    #ok;
  };

  public shared query ({ caller }) func raw_hit_days(site : Text) : async Types.RawHitDaysResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    #ok(Hits.days(hits, site));
  };
};
