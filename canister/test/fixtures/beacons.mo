// Shared contract fixture: what the tracker sends and what the canister must parse.
// The tracker test tracker/test/contract.test.mjs checks that the tracker sends each example,
// and canister/test/contract.test.mo checks that the canister accepts and parses each one;
// change both sides together.
module {
  public type Example = { title : Text; origin : Text; pathname : Text; search : Text; referrerUrl : Text; browserLanguage : Text; browserTimeZone : Text; event : Text; value : Text; url : Text; body : Text; name : Text; path : Text; referrer : Text; utmSource : Text; utmMedium : Text; utmCampaign : Text; ref : Text; language : Text; timeZone : Text };

  public let examples : [Example] = [
    {
      title = "page view with referrer and utm";
      origin = "https://example.com";
      pathname = "/docs";
      search = "?utm_source=Newsletter&utm_medium=email";
      referrerUrl = "https://news.ycombinator.com/item?id=1";
      browserLanguage = "en-US";
      browserTimeZone = "Europe/Zurich";
      event = "";
      value = "";
      url = "/e?site=shop";
      body = "n=&p=%2Fdocs&r=https%3A%2F%2Fnews.ycombinator.com&u=Newsletter&m=email&c=&f=&l=en-US&z=Europe%2FZurich";
      name = "pageview";
      path = "/docs";
      referrer = "news.ycombinator.com";
      utmSource = "newsletter";
      utmMedium = "email";
      utmCampaign = "(none)";
      ref = "(none)";
      language = "en-US";
      timeZone = "Europe/Zurich";
    },
    {
      title = "bare page view";
      origin = "https://example.com";
      pathname = "/";
      search = "";
      referrerUrl = "";
      browserLanguage = "de-CH";
      browserTimeZone = "America/New_York";
      event = "";
      value = "";
      url = "/e?site=shop";
      body = "n=&p=%2F&r=&u=&m=&c=&f=&l=de-CH&z=America%2FNew_York";
      name = "pageview";
      path = "/";
      referrer = "(none)";
      utmSource = "(none)";
      utmMedium = "(none)";
      utmCampaign = "(none)";
      ref = "(none)";
      language = "de-CH";
      timeZone = "America/New_York";
    },
    {
      title = "page view with a non-http referrer";
      origin = "https://example.com";
      pathname = "/";
      search = "";
      referrerUrl = "android-app://com.google.android.gm/";
      browserLanguage = "de-CH";
      browserTimeZone = "America/New_York";
      event = "";
      value = "";
      url = "/e?site=shop";
      body = "n=&p=%2F&r=&u=&m=&c=&f=&l=de-CH&z=America%2FNew_York";
      name = "pageview";
      path = "/";
      referrer = "(none)";
      utmSource = "(none)";
      utmMedium = "(none)";
      utmCampaign = "(none)";
      ref = "(none)";
      language = "de-CH";
      timeZone = "America/New_York";
    },
    {
      title = "event with an internal referrer";
      origin = "https://example.com";
      pathname = "/pricing";
      search = "";
      referrerUrl = "https://www.example.com/";
      browserLanguage = "fr";
      browserTimeZone = "Asia/Tokyo";
      event = "signup";
      value = "";
      url = "/e?site=shop";
      body = "n=signup&p=%2Fpricing&r=https%3A%2F%2Fwww.example.com&u=&m=&c=&f=&l=fr&z=Asia%2FTokyo";
      name = "signup";
      path = "/pricing";
      referrer = "(none)";
      utmSource = "(none)";
      utmMedium = "(none)";
      utmCampaign = "(none)";
      ref = "(none)";
      language = "fr";
      timeZone = "Asia/Tokyo";
    },
    {
      title = "event with spaces and an encoded path";
      origin = "https://example.com";
      pathname = "/caf%C3%A9/menu";
      search = "?utm_source=spring%20sale";
      referrerUrl = "https://user@Blog.Example.org:8080/a?b=c#d";
      browserLanguage = "pt-BR";
      browserTimeZone = "America/Sao_Paulo";
      event = "add to cart";
      value = "";
      url = "/e?site=shop";
      body = "n=add+to+cart&p=%2Fcaf%25C3%25A9%2Fmenu&r=https%3A%2F%2Fblog.example.org%3A8080&u=spring+sale&m=&c=&f=&l=pt-BR&z=America%2FSao_Paulo";
      name = "add to cart";
      path = "/caf%C3%A9/menu";
      referrer = "blog.example.org";
      utmSource = "spring sale";
      utmMedium = "(none)";
      utmCampaign = "(none)";
      ref = "(none)";
      language = "pt-BR";
      timeZone = "America/Sao_Paulo";
    },
    {
      title = "event name with reserved characters";
      origin = "https://example.com";
      pathname = "/x";
      search = "";
      referrerUrl = "";
      browserLanguage = "";
      browserTimeZone = "UTC";
      event = "a=b&c";
      value = "";
      url = "/e?site=shop";
      body = "n=a%3Db%26c&p=%2Fx&r=&u=&m=&c=&f=&l=&z=UTC";
      name = "a=b&c";
      path = "/x";
      referrer = "(none)";
      utmSource = "(none)";
      utmMedium = "(none)";
      utmCampaign = "(none)";
      ref = "(none)";
      language = "(none)";
      timeZone = "UTC";
    },
    {
      title = "event with a value";
      origin = "https://example.com";
      pathname = "/";
      search = "";
      referrerUrl = "";
      browserLanguage = "";
      browserTimeZone = "UTC";
      event = "wallet_connect";
      value = "plug";
      url = "/e?site=shop";
      body = "n=wallet_connect&p=%2F&r=&u=&m=&c=&f=&l=&z=UTC&v=plug";
      name = "wallet_connect:plug";
      path = "/";
      referrer = "(none)";
      utmSource = "(none)";
      utmMedium = "(none)";
      utmCampaign = "(none)";
      ref = "(none)";
      language = "(none)";
      timeZone = "UTC";
    },
    {
      title = "canister call event with a value";
      origin = "https://example.com";
      pathname = "/swap";
      search = "?utm_source=app";
      referrerUrl = "https://portal.example.org/apps";
      browserLanguage = "en-GB";
      browserTimeZone = "Europe/London";
      event = "canister_call_ok";
      value = "transfer";
      url = "/e?site=shop";
      body = "n=canister_call_ok&p=%2Fswap&r=https%3A%2F%2Fportal.example.org&u=app&m=&c=&f=&l=en-GB&z=Europe%2FLondon&v=transfer";
      name = "canister_call_ok:transfer";
      path = "/swap";
      referrer = "portal.example.org";
      utmSource = "app";
      utmMedium = "(none)";
      utmCampaign = "(none)";
      ref = "(none)";
      language = "en-GB";
      timeZone = "Europe/London";
    },
    {
      title = "event value with spaces and reserved characters";
      origin = "https://example.com";
      pathname = "/x";
      search = "";
      referrerUrl = "";
      browserLanguage = "";
      browserTimeZone = "UTC";
      event = "filter";
      value = "a b&c";
      url = "/e?site=shop";
      body = "n=filter&p=%2Fx&r=&u=&m=&c=&f=&l=&z=UTC&v=a+b%26c";
      name = "filter:a b&c";
      path = "/x";
      referrer = "(none)";
      utmSource = "(none)";
      utmMedium = "(none)";
      utmCampaign = "(none)";
      ref = "(none)";
      language = "(none)";
      timeZone = "UTC";
    },
    {
      title = "page view with all four campaign parameters";
      origin = "https://example.com";
      pathname = "/launch";
      search = "?utm_source=Spring&utm_medium=Social%20Ads&utm_campaign=Launch_2026&ref=ProductHunt";
      referrerUrl = "";
      browserLanguage = "en-US";
      browserTimeZone = "UTC";
      event = "";
      value = "";
      url = "/e?site=shop";
      body = "n=&p=%2Flaunch&r=&u=Spring&m=Social+Ads&c=Launch_2026&f=ProductHunt&l=en-US&z=UTC";
      name = "pageview";
      path = "/launch";
      referrer = "(none)";
      utmSource = "spring";
      utmMedium = "social ads";
      utmCampaign = "launch_2026";
      ref = "producthunt";
      language = "en-US";
      timeZone = "UTC";
    },
    {
      title = "empty first ref wins over a later one";
      origin = "https://example.com";
      pathname = "/";
      search = "?ref=&ref=x";
      referrerUrl = "";
      browserLanguage = "en-US";
      browserTimeZone = "UTC";
      event = "";
      value = "";
      url = "/e?site=shop";
      body = "n=&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC";
      name = "pageview";
      path = "/";
      referrer = "(none)";
      utmSource = "(none)";
      utmMedium = "(none)";
      utmCampaign = "(none)";
      ref = "(none)";
      language = "en-US";
      timeZone = "UTC";
    },
  ];
}
