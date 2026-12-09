import { suite; test } "mo:test";
import Event "../src/Event";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import Fixtures "fixtures/revenue";

let site = { id = "shop"; origins = ["https://example.com"] };

suite("Revenue beacon fixtures", func() {
  test("there are at least ten fixture examples", func() {
    assert Fixtures.examples.size() >= 10;
  });

  for (ex in Fixtures.examples.vals()) {
    test(ex.title, func() {
      switch (Event.parseWithValue(Text.encodeUtf8(ex.body), site)) {
        case (?event) {
          let got = switch (event.revenue) {
            case (?r) Nat.toText(r.amount) # " " # r.currency;
            case null "";
          };
          assert got == ex.parsed;
        };
        case null assert false;
      };
    });
  };
});
