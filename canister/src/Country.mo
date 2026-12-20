// The country of a page view, from the `X-Country-Code` header that the ICP gateway sets from its
// GeoIP lookup of the client IP. The gateway removes a value that the client sends.
module {
  /// Key of a page view with no known country.
  public let none : Text = "(none)";

  /// The country key for an `X-Country-Code` value: the value when it is 2 letters in A..Z and
  /// not "ZZ", else `none`.
  public func fromHeader(header : ?Text) : Text {
    let ?h = header else return none;
    if (h.size() != 2 or h == "ZZ") return none;
    for (c in h.chars()) { if (c < 'A' or c > 'Z') return none };
    h;
  };
};
