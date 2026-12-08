import { suite; test } "mo:test";
import PureSet "mo:core/pure/Set";
import Text "mo:core/Text";
import Fixtures "fixtures/engagement";

suite("Engagement fixtures", func() {
  test("there are at least ten fixture examples", func() {
    assert Fixtures.examples.size() >= 10;
  });

  test("fixture titles are unique", func() {
    var titles = PureSet.empty<Text>();
    for (example in Fixtures.examples.vals()) {
      assert not PureSet.contains(titles, Text.compare, example.title);
      titles := PureSet.add(titles, Text.compare, example.title);
    };
  });

  for (example in Fixtures.examples.vals()) {
    test(example.title, func() {
      if (example.valid) {
        assert example.sentPath != "";
        assert example.path != "";
        assert Text.startsWith(example.body, #text "n=engagement&");
      } else {
        assert example.sentPath == "";
        assert example.path == "";
      };
    });
  };
});
