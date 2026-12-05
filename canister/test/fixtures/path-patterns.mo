// Shared fixture of the path-pattern rules: valid and invalid patterns and how a list of patterns
// groups a path. It is read by the canister (canister/test/path-patterns-fixture.test.mo), the tracker
// tests and the Settings tests; change all sides together.
module {
  public type Match = { title : Text; patterns : Text; path : Text; grouped : Text };
  public type Invalid = { title : Text; pattern : Text };

  public let matches : [Match] = [
    {
      title = "single parameter";
      patterns = "/proposal/:id";
      path = "/proposal/123";
      grouped = "/proposal/:id";
    },
    {
      title = "principal-like segment";
      patterns = "/user/:principal/posts/:post";
      path = "/user/aaaaa-aa/posts/7";
      grouped = "/user/:principal/posts/:post";
    },
    {
      title = "trailing slash on the path";
      patterns = "/proposal/:id";
      path = "/proposal/123/";
      grouped = "/proposal/:id";
    },
    {
      title = "no match keeps the path";
      patterns = "/proposal/:id";
      path = "/proposals";
      grouped = "/proposals";
    },
    {
      title = "more segments do not match";
      patterns = "/proposal/:id";
      path = "/proposal/1/votes";
      grouped = "/proposal/1/votes";
    },
    {
      title = "fewer segments do not match";
      patterns = "/proposal/:id/votes";
      path = "/proposal/1";
      grouped = "/proposal/1";
    },
    {
      title = "literal is case-sensitive";
      patterns = "/proposal/:id";
      path = "/Proposal/1";
      grouped = "/Proposal/1";
    },
    {
      title = "first matching pattern wins";
      patterns = "/a/:x /a/:y";
      path = "/a/1";
      grouped = "/a/:x";
    },
    {
      title = "later pattern matches when the first does not";
      patterns = "/proposal/:id /user/:principal";
      path = "/user/aaaaa-aa";
      grouped = "/user/:principal";
    },
    {
      title = "root stays root";
      patterns = "/proposal/:id";
      path = "/";
      grouped = "/";
    },
    {
      title = "already grouped path";
      patterns = "/proposal/:id";
      path = "/proposal/:id";
      grouped = "/proposal/:id";
    },
    {
      title = "parameter needs a non-empty segment";
      patterns = "/proposal/:id";
      path = "/proposal//";
      grouped = "/proposal//";
    },
    {
      title = "trailing slash is kept when nothing matches";
      patterns = "/proposal/:id";
      path = "/other/";
      grouped = "/other/";
    },
  ];

  public let invalid : [Invalid] = [
    {
      title = "empty";
      pattern = "";
    },
    {
      title = "root only";
      pattern = "/";
    },
    {
      title = "no leading slash";
      pattern = "proposal/:id";
    },
    {
      title = "trailing slash";
      pattern = "/proposal/:id/";
    },
    {
      title = "empty segment";
      pattern = "/a//:id";
    },
    {
      title = "no parameter";
      pattern = "/proposal/123";
    },
    {
      title = "bare colon";
      pattern = "/:";
    },
    {
      title = "dash in parameter";
      pattern = "/a/:id-x";
    },
    {
      title = "space in literal";
      pattern = "/a b/:id";
    },
    {
      title = "comma in literal";
      pattern = "/a,b/:id";
    },
    {
      title = "question mark in literal";
      pattern = "/a?x/:id";
    },
    {
      title = "hash in literal";
      pattern = "/a#x/:id";
    },
    {
      title = "parameter name of 33 characters";
      pattern = "/a/:xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
    },
    {
      title = "201 characters";
      pattern = "/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/:id";
    },
  ];
}
