// Contract fixture of the engagement beacon: what the canister accepts (`examples`) and refuses with 400 (`invalid`).
// Kept apart from beacons.mo: tracker/test/contract.test.mjs sends every example of that file with tracker.js.
module {
  public let examples : [{ title : Text; url : Text; origin : Text; body : Text; path : Text; seconds : Text; depth : Text; first : Text }] = [
    {
      title = "first beacon of a page view";
      url = "/e?site=shop";
      origin = "https://example.com";
      body = "n=engagement&p=%2Fdocs&e=12&d=40&i=1";
      path = "/docs";
      seconds = "12";
      depth = "40";
      first = "true";
    },
    {
      title = "later beacon without i";
      url = "/e?site=shop";
      origin = "https://example.com";
      body = "n=engagement&p=%2Fdocs&e=5&d=0";
      path = "/docs";
      seconds = "5";
      depth = "0";
      first = "false";
    },
    {
      title = "i with another value is not the first";
      url = "/e?site=shop";
      origin = "https://example.com";
      body = "n=engagement&p=%2Fdocs&e=7&d=10&i=2";
      path = "/docs";
      seconds = "7";
      depth = "10";
      first = "false";
    },
    {
      title = "limits 3600 and 100";
      url = "/e?site=shop";
      origin = "https://example.com";
      body = "n=engagement&p=%2F&e=3600&d=100&i=1";
      path = "/";
      seconds = "3600";
      depth = "100";
      first = "true";
    },
    {
      title = "zero values and an empty path";
      url = "/e?site=shop";
      origin = "https://example.com";
      body = "n=engagement&e=0&d=0";
      path = "/";
      seconds = "0";
      depth = "0";
      first = "false";
    },
    {
      title = "query and index.html are dropped from the path";
      url = "/e?site=shop";
      origin = "https://example.com";
      body = "n=engagement&p=%2Fblog%2Findex.html%3Fa%3D1&e=1&d=2&i=1";
      path = "/blog/";
      seconds = "1";
      depth = "2";
      first = "true";
    },
    {
      title = "other keys are ignored";
      url = "/e?site=shop";
      origin = "https://example.com";
      body = "n=engagement&p=%2Fa&r=https%3A%2F%2Fx.org&l=en&e=9&d=9&x=1&i=1";
      path = "/a";
      seconds = "9";
      depth = "9";
      first = "true";
    },
  ];

  public let invalid : [{ title : Text; body : Text }] = [
    {
      title = "e is missing";
      body = "n=engagement&p=%2Fa&d=10";
    },
    {
      title = "d is missing";
      body = "n=engagement&p=%2Fa&e=10";
    },
    {
      title = "e is empty";
      body = "n=engagement&p=%2Fa&e=&d=10";
    },
    {
      title = "e is above 3600";
      body = "n=engagement&p=%2Fa&e=3601&d=10";
    },
    {
      title = "d is above 100";
      body = "n=engagement&p=%2Fa&e=10&d=101";
    },
    {
      title = "e has a sign";
      body = "n=engagement&p=%2Fa&e=-1&d=10";
    },
    {
      title = "d has a decimal point";
      body = "n=engagement&p=%2Fa&e=10&d=1.5";
    },
    {
      title = "e is not a number";
      body = "n=engagement&p=%2Fa&e=abc&d=10";
    },
  ];
};
