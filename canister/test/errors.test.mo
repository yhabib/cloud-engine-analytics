import Errors "../src/Errors";
import Debug "mo:core/Debug";
import Fixtures "fixtures/errors";

let constants : [(Text, Text)] = [
  ("notAuthorized", Errors.notAuthorized),
  ("onlyController", Errors.onlyController),
  ("notAnOwner", Errors.notAnOwner),
  ("unknownSite", Errors.unknownSite),
  ("invalidRange", Errors.invalidRange),
  ("invalidFilter", Errors.invalidFilter),
  ("rangeTooLarge", Errors.rangeTooLarge),
  ("invalidViewer", Errors.invalidViewer),
  ("invalidPathPattern", Errors.invalidPathPattern),
  ("tooManyPathPatterns", Errors.tooManyPathPatterns),
  ("invalidTimeZone", Errors.invalidTimeZone),
  ("invalidOffsets", Errors.invalidOffsets),
  ("unknownFunnel", Errors.unknownFunnel),
  ("invalidSetupCode", Errors.invalidSetupCode),
  ("invalidInvite", Errors.invalidInvite),
  ("tooManyInvites", Errors.tooManyInvites),
];

assert Fixtures.examples.size() == constants.size();

for (ex in Fixtures.examples.vals()) {
  Debug.print(ex.title);
  var matches = 0;
  for ((name, text) in constants.vals()) {
    if (name == ex.title) {
      matches += 1;
      assert ex.text == text;
    };
  };
  assert matches == 1;
  assert ex.text != "";
  assert ex.methods != "";
};

for ((name, _) in constants.vals()) {
  var count = 0;
  for (ex in Fixtures.examples.vals()) {
    if (ex.title == name) count += 1;
  };
  assert count == 1;
};
