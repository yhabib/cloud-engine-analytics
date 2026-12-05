import Fixtures "fixtures/path-patterns";

assert Fixtures.matches.size() >= 10;
assert Fixtures.invalid.size() >= 14;
for (m in Fixtures.matches.vals()) { assert m.title != "" };
for (i in Fixtures.invalid.vals()) { assert i.title != "" };
