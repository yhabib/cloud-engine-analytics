import PathPatterns "../src/PathPatterns";
import Debug "mo:core/Debug";
import Iter "mo:core/Iter";
import Text "mo:core/Text";
import Fixtures "fixtures/path-patterns";

for (m in Fixtures.matches.vals()) {
  Debug.print(m.title);
  let list = Iter.toArray(Text.split(m.patterns, #char ' '));
  for (p in list.vals()) { assert PathPatterns.isValid(p) };
  assert PathPatterns.apply(list, m.path) == m.grouped;
};

for (i in Fixtures.invalid.vals()) {
  Debug.print(i.title);
  assert PathPatterns.isValid(i.pattern) == false;
};
