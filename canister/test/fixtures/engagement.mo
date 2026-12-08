// Shared contract fixture: the engagement beacon bodies that tracker.auto.js sends and the canister parses.
// tracker/test/engagement-contract.test.mjs checks that the tracker encodes each valid example to `body`;
// canister/test/engagement-contract.test.mo checks that the canister parses each example. Change both sides together.
module {
  public type Example = { title : Text; sentPath : Text; seconds : Nat; depth : Nat; first : Bool; body : Text; valid : Bool; path : Text };

  public let examples : [Example] = [
    {
      title = "first beacon of a page view";
      sentPath = "/docs";
      seconds = 12;
      depth = 40;
      first = true;
      body = "n=engagement&p=%2Fdocs&e=12&d=40&i=1";
      valid = true;
      path = "/docs";
    },
    {
      title = "later beacon with time only";
      sentPath = "/docs";
      seconds = 5;
      depth = 0;
      first = false;
      body = "n=engagement&p=%2Fdocs&e=5&d=0";
      valid = true;
      path = "/docs";
    },
    {
      title = "depth only on the first beacon";
      sentPath = "/";
      seconds = 0;
      depth = 100;
      first = true;
      body = "n=engagement&p=%2F&e=0&d=100&i=1";
      valid = true;
      path = "/";
    },
    {
      title = "largest values";
      sentPath = "/pricing";
      seconds = 3600;
      depth = 100;
      first = false;
      body = "n=engagement&p=%2Fpricing&e=3600&d=100";
      valid = true;
      path = "/pricing";
    },
    {
      title = "index.html path is normalized";
      sentPath = "/blog/index.html";
      seconds = 7;
      depth = 15;
      first = true;
      body = "n=engagement&p=%2Fblog%2Findex.html&e=7&d=15&i=1";
      valid = true;
      path = "/blog/";
    },
    {
      title = "seconds over 3600";
      sentPath = "";
      seconds = 0;
      depth = 0;
      first = false;
      body = "n=engagement&p=%2Fdocs&e=3601&d=10";
      valid = false;
      path = "";
    },
    {
      title = "depth over 100";
      sentPath = "";
      seconds = 0;
      depth = 0;
      first = false;
      body = "n=engagement&p=%2Fdocs&e=10&d=101";
      valid = false;
      path = "";
    },
    {
      title = "negative seconds";
      sentPath = "";
      seconds = 0;
      depth = 0;
      first = false;
      body = "n=engagement&p=%2Fdocs&e=-1&d=10";
      valid = false;
      path = "";
    },
    {
      title = "seconds not a number";
      sentPath = "";
      seconds = 0;
      depth = 0;
      first = false;
      body = "n=engagement&p=%2Fdocs&e=abc&d=10";
      valid = false;
      path = "";
    },
    {
      title = "depth missing";
      sentPath = "";
      seconds = 0;
      depth = 0;
      first = false;
      body = "n=engagement&p=%2Fdocs&e=10";
      valid = false;
      path = "";
    },
    {
      title = "i other than 1";
      sentPath = "";
      seconds = 0;
      depth = 0;
      first = false;
      body = "n=engagement&p=%2Fdocs&e=10&d=10&i=2";
      valid = false;
      path = "";
    },
  ];
};
