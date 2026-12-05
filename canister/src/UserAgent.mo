import Text "mo:core/Text";

module {
  /// The device class, browser and operating system of a User-Agent.
  public type Client = { device : Text; browser : Text; os : Text };

  func has(ua : Text, s : Text) : Bool = Text.contains(ua, #text s);

  func anyOf(ua : Text, xs : [Text]) : Bool {
    for (x in xs.vals()) { if (has(ua, x)) return true };
    false;
  };

  func deviceOf(ua : Text) : Text {
    if (ua == "") "unknown"
    else if (anyOf(ua, ["iPad", "Tablet"]) or (has(ua, "Android") and not has(ua, "Mobile"))) "tablet"
    else if (anyOf(ua, ["Mobi", "iPhone", "iPod"])) "mobile"
    else "desktop";
  };

  func browserOf(ua : Text) : Text {
    if (anyOf(ua, ["Edg/", "EdgA/", "EdgiOS/"])) "Edge"
    else if (anyOf(ua, ["OPR/", "Opera"])) "Opera"
    else if (has(ua, "SamsungBrowser/")) "Samsung Internet"
    else if (anyOf(ua, ["Firefox/", "FxiOS/"])) "Firefox"
    else if (anyOf(ua, ["Chrome/", "CriOS/"])) "Chrome"
    else if (has(ua, "Safari/") and has(ua, "Version/")) "Safari"
    else "Other";
  };

  func osOf(ua : Text) : Text {
    if (has(ua, "Windows")) "Windows"
    else if (anyOf(ua, ["iPhone", "iPad", "iPod"])) "iOS"
    else if (has(ua, "Android")) "Android"
    else if (has(ua, "CrOS")) "ChromeOS"
    else if (anyOf(ua, ["Macintosh", "Mac OS X"])) "macOS"
    else if (has(ua, "Linux")) "Linux"
    else "Other";
  };

  // Lower-case substrings that mark a bot, crawler, headless browser or uptime monitor.
  let botMarkers : [Text] = [
    "bot", "crawler", "crawl", "spider", "headless", "slurp", "lighthouse", "pingdom",
    "uptimerobot", "uptime-kuma", "statuscake", "site24x7", "freshping", "betteruptime",
    "hetrixtools", "checkly", "datadogsynthetics", "newrelicpinger", "pagespeed", "gtmetrix",
  ];

  /// True if the User-Agent is a known bot, crawler, headless browser or uptime
  /// monitor. Matching is case-insensitive on substrings. An empty User-Agent is not a bot.
  public func isBot(ua : Text) : Bool = anyOf(Text.toLower(ua), botMarkers);

  /// Classify a User-Agent string. Substrings are matched case-sensitively.
  public func classify(ua : Text) : Client = {
    device = deviceOf(ua);
    browser = browserOf(ua);
    os = osOf(ua);
  };
}
