import { suite; test } "mo:test";
import Event "../src/Event";
import Iter "mo:core/Iter";
import Text "mo:core/Text";
import Fixtures "fixtures/props";

let site = { id = "shop"; origins = ["https://example.com"] };

suite("Property beacon fixtures", func() {
  test("there are at least eight fixture examples", func() {
    assert Fixtures.examples.size() >= 8;
  });

  for (ex in Fixtures.examples.vals()) {
    test(ex.title, func() {
      switch (Event.parseWithValue(Text.encodeUtf8(ex.body), site)) {
        case (?event) {
          let props = Iter.map<(Text, Text), Text>(event.props.vals(), func((name, value)) { name # "=" # value });
          assert Text.join(props, "|") == ex.parsed;
        };
        case null assert false;
      };
    });
  };
});
