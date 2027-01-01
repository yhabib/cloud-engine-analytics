import ApiDoc "ApiDoc";
import Array "mo:core/Array";
import CertifiedData "mo:core/CertifiedData";
import Cycles "mo:core/Cycles";
import Debug "mo:core/Debug";
import Int "mo:core/Int";
import Prim "mo:⛔";
import Beacon "Beacon";
import Certification "Certification";
import Countries "Countries";
import Error "mo:core/Error";
import Errors "Errors";
import Event "Event";
import FilteredStats "FilteredStats";
import Country "Country";
import Funnels "Funnels";
import Goals "Goals";
import Health "Health";
import HitProps "HitProps";
import HitRevenue "HitRevenue";
import Hits "Hits";
import Hourly "Hourly";
import Invites "Invites";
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
import SetupCode "SetupCode";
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
  // The days of all sites. Its session state is in `siteSessions`; the old fields for it stay for the
  // stable signature and are empty after the upgrade.
  var dayStateV5 : Store.StateV5 = Store.emptyV5();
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
  // deploy: it starts empty on the upgrade that adds it; the other vars are unchanged. Its visitor
  // numbers are in `siteVisitors`; the old field for them stays for the stable signature and is empty
  // after the upgrade.
  var hits : Hits.StateV1 = Hits.emptyV1();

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

  // Session state of the current day of each site, by site ID. Added after v0.2.2: `postupgrade` moves
  // the session state of `dayStateV5` here.
  var siteSessions : Store.Sessions = Store.emptySessions();

  // Visitor numbers of the raw hits of the current day of each site, by site ID. Added after v0.2.2:
  // `postupgrade` moves the numbers of `hits` here.
  var siteVisitors : Hits.Visitors = PureMap.empty();

  // The code that makes the first owner. It exists only while `owners` is empty: `ownersChanged`
  // clears it. Added after the first deploy: it starts null on the upgrade that adds it; the other
  // vars are unchanged.
  var setupCode : ?Text = null;

  // The open invite links. Added after the first deploy: it starts empty on the upgrade that adds
  // it; the other vars are unchanged.
  var invites : Invites.State = Invites.empty();

  func patternsOf(site : Text) : [Text] {
    Option.get(PureMap.get(pathPatterns, Text.compare, site), []);
  };

  // Unused: the IP-to-country table that the canister had before the gateway sent
  // `X-Country-Code`. They stay so that an upgrade from a build with the table keeps its stable
  // signature, and `postupgrade` empties them to free the memory of an old table.
  var geoVersion : Text = "";
  var geoV4 : Blob = "";
  var geoV6 : Blob = "";

  // Timers do not survive an upgrade, so this is transient and `postupgrade` arms it again.
  transient var midnightTimer : ?Timer.TimerId = null;

  func offsetsOf(site : Text) : [Types.ZoneOffset] {
    switch (PureMap.get(siteTimeZones, Text.compare, site)) {
      case (?z) z.offsets;
      case null [];
    };
  };

  func dayState() : Store.State = { sites = dayStateV5.sites; day = dayStateV5.day; sessions = siteSessions };

  func storeDayState(s : Store.State) {
    dayStateV5 := { dayStateV5 with sites = s.sites; day = s.day };
    siteSessions := s.sessions;
  };

  func hitState() : Hits.State = { sites = hits.sites; day = hits.day; visitors = siteVisitors };

  func storeHitState(s : Hits.State) {
    hits := { hits with sites = s.sites; day = s.day };
    siteVisitors := s.visitors;
  };

  // Moves the session state out of the shared maps of v0.2.2 and older.
  func splitSessions() {
    let (days, sessions) = Store.splitV5(dayStateV5, siteSessions);
    dayStateV5 := days;
    siteSessions := sessions;
    let (rows, visitors) = Hits.splitV1(hits, siteVisitors);
    hits := rows;
    siteVisitors := visitors;
  };

  func siteState() : SiteReset.State {
    { days = dayState(); countries = siteCountries; live = liveState; hits = hitState(); hitProps; hitRevenue; durations; salts = siteSalts };
  };

  func storeSiteState(s : SiteReset.State) {
    storeDayState(s.days);
    siteCountries := s.countries;
    liveState := s.live;
    storeHitState(s.hits);
    hitProps := s.hitProps;
    hitRevenue := s.hitRevenue;
    durations := s.durations;
    siteSalts := s.salts;
  };

  // Advances the day of `site` and starts its new day when its local midnight has passed. It is cheap
  // for each site, so a beacon can always run it. `tidySite` does the rest of the reset later.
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

  // The state change of `startSite` or `tidySite` is one message, so a trap there takes back only
  // the work of that message.
  func startSite(site : Text) : async () {
    if (Sites.find(sites, site) != null) ignore stepSite(site, Time.now());
  };

  // Drops the days of `site` past the retention and freezes the buffers of its past days.
  func tidySite(site : Text) : async () {
    if (Sites.find(sites, site) == null) return;
    let e = stepSite(site, Time.now());
    storeSiteState(SiteReset.tidy(siteState(), site, e.day));
  };

  func resetFailed(site : Text, e : Error.Error) {
    Debug.print("The daily reset of the site " # site # " failed: " # Error.message(e));
  };

  // Starts the new day of each due site, then tidies each site. Each site has its own messages, so a
  // trap for one site does not stop the others. A site that fails is tried again at the next local
  // midnight of any site, and a beacon also starts its new day. The sites can change during an await.
  func resetSites() : async* () {
    let ids = Array.map<Sites.Site, Text>(sites, func(s) = s.id);
    for (id in ids.vals()) { try { await startSite(id) } catch (e) resetFailed(id, e) };
    for (id in ids.vals()) { try { await tidySite(id) } catch (e) resetFailed(id, e) };
    // `sites` is read here, after the last await, so a site that was just added keeps its state.
    storeSiteState(SiteReset.dropOrphans(siteState(), func(site) = Sites.find(sites, site) != null));
    let now = Time.now();
    let minute = RateLimit.minuteOf(now);
    visitorWindow := RateLimit.roll(visitorWindow, minute);
    siteWindow := RateLimit.roll(siteWindow, minute);
    invites := Invites.prune(invites, now);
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

  // Arms the next timer first. The first `await` in `resetSites` keeps it, also when a reset traps.
  func onMidnight() : async () {
    armMidnight<system>();
    await* resetSites();
  };

  armMidnight<system>();

  transient var setupTimer : ?Timer.TimerId = null;
  transient var lastSetupPrint : Int = 0;
  transient let setupPrintGapNs : Int = 60_000_000_000;

  // Writes the setup code to the canister log, one time in a minute at most. The log is the only
  // place that shows the code. Never write an invite secret there: each member of the engine can read the log.
  func printSetupCode(code : Text) {
    let now = Time.now();
    if (lastSetupPrint != 0 and now - lastSetupPrint < setupPrintGapNs) return;
    lastSetupPrint := now;
    Debug.print(SetupCode.logLine(code));
  };

  // While there is no owner: makes the setup code if there is none, and writes it to the log.
  // With an owner it writes nothing.
  func ensureSetupCode() : async* () {
    if (owners.size() > 0) {
      setupCode := null;
      return;
    };
    switch (setupCode) {
      case (?code) return printSetupCode(code);
      case null {};
    };
    let random = await Random.blob();
    // During the await, an owner can come, or another call can make the code.
    if (owners.size() > 0) return;
    switch (setupCode) {
      case (?code) return printSetupCode(code);
      case null {};
    };
    let ?code = SetupCode.fromRandom(random) else return;
    setupCode := ?code;
    // A new code is always written, also a short time after the line of an older code.
    lastSetupPrint := 0;
    printSetupCode(code);
  };

  // `raw_rand` does not work during the install or the upgrade, so a timer makes the code after it.
  func armSetup<system>() {
    switch (setupTimer) {
      case (?id) Timer.cancelTimer(id);
      case null {};
    };
    setupTimer := ?Timer.setTimer<system>(#seconds 0, func() : async () { await* ensureSetupCode() });
  };

  // Call this after each change of `owners`. The invites of a person who is no longer an owner stop,
  // because that person can have made a link for themselves. The setup code stops with the first owner.
  // If no owner is left, a new code is made.
  func ownersChanged<system>() {
    invites := Invites.keepCreators(invites, func(p) { Owners.isOwner(owners, p) });
    if (owners.size() > 0) { setupCode := null } else { armSetup<system>() };
  };

  armSetup<system>();

  system func postupgrade() {
    splitSessions();
    geoVersion := "";
    geoV4 := "";
    geoV6 := "";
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
    for (site in sites.vals()) { ignore stepSite(site.id, now) };
    armMidnight<system>();
    // The rest of the reset walks the stored days, so it is not part of the upgrade.
    ignore Timer.setTimer<system>(#seconds 0, func() : async () { await* resetSites() });
    if (owners.size() > 0) { setupCode := null };
    armSetup<system>();
  };

  transient let visitorLimitPerMinute : Nat = Beacon.visitorLimitPerMinute;
  transient let siteLimitPerMinute : Nat = Beacon.siteLimitPerMinute;

  // The current day of `site` and the salt of that day. It is null when the site does not exist.
  // During the await, the local midnight of the site can pass, the site can go, or another beacon can
  // store the salt. So each round reads all of it again: a new salt always belongs to the current day,
  // and a site that is gone gets no state. The second round always returns.
  func daySalt(site : Text) : async* ?(SiteDays.Entry, Blob) {
    var random : ?Blob = null;
    loop {
      if (Sites.find(sites, site) == null) return null;
      let entry = stepSite(site, Time.now());
      switch (PureMap.get(siteSalts, Text.compare, site)) {
        case (?s) { if (s.day == entry.day) return ?(entry, s.bytes) };
        case null {};
      };
      switch (random) {
        case (?bytes) {
          siteSalts := PureMap.add(siteSalts, Text.compare, site, { day = entry.day; bytes });
          return ?(entry, bytes);
        };
        case null { random := ?(await Random.blob()) };
      };
    };
  };

  // The Candid argument of `claim_owner` and `accept_invite` is one text of 64 characters at most.
  transient let maxSecretArgBytes : Nat = 128;

  // Refuses abusive direct ingress calls before they are executed (and paid for). It does not
  // run for calls from other canisters, so `http_request_update` keeps every check.
  system func inspect({
    arg : Blob;
    caller : Principal;
    msg : {
      #accept_invite : () -> (secret : Text);
      #add_owner : () -> (p : Principal);
      #add_site : () -> (id : Text, origins : [Text]);
      #add_viewer : () -> (site : Text, p : Principal);
      #claim_owner : () -> (code : Text);
      #conversions : () -> (site : Text, from : Nat, to : Nat, filters : [Types.Filter]);
      #create_invite : () -> (role : Types.InviteRole);
      #delete_site_data : () -> (site : Text);
      #event_props : () -> (site : Text, from : Nat, to : Nat, event : Text, filters : [Types.Filter]);
      #get_owners : () -> ();
      #funnel : () -> (site : Text, name : Text, from : Nat, to : Nat, filters : [Types.Filter]);
      #get_api_doc : () -> ();
      #has_owner : () -> ();
      #filtered_stats : () -> (site : Text, from : Nat, to : Nat, filters : [Types.Filter], recut : ?Bool);
      #health : () -> ();
      #hourly : () -> (site : Text, fromHour : Nat, toHour : Nat);
      #http_request : () -> (req : Http.HttpRequest);
      #http_request_update : () -> (req : Http.HttpUpdateRequest);
      #list_funnels : () -> (site : Text);
      #list_goals : () -> (site : Text);
      #list_invites : () -> ();
      #list_public_sites : () -> ();
      #list_sites : () -> ();
      #list_viewers : () -> (site : Text);
      #live : () -> (site : Text);
      #overview : () -> (fromHour : Nat, toHour : Nat);
      #print_setup_code : () -> ();
      #raw_hit_days : () -> (site : Text);
      #realtime : () -> (site : Text);
      #remove_owner : () -> (p : Principal);
      #remove_site : () -> (id : Text);
      #remove_viewer : () -> (site : Text, p : Principal);
      #resources : () -> ();
      #revoke_invite : () -> (id : Nat);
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
      case (#add_owner _ or #remove_owner _ or #set_owners _ or #add_site _ or #remove_site _ or #set_site_public _ or #set_path_patterns _ or #set_goals _ or #set_funnels _ or #set_site_time_zone _ or #delete_site_data _ or #add_viewer _ or #remove_viewer _ or #create_invite _ or #revoke_invite _) {
        if (not Owners.isOwner(owners, caller) and not Principal.isController(caller)) Runtime.trap(Errors.notAnOwner);
        true;
      };
      // Each caller can send these, so a call that cannot be correct is refused here, before it is paid for.
      case (#claim_owner _ or #print_setup_code _) {
        if (Principal.isAnonymous(caller) or owners.size() > 0 or arg.size() > maxSecretArgBytes) Runtime.trap(Errors.invalidSetupCode);
        true;
      };
      case (#accept_invite _) {
        if (Principal.isAnonymous(caller) or invites.open.size() == 0 or arg.size() > maxSecretArgBytes) Runtime.trap(Errors.invalidInvite);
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

  // A markdown guide to this API for an AI agent (the optional `get_api_doc` of the ICP service discovery).
  public query func get_api_doc() : async Text {
    ApiDoc.text();
  };

  public shared query ({ caller }) func resources() : async Types.ResourcesResult {
    // Prim.rts_stable_memory_size() is the IC stable memory size in 64 KiB pages (Nat),
    // Prim.rts_memory_size() the Wasm main memory size in bytes (Nat).
    switch (Health.resources(Owners.isOwner(owners, caller), Cycles.balance(), Prim.rts_stable_memory_size(), Prim.rts_memory_size(), Prim.rts_heap_size())) {
      case (?r) #ok r;
      case null #err(Errors.notAnOwner);
    };
  };

  // The body of the actor also runs on an upgrade, so the certified data is always that of this version.
  transient let errorsTree = Certification.treeOf(Beacon.queryErrors());
  transient let errorsProof = Certification.proof(errorsTree);
  CertifiedData.set(Certification.rootHash(errorsTree));

  public query func http_request(req : Http.HttpRequest) : async Http.HttpResponse {
    let response = Beacon.queryResponse(sites, siteWindow, RateLimit.minuteOf(Time.now()), siteLimitPerMinute, req);
    Certification.certify(response, CertifiedData.getCertificate(), errorsProof);
  };

  public func http_request_update(req : Http.HttpUpdateRequest) : async Http.HttpResponse {
    if (Http.isEventPost(req.method, req.url)) {
      let ?site = Beacon.siteFor(sites, req.url, req.headers) else return Http.forbidden();
      // Out of memory soon: store nothing, so owners can still delete data.
      if (Health.lowMemory(Prim.rts_heap_size(), Health.memoryLimitBytes, Health.memoryReserveBytes)) return Http.serviceUnavailable();
      switch (Http.header(req.headers, "x-real-ip")) {
        case (null or ?"") return Http.badRequest();
        case _ {};
      };
      let ua = Option.get(Http.header(req.headers, "user-agent"), "");
      if (UserAgent.isBot(ua)) return Http.noContent();
      let country = Country.fromHeader(Http.header(req.headers, "x-country-code"));
      let ?(entry, saltBytes) = await* daySalt(site.id) else return Http.forbidden();
      let today = entry.day;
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
        if (Store.hasPath(dayState(), site.id, today, path)) {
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
      monthStateV5 := Rollup.close(monthStateV5, dayState(), lowestDay(now));
      let (nextDays, counted) = Store.recordCountedOn(dayState(), site.id, keys.visitorKey, now, today, hit, Store.maxVisitorsPerDay);
      storeDayState(nextDays);
      if (hit.name == Types.pageview) {
        let (nextCountries, nextStore) = Countries.record(siteCountries, dayState(), site.id, keys.visitorKey, today, country, counted);
        siteCountries := nextCountries;
        storeDayState(nextStore);
      };
      let stored = Store.storedHit(dayState(), site.id, today, hit);
      let (eventName, eventValue) = if (hit.name == Types.pageview) ("", "") else if (stored.name == "(other)") ("(other)", "") else (pv.eventName, pv.eventValue);
      let input : Hits.Input = {
        path = stored.path; referrer = stored.referrer; utmSource = stored.utmSource; utmMedium = stored.utmMedium;
        utmCampaign = stored.utmCampaign; ref = stored.ref; device = stored.device; browser = stored.browser;
        os = stored.os; language = stored.language; timeZone = stored.timeZone; eventName; eventValue;
      };
      let props = if (hit.name == Types.pageview) [] else pv.props;
      let (nextHits, nextHitProps, nextHitRevenue) = Hits.recordWithCountryRevenue(hitState(), hitProps, hitRevenue, site.id, keys.visitorKey, now, today, Int.abs(entry.start), input, country, counted.sessions == 1 and hit.name == Types.pageview, Hits.maxRowsPerDay, props, pv.revenue);
      storeHitState(nextHits);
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
    storeDayState(Store.deleteSite(dayState(), site));
    siteCountries := Countries.deleteSite(siteCountries, site);
    monthStateV5 := Rollup.deleteSite(monthStateV5, site);
    liveState := Live.deleteSite(liveState, site);
    minutes := Minutes.deleteSite(minutes, site);
    hourlyState := Hourly.deleteSite(hourlyState, site);
    rejects := Rejects.deleteSite(rejects, site);
    storeHitState(Hits.deleteSite(hitState(), site));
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
    ownersChanged<system>();
    #ok;
  };

  public shared ({ caller }) func add_owner(p : Principal) : async Types.UnitResult {
    if (not (Principal.isController(caller) or Owners.isOwner(owners, caller))) return #err(Errors.notAnOwner);
    switch (Owners.add(owners, p)) {
      case (#err msg) #err msg;
      case (#ok list) { owners := list; ownersChanged<system>(); #ok };
    };
  };

  public shared ({ caller }) func remove_owner(p : Principal) : async Types.UnitResult {
    if (not (Principal.isController(caller) or Owners.isOwner(owners, caller))) return #err(Errors.notAnOwner);
    switch (Owners.remove(owners, p)) {
      case (#err msg) #err msg;
      case (#ok list) { owners := list; ownersChanged<system>(); #ok };
    };
  };

  // True when the canister has an owner. The dashboard uses it to show the setup code step or the
  // "ask for an invite" text. It tells nothing more about the owners.
  public query func has_owner() : async Bool {
    owners.size() > 0;
  };

  // The caller becomes the first owner. Each failure gives the same text.
  public shared ({ caller }) func claim_owner(code : Text) : async Types.UnitResult {
    if (Principal.isAnonymous(caller) or owners.size() > 0) return #err(Errors.invalidSetupCode);
    let ?stored = setupCode else return #err(Errors.invalidSetupCode);
    if (not SetupCode.matches(stored, code)) return #err(Errors.invalidSetupCode);
    owners := [caller];
    ownersChanged<system>();
    #ok;
  };

  // Writes the setup code to the canister log again (and makes it, if the canister has none), for a
  // person who cannot find the line. It answers the caller with no part of the code.
  public shared ({ caller }) func print_setup_code() : async Types.UnitResult {
    if (Principal.isAnonymous(caller) or owners.size() > 0) return #err(Errors.invalidSetupCode);
    await* ensureSetupCode();
    #ok;
  };

  func inviteSiteExists(role : Types.InviteRole) : Bool {
    switch (role) {
      case (#owner) true;
      case (#viewer site) Sites.find(sites, site) != null;
    };
  };

  // Makes an invite link for one role. The answer holds the secret of the link. The canister keeps only its hash.
  public shared ({ caller }) func create_invite(role : Types.InviteRole) : async Types.NewInviteResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    if (not inviteSiteExists(role)) return #err(Errors.unknownSite);
    if (Invites.prune(invites, Time.now()).open.size() >= Invites.maxOpen) return #err(Errors.tooManyInvites);
    let random = await Random.blob();
    // During the await, the caller can lose the owner role, the site can go, and other invites can come.
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    if (not inviteSiteExists(role)) return #err(Errors.unknownSite);
    let ?secret = SetupCode.fromRandom(random) else return #err(Errors.invalidInvite);
    let now = Time.now();
    switch (Invites.add(Invites.prune(invites, now), Invites.hashOf(secret), role, caller, now)) {
      case (#err msg) #err msg;
      case (#ok(next, invite)) {
        invites := next;
        #ok { id = invite.id; secret; expiresAt = invite.expiresAt };
      };
    };
  };

  public shared query ({ caller }) func list_invites() : async Types.InvitesResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    #ok(Invites.infos(invites, Time.now()));
  };

  public shared ({ caller }) func revoke_invite(id : Nat) : async Types.UnitResult {
    if (not Owners.isOwner(owners, caller)) return #err(Errors.notAnOwner);
    invites := Invites.remove(Invites.prune(invites, Time.now()), id);
    #ok;
  };

  // Gives the caller the role of the invite, and ends the invite. It has no await, so two calls
  // with one secret cannot both use it. A caller who has that access already keeps it (an owner
  // stays an owner), and the invite ends also then: if it stayed open, a person could use it again
  // after an owner removed them. Only the owner who made the invite can open it and keep it open
  // (`used = false`): the invites of that owner stop when that owner is removed. Each failure gives
  // the same text.
  public shared ({ caller }) func accept_invite(secret : Text) : async Types.AcceptedInviteResult {
    if (Principal.isAnonymous(caller) or invites.open.size() == 0) return #err(Errors.invalidInvite);
    let ?canonical = SetupCode.normalize(secret) else return #err(Errors.invalidInvite);
    let ?invite = Invites.find(invites, Invites.hashOf(canonical), Time.now()) else return #err(Errors.invalidInvite);
    if (not Owners.isOwner(owners, invite.createdBy)) return #err(Errors.invalidInvite);
    if (caller == invite.createdBy) return #ok { role = invite.role; used = false };
    let isOwner = Owners.isOwner(owners, caller);
    switch (invite.role) {
      case (#owner) {
        if (not isOwner) {
          owners := Array.concat(owners, [caller]);
          ownersChanged<system>();
        };
      };
      case (#viewer site) {
        if (isOwner or Viewers.isViewer(siteViewers, site, caller)) {
          invites := Invites.remove(invites, invite.id);
          return #ok { role = invite.role; used = true };
        };
        if (Sites.find(sites, site) == null) return #err(Errors.invalidInvite);
        switch (Viewers.add(siteViewers, site, caller)) {
          case (#err _) return #err(Errors.invalidInvite);
          case (#ok s) { siteViewers := s };
        };
      };
    };
    invites := Invites.remove(invites, invite.id);
    #ok { role = invite.role; used = true };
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
    invites := Invites.deleteSite(invites, id);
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
    let ds = Store.days(dayState(), site, f, t);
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
      FilteredStats.recutOn(hitState(), site, from, to, filters, Goals.get(siteGoals, site), offsetsOf(site), siteDay(site), Hits.maxScanRows);
    } else {
      FilteredStats.computeWithProps(hitState(), hitProps, site, from, to, filters, Goals.get(siteGoals, site), siteDay(site), Hits.maxScanRows);
    };
  };

  // Per step of a stored funnel: the visitors that reach it, in time order inside one day, over the raw hits.
  public shared query ({ caller }) func funnel(site : Text, name : Text, from : Nat, to : Nat, filters : [Types.Filter]) : async Types.FunnelResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    switch (Funnels.find(siteFunnels, site, name)) {
      case null #err(Errors.unknownFunnel);
      case (?f) FilteredStats.funnelOn(hitState(), hitProps, site, from, to, f.steps, filters, Goals.get(siteGoals, site), siteDay(site), Hits.maxScanRows);
    };
  };

  // Per goal of the site: the rows that match it and their visitors, in the sessions that match the filters.
  public shared query ({ caller }) func conversions(site : Text, from : Nat, to : Nat, filters : [Types.Filter]) : async Types.ConversionsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    FilteredStats.conversionsWithRevenue(hitState(), hitProps, hitRevenue, site, from, to, filters, Goals.get(siteGoals, site), siteDay(site), Hits.maxScanRows);
  };

  // The property values of the rows of one event in the sessions that match the filters.
  public shared query ({ caller }) func event_props(site : Text, from : Nat, to : Nat, event : Text, filters : [Types.Filter]) : async Types.EventPropsResult {
    if (not Sites.canRead(sites, publicSites, site, Owners.isOwner(owners, caller) or Viewers.isViewer(siteViewers, site, caller))) return #err(Errors.notAuthorized);
    if (from > to) return #err(Errors.invalidRange);
    FilteredStats.eventPropsOn(hitState(), hitProps, site, from, to, event, filters, Goals.get(siteGoals, site), siteDay(site), Hits.maxScanRows);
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
    #ok(Hits.days(hitState(), site));
  };
};
