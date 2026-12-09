import { suite; test } "mo:test";
import Event "../src/Event";
import Iter "mo:core/Iter";
import Runtime "mo:core/Runtime";
import Text "mo:core/Text";
import Fixtures "fixtures/props";

let site = { id = "shop"; origins = ["https://example.com"] };

func expectedProps(parsed : Text) : [(Text, Text)] {
  if (parsed == "") return [];
  Iter.toArray(
    Iter.map<Text, (Text, Text)>(Text.split(parsed, #char '|'), func(entry) {
      let parts = Text.split(entry, #char '=');
      let ?name = parts.next() else Runtime.trap("missing property name in fixture");
      let value = Text.join(parts, "=");
      assert name != "" and value != "";
      (name, value);
    })
  );
};

suite("Property beacon fixtures", func() {
  test("there are at least eight fixture examples", func() {
    assert Fixtures.examples.size() >= 8;
  });

  for (ex in Fixtures.examples.vals()) {
    test(ex.title, func() {
      switch (Event.parseWithValue(Text.encodeUtf8(ex.body), site)) {
        case (?event) assert event.props == expectedProps(ex.parsed);
        case null assert false;
      };
    });
  };
});
