import { suite; test } "mo:test";
import UserAgent "../src/UserAgent";

func check(ua : Text, device : Text, browser : Text, os : Text) {
  let c = UserAgent.classify(ua);
  assert c.device == device;
  assert c.browser == browser;
  assert c.os == os;
};

suite("UserAgent.classify", func() {
  test("desktop Chrome on Windows", func() {
    check("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "desktop", "Chrome", "Windows");
  });

  test("Edge on Windows is not reported as Chrome", func() {
    check("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0", "desktop", "Edge", "Windows");
  });

  test("desktop Firefox on Linux", func() {
    check("Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0", "desktop", "Firefox", "Linux");
  });

  test("desktop Safari on macOS", func() {
    check("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15", "desktop", "Safari", "macOS");
  });

  test("iPhone is mobile Safari on iOS", func() {
    check("Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1", "mobile", "Safari", "iOS");
  });

  test("iPad with Chrome is a tablet on iOS", func() {
    check("Mozilla/5.0 (iPad; CPU OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1", "tablet", "Chrome", "iOS");
  });

  test("Pixel with Chrome is mobile on Android", func() {
    check("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36", "mobile", "Chrome", "Android");
  });

  test("Samsung browser is reported as Samsung Internet", func() {
    check("Mozilla/5.0 (Linux; Android 13; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36", "mobile", "Samsung Internet", "Android");
  });

  test("Android without Mobile is a tablet", func() {
    check("Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "tablet", "Chrome", "Android");
  });

  test("Opera on Windows is not reported as Chrome", func() {
    check("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0", "desktop", "Opera", "Windows");
  });

  test("Chrome on ChromeOS", func() {
    check("Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "desktop", "Chrome", "ChromeOS");
  });

  test("curl is desktop Other", func() {
    check("curl/8.4.0", "desktop", "Other", "Other");
  });

  test("Googlebot is desktop Other", func() {
    check("Googlebot/2.1 (+http://www.google.com/bot.html)", "desktop", "Other", "Other");
  });

  test("an empty user agent is unknown", func() {
    check("", "unknown", "Other", "Other");
  });
});

suite("UserAgent.isBot", func() {
  test("known bots and monitors", func() {
    assert UserAgent.isBot("Googlebot/2.1 (+http://www.google.com/bot.html)");
    assert UserAgent.isBot("Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)");
    assert UserAgent.isBot("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36");
    assert UserAgent.isBot("Mozilla/5.0+(compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)");
    assert UserAgent.isBot("Pingdom.com_bot_version_1.4_(http://www.pingdom.com/)");
    assert UserAgent.isBot("Mozilla/5.0 (compatible; StatusCake; +https://www.statuscake.com)");
    assert UserAgent.isBot("Mozilla/5.0 (compatible; Site24x7)");
    assert UserAgent.isBot("Mozilla/5.0 (compatible; Yahoo! Slurp; http://help.yahoo.com/help/us/ysearch/slurp)");
    assert UserAgent.isBot("SomeCrawler/1.0");
    assert UserAgent.isBot("my-spider");
    assert UserAgent.isBot("BOT");
  });

  test("real browsers and the empty string are not bots", func() {
    assert not UserAgent.isBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
    assert not UserAgent.isBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0");
    assert not UserAgent.isBot("Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0");
    assert not UserAgent.isBot("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15");
    assert not UserAgent.isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1");
    assert not UserAgent.isBot("Mozilla/5.0 (iPad; CPU OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1");
    assert not UserAgent.isBot("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36");
    assert not UserAgent.isBot("Mozilla/5.0 (Linux; Android 13; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36");
    assert not UserAgent.isBot("Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
    assert not UserAgent.isBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0");
    assert not UserAgent.isBot("Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
    assert not UserAgent.isBot("");
  });
});
