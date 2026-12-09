import { suite; test } "mo:test";
import Event "../src/Event";
import Blob "mo:core/Blob";
import Text "mo:core/Text";
import Nat "mo:core/Nat";
import Types "../src/Types";

let site = { id = "s"; origins = ["https://example.com"] };
func p(t : Text) : ?{ name : Text; path : Text; referrer : Text; utmSource : Text; utmMedium : Text; utmCampaign : Text; ref : Text; language : Text; timeZone : Text } {
  Event.parse(Text.encodeUtf8(t), site);
};
func get(t : Text) : { name : Text; path : Text; referrer : Text; utmSource : Text; utmMedium : Text; utmCampaign : Text; ref : Text; language : Text; timeZone : Text } {
  switch (p(t)) { case (?x) x; case null { assert false; loop {} } };
};
func rep(c : Text, n : Nat) : Text {
  var s = "";
  var i = 0;
  while (i < n) { s #= c; i += 1 };
  s;
};

suite("Event.parse", func() {
  test("an empty body gives a pageview of the root path with no referrer, source, language or time zone", func() {
    let e = get("");
    assert e.name == "pageview" and e.path == "/" and e.referrer == "(none)";
    assert e.utmSource == "(none)" and e.language == "(none)" and e.timeZone == "(none)";
  });

  test("the name is trimmed, defaults to pageview and is cut at 64 characters", func() {
    assert get("n=pageview").name == "pageview";
    assert get("n=").name == "pageview";
    assert get("n=signup").name == "signup";
    assert get("n=%20signup%20").name == "signup";
    assert get("n=" # rep("é", 70)).name == rep("é", 64);
  });

  test("the value is appended to the name after a colon, and every part is trimmed and cut", func() {
    assert get("n=wallet_connect&v=plug").name == "wallet_connect:plug";
    assert get("n=canister_call_ok&v=transfer").name == "canister_call_ok:transfer";
    assert get("n=x&v=a+b%21").name == "x:a b!";
    assert get("n=x&v=%20plug%20").name == "x:plug";
    assert get("n=x&v=%20%20").name == "x";
    assert get("n=x&v=").name == "x";
    assert get("v=plug").name == "pageview";
    assert get("n=&v=plug").name == "pageview";
    assert get("n=pageview&v=plug").name == "pageview";
    assert get("n=" # rep("a", 70) # "&v=" # rep("é", 70)).name == rep("a", 64) # ":" # rep("é", 64);
    assert get("n=x&v=one&v=two").name == "x:one";
    assert get("n=x&v=&v=two").name == "x";
    let noV = get("n=signup&p=%2Fdocs&r=https%3A%2F%2Ffoo.com&u=Blog&l=en-US&z=UTC");
    assert noV.name == "signup" and noV.path == "/docs" and noV.referrer == "foo.com";
    assert noV.utmSource == "blog" and noV.language == "en-US" and noV.timeZone == "UTC";
  });

  test("the path is normalised, cut at 199 characters and loses a trailing index.html segment", func() {
    assert get("p=/a/b?x=1").path == "/a/b";
    assert get("p=/a%23b").path == "/a";
    assert get("p=a/b").path == "/a/b";
    assert get("p=%3Fq").path == "/";
    assert get("p=").path == "/";
    assert get("p=/" # rep("é", 300)).path == "/" # rep("é", 199);
    assert get("p=/index.html").path == "/";
    assert get("p=/docs/index.html").path == "/docs/";
    assert get("p=docs/index.html").path == "/docs/";
    assert get("p=index.html").path == "/";
    assert get("p=/a/index.html?x=1%23y").path == "/a/";
    assert get("p=/a/index.html%3Fx=1").path == "/a/";
    assert get("p=/a/index.html%23y").path == "/a/";
    assert get("p=/index.htm").path == "/index.htm";
    assert get("p=/myindex.html").path == "/myindex.html";
    assert get("p=/index.html/x").path == "/index.html/x";
    assert get("p=/docs/index.html.bak").path == "/docs/index.html.bak";
    assert get("p=/index.HTML").path == "/index.HTML";
    assert get("p=/" # rep("a", 300) # "/index.html").path == "/" # rep("a", 199);
    assert get("p=/" # rep("a", 100) # "/index.html").path == "/" # rep("a", 100) # "/";
  });

  test("plus signs and percent escapes are decoded as UTF-8", func() {
    assert get("n=a+b%21&p=%2Fx%20y").name == "a b!";
    assert get("p=%2Fx%20y").path == "/x y";
    assert get("n=%C3%A9").name == "é";
    assert get("n=a=b").name == "a=b";
  });

  test("the first of repeated keys wins and unknown keys are ignored", func() {
    assert get("n=one&n=two").name == "one";
    assert get("zz=1&n=x&q").name == "x";
  });

  test("the referrer is reduced to its host, cut at 100 characters, and the own site is dropped", func() {
    assert get("r=https://news.ycombinator.com/item?id=1").referrer == "news.ycombinator.com";
    assert get("r=https://example.com/a").referrer == "(none)";
    assert get("r=https://www.example.com").referrer == "(none)";
    assert get("r=https://example.com:8080/a").referrer == "(none)";
    assert get("r=https://user:pw@WWW.Foo.com:81/x%3Fy").referrer == "foo.com";
    assert get("r=http://foo.com#x").referrer == "foo.com";
    assert get("r=ftp://foo.com").referrer == "(none)";
    assert get("r=foo.com").referrer == "(none)";
    assert get("r=https:///x").referrer == "(none)";
    assert get("r=").referrer == "(none)";
    assert get("r=https://" # rep("a", 150) # ".com/x").referrer == rep("a", 100);
    assert get("r=https://" # rep("a", 100)).referrer == rep("a", 100);
    assert get("r=https://" # rep("a", 101)).referrer == rep("a", 100);
    assert get("r=https://" # rep("é", 120)).referrer == rep("é", 100);
    assert get("r=https://news.ycombinator.com").referrer == "news.ycombinator.com";
    assert get("r=https://blog.example.org:8080").referrer == "blog.example.org";
    assert get("r=https://example.com").referrer == "(none)";
  });

  test("internal matching uses the entire host, even when two hosts share the stored prefix", func() {
    // Internal matching uses the entire host, even when two hosts share the stored prefix.
    let referrerPrefix = rep("a", 100);
    let longOrigin = "https://" # referrerPrefix # "b.com";
    let longOriginSite = { id = "s"; origins = [longOrigin] };
    assert (switch (Event.parse(Text.encodeUtf8("r=" # longOrigin # "/x"), longOriginSite)) {
      case (?event) event.referrer == "(none)";
      case null false;
    });
    assert (switch (Event.parse(Text.encodeUtf8("r=https://" # referrerPrefix # "c.com/x"), longOriginSite)) {
      case (?event) event.referrer == referrerPrefix;
      case null false;
    });
  });

  test("utm source, language and time zone are lowercased, cut or defaulted", func() {
    assert get("u=Newsletter").utmSource == "newsletter";
    assert get("u=" # rep("A", 150)).utmSource == rep("a", 100);
    assert get("u=").utmSource == "(none)";
    assert get("l=en-US&z=Europe%2FParis").language == "en-US";
    assert get("l=en-US&z=Europe%2FParis").timeZone == "Europe/Paris";
    assert get("l=" # rep("x", 70)).language == rep("x", 64);
    assert get("z=+").timeZone == "(none)";
  });

  test("undecodable or oversized bodies are rejected", func() {
    assert p("n=%zz") == null;
    assert p("n=x&v=%zz") == null;
    assert p("v=%zz") == null;
    assert p("n=%4") == null;
    assert p("n=%") == null;
    assert p("n=%FF") == null;
    assert p("zz=%G0") == null;
    assert Event.parse(Blob.fromArray([110, 61, 0xFF]), site) == null;
    assert p(rep("a", 2049)) == null;
    assert p("n=" # rep("a", 2045)) != null;
    assert Nat.toText(Text.encodeUtf8("n=" # rep("a", 2045)).size()) == "2047";
  });

  for ((key, field) in [("m", "utmMedium"), ("c", "utmCampaign"), ("f", "ref")].vals()) {
    let read = func(e : { utmMedium : Text; utmCampaign : Text; ref : Text }) : Text {
      if (key == "m") e.utmMedium else if (key == "c") e.utmCampaign else e.ref;
    };
    test(field # " (" # key # ") is lowercased, decoded, trimmed, cut at 100 and defaults to (none)", func() {
      assert read(get(key # "=Email")) == "email";
      assert read(get(key # "=Spring+Sale")) == "spring sale";
      assert read(get(key # "=Spring%20Sale")) == "spring sale";
      assert read(get(key # "=%20Mail%20")) == "mail";
      assert read(get(key # "=+Mail+")) == "mail";
      assert read(get(key # "=" # rep("A", 150))) == rep("a", 100);
      assert read(get(key # "=")) == "(none)";
      assert read(get("p=%2F")) == "(none)";
      assert read(get(key # "=One&" # key # "=Two")) == "one";
      assert read(get(key # "=&" # key # "=Two")) == "(none)";
    });
  };

  test("a body from an older tracker without m, c and f still parses", func() {
    let e = get("n=&p=%2F&r=&u=x&l=en&z=UTC");
    assert e.name == "pageview" and e.path == "/" and e.utmSource == "x";
    assert e.utmMedium == "(none)" and e.utmCampaign == "(none)" and e.ref == "(none)";
    assert e.language == "en" and e.timeZone == "UTC";
  });

  test("the new keys parse together in the tracker order", func() {
    let e = get("n=&p=%2Fdocs&r=&u=Newsletter&m=email&c=Spring+Sale&f=Friend&l=en-US&z=UTC");
    assert e.utmSource == "newsletter" and e.utmMedium == "email";
    assert e.utmCampaign == "spring sale" and e.ref == "friend";
  });
});

suite("Event.parseWithValue", func() {
  func pw(t : Text) : { payload : Types.Payload; eventName : Text; eventValue : Text; props : [(Text, Text)]; revenue : ?{ amount : Nat; currency : Text } } {
    switch (Event.parseWithValue(Text.encodeUtf8(t), site)) { case (?x) x; case null { assert false; loop {} } };
  };

  test("a page view has an empty event name and value", func() {
    for (b in ["", "n=pageview", "n=&v=x", "n=pageview&v=x"].vals()) {
      let r = pw(b);
      assert r.eventName == "" and r.eventValue == "" and r.payload.name == "pageview";
    };
  });

  test("an event gives its name and value apart", func() {
    let r = pw("n=wallet_connect&v=plug");
    assert r.eventName == "wallet_connect" and r.eventValue == "plug";
    assert r.payload.name == "wallet_connect:plug";
    let r2 = pw("n=signup");
    assert r2.eventName == "signup" and r2.eventValue == "" and r2.payload.name == "signup";
  });

  test("a value with a colon is kept whole", func() {
    let r = pw("n=a&v=b%3Ac");
    assert r.eventName == "a" and r.eventValue == "b:c";
  });

  test("name and value are cut to 64 characters", func() {
    let r = pw("n=" # rep("é", 70) # "&v=" # rep("x", 70));
    assert r.eventName == rep("é", 64) and r.eventValue == rep("x", 64);
  });

  test("property names have 1 to 32 characters", func() {
    let long = rep("a", 32);
    let r = pw("n=x&k.=empty&k.A=one&k." # long # "=thirty-two&k." # long # "a=thirty-three");
    assert r.props == [("A", "one"), (long, "thirty-two")];
  });

  test("property names allow only ASCII letters, digits and underscores", func() {
    let r = pw("n=x&k.bad-name=1&k.bad.name=2&k.bad+name=3&k.caf%C3%A9=4&k.Az_09=ok");
    assert r.props == [("Az_09", "ok")];
  });

  test("property values are trimmed and empty values are dropped", func() {
    let r = pw("n=x&k.empty=&k.blank=+%20+&k.label=+New+York%20");
    assert r.props == [("label", "New York")];
  });

  test("property values are cut to 64 characters after trimming", func() {
    let r = pw("n=x&k.exact=" # rep("a", 64) # "&k.long=+" # rep("b", 65) # "+&k.utf8=" # rep("%C3%A9", 65));
    assert r.props == [("exact", rep("a", 64)), ("long", rep("b", 64)), ("utf8", rep("é", 64))];
  });

  for ((count, extra) in [(8, ""), (9, "&k.j=9"), (12, "&k.j=9&k.invalid-name=x&k.i=10&k.h=11&k.g=12")].vals()) {
    test("keeps the first eight valid properties in body order out of " # Nat.toText(count), func() {
      let r = pw("n=x&k.z=1&k.bad-name=x&k.y=2&k.x=3&k.blank=+&k.w=4&k.b=5&k.c=6&k.=x&k.a=7&k.d=8" # extra);
      assert r.props == [("z", "1"), ("y", "2"), ("x", "3"), ("w", "4"), ("b", "5"), ("c", "6"), ("a", "7"), ("d", "8")];
    });
  };

  test("only the first occurrence of each decoded property key counts", func() {
    let r = pw("n=x&k.a=first&k.%61=second&k.empty=&k.empty=too+late");
    assert r.props == [("a", "first")];
  });

  test("page views and engagement beacons have no properties", func() {
    for (body in ["k.a=1", "n=&k.a=1", "n=+pageview+&k.a=1", "n=engagement&e=1&d=10&i=1&k.a=1"].vals()) {
      assert pw(body).props == [];
    };
  });

  test("an event without property keys has no properties", func() {
    assert pw("n=x&v=y&key=z").props == [];
  });

  test("property names and values are percent-decoded", func() {
    let r = pw("n=x&%6B%2E%4C%61bel%5F1=caf%C3%A9%20%26%2B%3D");
    assert r.props == [("Label_1", "café &+=")];
  });

  test("property beacons are limited to 2048 bytes", func() {
    let body = "n=x&k.p=" # rep("é", 1020);
    assert Text.encodeUtf8(body).size() == 2048;
    assert pw(body).props == [("p", rep("é", 64))];
    assert Event.parseWithValue(Text.encodeUtf8(body # "x"), site) == null;
  });

  test("a bad body gives null", func() {
    assert Event.parseWithValue(Text.encodeUtf8("n=%zz"), site) == null;
  });
});

suite("Event revenue", func() {
  func pw(t : Text) : ?{ amount : Nat; currency : Text } {
    switch (Event.parseWithValue(Text.encodeUtf8(t), site)) { case (?x) x.revenue; case null { assert false; loop {} } };
  };

  test("amountOf parses thousandths", func() {
    assert Event.amountOf("19.99") == ?19990;
    assert Event.amountOf("0.5") == ?500;
    assert Event.amountOf("007") == ?7000;
    assert Event.amountOf("1.000") == ?1000;
    assert Event.amountOf("5") == ?5000;
    assert Event.amountOf("1.001") == ?1001;
    assert Event.amountOf("1000000000") == ?1_000_000_000_000;
  });

  test("amountOf rejects anything else", func() {
    for (t in ["1.2345", "-1", "+1", "1e3", "1,5", "1.", ".5", "", "abc", "12345678901", "1.2.3", " 1", "1 ", "1000000000.001", "1000000001", "9999999999"].vals()) {
      assert Event.amountOf(t) == null;
    };
  });

  test("currencyOf takes 3 letters and upper-cases them", func() {
    assert Event.currencyOf("USD") == ?"USD";
    assert Event.currencyOf("eur") == ?"EUR";
    assert Event.currencyOf("cHf") == ?"CHF";
    for (t in ["US", "USDT", "U5D", "", "€€€", "us "].vals()) { assert Event.currencyOf(t) == null };
  });

  test("a custom event carries the revenue", func() {
    assert pw("n=buy&a=19.99&q=usd") == ?{ amount = 19990; currency = "USD" };
    assert pw("n=buy&a=+5+&q=EUR") == ?{ amount = 5000; currency = "EUR" };
  });

  test("revenue is null on a page view and on engagement", func() {
    assert pw("a=5&q=USD") == null;
    assert pw("n=pageview&a=5&q=USD") == null;
    assert pw("n=engagement&a=5&q=USD&e=1&d=1") == null;
  });

  test("a bad or missing a or q keeps the event with no revenue", func() {
    assert pw("n=buy&a=-1&q=USD") == null;
    assert pw("n=buy&a=1.2345&q=USD") == null;
    assert pw("n=buy&a=5&q=US") == null;
    assert pw("n=buy&a=5") == null;
    assert pw("n=buy&q=USD") == null;
    switch (Event.parseWithValue(Text.encodeUtf8("n=buy&a=abc&q=USD&v=x"), site)) {
      case (?r) assert r.revenue == null and r.eventName == "buy" and r.eventValue == "x";
      case null assert false;
    };
    assert Event.parse(Text.encodeUtf8("n=buy&a=abc&q=1"), site) != null;
  });
});
