import Array "mo:core/Array";
import Cycles "mo:core/Cycles";
import Debug "mo:core/Debug";
import Prim "mo:⛔";
import Beacon "Beacon";
import DailyReset "DailyReset";
import Errors "Errors";
import Event "Event";
import FilteredStats "FilteredStats";
import Goals "Goals";
import Health "Health";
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
  // Only the current day's salt is kept; replacing it discards the old one.
  var salt : ?Visitor.Salt = null;
  var visitorWindow : RateLimit.Window = RateLimit.empty();
  var siteWindow : RateLimit.Window = RateLimit.empty();
  var dayStateV5 : Store.State = Store.empty();
  var monthStateV5 : Rollup.State = Rollup.empty();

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

  func patternsOf(site : Text) : [Text] {
    Option.get(PureMap.get(pathPatterns, Text.compare, site), []);
  };

  // Timers do not survive an upgrade, so this is transient and `postupgrade` arms it again.
  transient var midnightTimer : ?Timer.TimerId = null;

  func resetNow() {
    let s = DailyReset.run({ days = dayStateV5; live = liveState; hits; durations; engagement; salt; visitorWindow; siteWindow }, Time.now());
    dayStateV5 := s.days;
    liveState := s.live;
    hits := s.hits;
    durations := s.durations;
    engagement := s.engagement;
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
    resetNow();
    armMidnight<system>();
  };

  transient let visitorLimitPerMinute : Nat = Beacon.visitorLimitPerMinute;
  transient let siteLimitPerMinute : Nat = Beacon.siteLimitPerMinute;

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
    caller : Principal;
    msg : {
      #add_owner : () -> (p : Principal);
      #add_site : () -> (id : Text, origins : [Text]);
      #add_viewer : () -> (site : Text, p : Principal);
      #conversions : () -> (site : Text, from : Nat, to : Nat, filters : [Types.Filter]);
      #delete_site_data : () -> (site : Text);
      #get_owners : () -> ();
      #filtered_stats : () -> (site : Text, from : Nat, to : Nat, filters : [Types.Filter]);
      #health : () -> ();
      #hourly : () -> (site : Text, fromHour : Nat, toHour : Nat);
      #http_request : () -> (req : Http.HttpRequest);
      #http_request_update : () -> (req : Http.HttpUpdateRequest);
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
      case (#add_owner _ or #remove_owner _ or #set_owners _ or #add_site _ or #remove_site _ or #set_site_public _ or #set_path_patterns _ or #set_goals _ or #set_site_time_zone _ or #delete_site_data _ or #add_viewer _ or #remove_viewer _) {
        if (not Owners.isOwner(owners, caller) and not Principal.isController(caller)) Runtime.trap(Errors.notAnOwner);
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
      if (Event.isEngagement(req.body)) {
        // Adds only to a path that already has a page view today; never a new key. It is not a page view or an event.
        let ?e = Event.parseEngagement(req.body, site) else return Http.badRequest();
        let path = PathPatterns.apply(patternsOf(site.id), e.path);
        let day = Visitor.dayOf(Time.now());
        if (Store.hasPath(dayStateV5, site.id, day, path)) {
          engagement := Engagement.add(engagement, site.id, day, path, e.seconds, e.depth, e.first);
        };
        return d.response;
      };
      let ?pv = Event.parseWithValue(req.body, site) else return Http.badRequest();
      let parsed = pv.payload;
      let payload = { parsed with path = PathPatterns.apply(patternsOf(site.id), parsed.path) };
      let c = UserAgent.classify(ua);
      let hit : Types.Hit = { payload with device = c.device; browser = c.browser; os = c.os };
      monthStateV5 := Rollup.close(monthStateV5, dayStateV5, today);
      let now = Time.now();
      let (nextDays, counted) = Store.recordCounted(dayStateV5, site.id, keys.visitorKey, now, hit, Store.maxVisitorsPerDay);
      dayStateV5 := nextDays;
      let stored = Store.storedHit(dayStateV5, site.id, Visitor.dayOf(now), hit);
      let (eventName, eventValue) = if (hit.name == Types.pageview) ("", "") else if (stored.name == "(other)") ("(other)", "") else (pv.eventName, pv.eventValue);
      let input : Hits.Input = {
        path = stored.path; referrer = stored.referrer; utmSource = stored.utmSource; utmMedium = stored.utmMedium;
        utmCampaign = stored.utmCampaign; ref = stored.ref; device = stored.device; browser = stored.browser;
        os = stored.os; language = stored.language; timeZone = stored.timeZone; eventName; eventValue;
      };
      hits := Hits.record(hits, site.id, keys.visitorKey, now, input, counted.sessions == 1 and hit.name == Types.pageview, Hits.maxRowsPerDay);
      if (hit.name == Types.pageview) {
        durations := Durations.add(durations, site.id, Visitor.dayOf(now), counted.seconds);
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

  func deleteData(site : Text) {
    dayStateV5 := Store.deleteSite(dayStateV5, site);
    monthStateV5 := Rollup.deleteSite(monthStateV5, site);
    liveState := Live.deleteSite(liveState, site);
    minutes := Minutes.deleteSite(minutes, site);
    hourlyState := Hourly.deleteSite(hourlyState, site);
    rejects := Rejects.deleteSite(rejects, site);
    hits := Hits.deleteSite(hits, site);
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

  public shared ({ caller }) func add_site(id : Text, origins : [Text]) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    switch (Sites.make(id, origins)) {
      case (#err msg) #err msg;
      case (#ok site) { sites := Sites.put(sites, site); #ok };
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

  public shared ({ caller }) func remove_site(id : Text) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    sites := Sites.remove(sites, id);
    publicSites := Sites.setPublic(publicSites, id, false);
    deleteData(id);
    siteViewers := Viewers.deleteSite(siteViewers, id);
    pathPatterns := PureMap.remove(pathPatterns, Text.compare, id);
    siteTimeZones := PureMap.remove(siteTimeZones, Text.compare, id);
    siteGoals := Goals.deleteSite(siteGoals, id);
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
        siteTimeZones := PureMap.add(siteTimeZones, Text.compare, site, { zone; offsets; setAt = now });
        #ok;
      };
    };
  };

  public shared query ({ caller }) func site_time_zone(site : Text) : async Types.SiteTimeZoneResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    switch (PureMap.get(siteTimeZones, Text.compare, site)) {
      case (?e) #ok({ zone = e.zone; offsets = e.offsets; setAt = ?e.setAt });
      case null #ok({ zone = "UTC"; offsets = [{ from = 0; minutes = 0 }]; setAt = null });
    };
  };

  public shared query ({ caller }) func stats(site : Text, from : Nat, to : Nat) : async Types.StatsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    let (f, t) = Stats.clampRange(from, to, Visitor.dayOf(Time.now()));
    let ds = Store.days(dayStateV5, site, f, t);
    let page = Stats.computeParts(site, from, to, ds, Rollup.parts(monthStateV5, site, f, t, ds));
    #ok { page with
      rejected = Rejects.total(rejects, site, f, t);
      durations = Durations.rows(durations, site, f, t);
      engagement = Engagement.rows(engagement, site, f, t, Array.map<Types.PageRow, Text>(page.pages, func r = r.key));
    };
  };

  // Totals, days and hours of the raw hits that match the filters (the lists come in a later change).
  public shared query ({ caller }) func filtered_stats(site : Text, from : Nat, to : Nat, filters : [Types.Filter]) : async Types.FilteredStatsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    FilteredStats.compute(hits, site, from, to, filters, Goals.get(siteGoals, site), Time.now(), Hits.maxScanRows);
  };

  // Per goal of the site: the rows that match it and their visitors, in the sessions that match the filters.
  public shared query ({ caller }) func conversions(site : Text, from : Nat, to : Nat, filters : [Types.Filter]) : async Types.ConversionsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    FilteredStats.conversions(hits, site, from, to, filters, Goals.get(siteGoals, site), Time.now(), Hits.maxScanRows);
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

  public shared query ({ caller }) func realtime(site : Text) : async Types.RealtimeResult {
    let now = Time.now();
    switch (Live.read(liveState, sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller), now)) {
      case (?n) { #ok { live = n; minutes = Minutes.rows(minutes, site, now) } };
      case null #err(Errors.notAuthorized);
    };
  };

  public shared query ({ caller }) func live(site : Text) : async Types.NatResult {
    switch (Live.read(liveState, sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller), Time.now())) {
      case (?n) #ok n;
      case null #err(Errors.notAuthorized);
    };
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
