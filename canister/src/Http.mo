import Text "mo:core/Text";
import Blob "mo:core/Blob";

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
    { status_code = 200; headers = []; body = Blob.fromArray([]); upgrade = ?true };
  };

  public func noContent() : HttpResponse {
    { status_code = 204; headers = []; body = Blob.fromArray([]); upgrade = null };
  };

  public func notFound() : HttpResponse {
    {
      status_code = 404;
      headers = [("content-type", "text/plain")];
      body = Text.encodeUtf8("not found");
      upgrade = null;
    };
  };
};
