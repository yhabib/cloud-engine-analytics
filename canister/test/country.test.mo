import Country "../src/Country";

assert Country.none == "(none)";
assert Country.fromHeader(?"CH") == "CH";
assert Country.fromHeader(?"US") == "US";
assert Country.fromHeader(null) == "(none)";
assert Country.fromHeader(?"") == "(none)";
assert Country.fromHeader(?"ZZ") == "(none)";
assert Country.fromHeader(?"ch") == "(none)";
assert Country.fromHeader(?"CHE") == "(none)";
assert Country.fromHeader(?"C1") == "(none)";
assert Country.fromHeader(?"(none)") == "(none)";
assert Country.fromHeader(?"\u{C4}B") == "(none)"; // "ÄB"
