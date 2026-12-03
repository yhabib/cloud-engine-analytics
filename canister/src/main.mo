import Array "mo:core/Array";
import Beacon "Beacon";
import Health "Health";
import Http "Http";
import Owners "Owners";
import Option "mo:core/Option";
import Principal "mo:core/Principal";
import Random "mo:core/Random";
import RateLimit "RateLimit";
import Runtime "mo:core/Runtime";
import Sites "Sites";
import Time "mo:core/Time";
import Types "Types";
import Visitor "Visitor";

// The header probe is gone. This migration discards its stable variable
// `headerLog` on upgrade; every other stable variable is kept.
(
  with migration = func(_old : { headerLog : [[(Text, Text)]] }) : {} { {} }
)
persistent actor Analytics {
  var publicSites : [Text] = [];
  var owners : [Principal] = [];
  var sites : [Sites.Site] = [];
  // Only the current day's salt is kept; replacing it discards the old one.
  var salt : ?Visitor.Salt = null;
  var visitorWindow : RateLimit.Window = RateLimit.empty();
  var siteWindow : RateLimit.Window = RateLimit.empty();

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
      let today = Visitor.dayOf(Time.now());
      let saltBytes = switch (salt) {
        case (?s) if (s.day == today) { s.bytes } else { await* freshSalt(today) };
        case null { await* freshSalt(today) };
      };
      let ip = Option.get(Http.header(req.headers, "x-real-ip"), "");
      let ua = Option.get(Http.header(req.headers, "user-agent"), "");
      let key = Visitor.toHex(Visitor.hash(saltBytes, ip, ua, site.id));
      let d = Beacon.limit(visitorWindow, siteWindow, RateLimit.minuteOf(Time.now()), key, site.id, visitorLimitPerMinute, siteLimitPerMinute);
      visitorWindow := d.visitorWindow;
      siteWindow := d.siteWindow;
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

  public shared ({ caller }) func remove_site(id : Text) : async () {
    if (not Owners.isOwner(owners, caller)) Runtime.trap("not an owner");
    sites := Sites.remove(sites, id);
    publicSites := Sites.setPublic(publicSites, id, false);
  };

  public shared ({ caller }) func set_site_public(id : Text, isPublic : Bool) : async () {
    if (not Owners.isOwner(owners, caller)) Runtime.trap("not an owner");
    if (Sites.find(sites, id) == null) Runtime.trap("unknown site");
    publicSites := Sites.setPublic(publicSites, id, isPublic);
  };

  // Stub with its final signature; a later task fills it in.
  public shared query ({ caller = _ }) func stats(_site : Text, _from : Nat, _to : Nat) : async Types.Stats {
    Runtime.trap("not implemented");
  };

  // Stub with its final signature; a later task fills it in.
  public shared ({ caller = _ }) func delete_site_data(_site : Text) : async () {
    Runtime.trap("not implemented");
  };
};
