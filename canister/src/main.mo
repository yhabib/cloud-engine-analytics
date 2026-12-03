import Health "Health";
import Http "Http";
import HeaderLog "HeaderLog";
import Owners "Owners";
import Principal "mo:core/Principal";
import Runtime "mo:core/Runtime";
import Sites "Sites";

persistent actor Analytics {
  var headerLog : [HeaderLog.Entry] = [];
  var owners : [Principal] = [];
  var sites : [Sites.Site] = [];

  public query func health() : async Text {
    Health.status();
  };

  public query func http_request(req : Http.HttpRequest) : async Http.HttpResponse {
    if (Http.isEventPost(req.method, req.url)) Http.upgrade() else Http.notFound();
  };

  public func http_request_update(req : Http.HttpUpdateRequest) : async Http.HttpResponse {
    if (Http.isEventPost(req.method, req.url)) {
      headerLog := HeaderLog.add(headerLog, req.headers);
      Http.noContent();
    } else {
      Http.notFound();
    };
  };

  public shared query ({ caller }) func recent_headers() : async [HeaderLog.Entry] {
    if (not Owners.isOwner(owners, caller)) Runtime.trap("not an owner");
    headerLog;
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

  public shared query ({ caller }) func list_sites() : async [Sites.Site] {
    if (not Owners.isOwner(owners, caller)) Runtime.trap("not an owner");
    sites;
  };

  public shared ({ caller }) func remove_site(id : Text) : async () {
    if (not Owners.isOwner(owners, caller)) Runtime.trap("not an owner");
    sites := Sites.remove(sites, id);
  };
};
