import Event "Event";
import Http "Http";
import RateLimit "RateLimit";
import Sites "Sites";
import Visitor "Visitor";

module {
  public let visitorLimitPerMinute : Nat = 30;
  public let siteLimitPerMinute : Nat = 3000;

  /// The site named by the `site` query parameter, if it exists and the
  /// Origin header is one of its allowed origins.
  public func siteFor(sites : [Sites.Site], url : Text, headers : [Http.HeaderField]) : ?Sites.Site {
    let ?siteId = Http.queryParam(url, "site") else return null;
    let ?site = Sites.find(sites, siteId) else return null;
    let ?origin = Http.header(headers, "origin") else return null;
    if (Sites.allows(site, origin)) ?site else null;
  };

  /// Whether an ingress call to `http_request_update` is worth paying for: an
  /// event post for a known site from an allowed origin, within the body limit,
  /// with an `x-real-ip` header, while the site window of `minute` is not full.
  /// Pure; used by `system func inspect`.
  public func admits(sites : [Sites.Site], siteWindow : RateLimit.Window, minute : Nat, siteLimit : Nat, req : Http.HttpUpdateRequest) : Bool {
    if (not Http.isEventPost(req.method, req.url)) return false;
    let ?site = siteFor(sites, req.url, req.headers) else return false;
    if (req.body.size() > Event.maxBody) return false;
    switch (Http.header(req.headers, "x-real-ip")) {
      case (null or ?"") return false;
      case (?_) {};
    };
    RateLimit.count(RateLimit.roll(siteWindow, minute), site.id) < siteLimit;
  };

  /// Every response of `queryResponse` that is not an upgrade.
  public func queryErrors() : [Http.HttpResponse] {
    [Http.badRequest(), Http.forbidden(), Http.notFound(), Http.tooManyRequests()];
  };

  /// Upgrades only an event post that `admits` can accept. `inspect` refuses the other update calls,
  /// and the gateway shows a refused call as 503.
  public func queryResponse(sites : [Sites.Site], siteWindow : RateLimit.Window, minute : Nat, siteLimit : Nat, req : Http.HttpUpdateRequest) : Http.HttpResponse {
    if (not Http.isEventPost(req.method, req.url)) return Http.notFound();
    let ?site = siteFor(sites, req.url, req.headers) else return Http.forbidden();
    if (req.body.size() > Event.maxBody) return Http.badRequest();
    if (RateLimit.count(RateLimit.roll(siteWindow, minute), site.id) >= siteLimit) return Http.tooManyRequests();
    Http.upgrade();
  };

  public type Keys = { limitKey : Text; visitorKey : Text };

  /// The rate-limit key and the visitor key. Both are the same value: the
  /// hash of salt, IP, user agent and site, so the rate limit is per IP,
  /// User-Agent and site. Null when `X-Real-IP` is missing or empty.
  public func keys(salt : Blob, headers : [Http.HeaderField], siteId : Text) : ?Keys {
    let ?ip = Http.header(headers, "x-real-ip") else return null;
    if (ip == "") return null;
    let ua = switch (Http.header(headers, "user-agent")) { case (?u) u; case null "" };
    let key = Visitor.toHex(Visitor.hash(salt, ip, ua, siteId));
    ?{ limitKey = key; visitorKey = key };
  };

  public type Decision = {
    response : Http.HttpResponse;
    visitorWindow : RateLimit.Window;
    siteWindow : RateLimit.Window;
  };

  /// Rolls both windows to `minute` and applies the limits. A rejected beacon
  /// is not counted.
  public func limit(
    visitorWindow : RateLimit.Window,
    siteWindow : RateLimit.Window,
    minute : Nat,
    key : Text,
    siteId : Text,
    visitorLimit : Nat,
    siteLimit : Nat,
  ) : Decision {
    let v = RateLimit.roll(visitorWindow, minute);
    let s = RateLimit.roll(siteWindow, minute);
    if (RateLimit.count(v, key) >= visitorLimit or RateLimit.count(s, siteId) >= siteLimit) {
      { response = Http.tooManyRequests(); visitorWindow = v; siteWindow = s };
    } else {
      {
        response = Http.noContent();
        visitorWindow = RateLimit.increment(v, key);
        siteWindow = RateLimit.increment(s, siteId);
      };
    };
  };
}
