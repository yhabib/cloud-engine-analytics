import Text "mo:core/Text";
import Array "mo:core/Array";

module {
  public type HeaderField = (Text, Text);

  public type HttpRequest = {
    method : Text;
    url : Text;
    headers : [HeaderField];
    body : Blob;
    certificate_version : ?Nat16;
  };

  public type HttpUpdateRequest = {
    method : Text;
    url : Text;
    headers : [HeaderField];
    body : Blob;
  };

  public type HttpResponse = {
    status_code : Nat16;
    headers : [HeaderField];
    body : Blob;
    upgrade : ?Bool;
  };

  /// Sent on every response: the tracker's beacon is a simple CORS request (POST, text/plain body,
  /// no credentials), so the browser checks only this header. No preflight, no other CORS header.
  public let corsHeaders : [HeaderField] = [("access-control-allow-origin", "*")];

  let textHeaders : [HeaderField] = [("content-type", "text/plain"), ("access-control-allow-origin", "*")];

  /// True only for method "POST" and a url whose path (without "?query" or "#fragment") is "/e".
  public func isEventPost(method : Text, url : Text) : Bool {
    if (method != "POST") { return false };
    let path = switch (Text.split(url, #predicate(func(c : Char) : Bool { c == '?' or c == '#' })).next()) {
      case (?p) p;
      case null "";
    };
    path == "/e";
  };

  public func upgrade() : HttpResponse {
    { status_code = 200; headers = corsHeaders; body = Array.toBlob([]); upgrade = ?true };
  };

  public func noContent() : HttpResponse {
    { status_code = 204; headers = corsHeaders; body = Array.toBlob([]); upgrade = null };
  };

  public func notFound() : HttpResponse {
    {
      status_code = 404;
      headers = textHeaders;
      body = Text.encodeUtf8("not found");
      upgrade = null;
    };
  };

  public func forbidden() : HttpResponse {
    {
      status_code = 403;
      headers = textHeaders;
      body = Text.encodeUtf8("forbidden");
      upgrade = null;
    };
  };

  public func badRequest() : HttpResponse {
    {
      status_code = 400;
      headers = textHeaders;
      body = Text.encodeUtf8("bad request");
      upgrade = null;
    };
  };

  public func serviceUnavailable() : HttpResponse {
    {
      status_code = 503;
      headers = textHeaders;
      body = Text.encodeUtf8("service unavailable");
      upgrade = null;
    };
  };

  public func tooManyRequests() : HttpResponse {
    {
      status_code = 429;
      headers = textHeaders;
      body = Text.encodeUtf8("too many requests");
      upgrade = null;
    };
  };

  /// Value of the first header whose name equals `name`, ignoring ASCII case.
  public func header(headers : [HeaderField], name : Text) : ?Text {
    let wanted = Text.toLower(name);
    for ((k, v) in headers.vals()) {
      if (Text.toLower(k) == wanted) { return ?v };
    };
    null;
  };

  /// Value of the first `name=value` pair in the query of `url` (no percent-decoding).
  public func queryParam(url : Text, name : Text) : ?Text {
    let beforeFragment = switch (Text.split(url, #char '#').next()) {
      case (?p) p;
      case null "";
    };
    let parts = Text.split(beforeFragment, #char '?');
    ignore parts.next();
    // Everything after the first '?' (the query may itself contain '?').
    let qs = Text.join(parts, "?");
    if (qs == "" and not Text.contains(beforeFragment, #char '?')) { return null };
    for (piece in Text.split(qs, #char '&')) {
      let kv = Text.split(piece, #char '=');
      let key = switch (kv.next()) {
        case (?k) k;
        case null "";
      };
      if (key == name) {
        return ?Text.join(kv, "=");
      };
    };
    null;
  };
};
