import { suite; test } "mo:test";
import Health "../src/Health";
import Version "../src/Version";

suite("Health", func() {
  test("status reports ok", func() {
    assert Health.status() == "ok";
  });

  test("version is the generated version and not empty", func() {
    assert Health.version() == Version.version;
    assert Health.version() != "";
  });

  test("resources refuses a non-owner", func() {
    assert Health.resources(false, 5, 3, 7) == null;
  });

  test("resources returns the three values to an owner", func() {
    assert Health.resources(true, 5, 3, 7) == ?{ cycles = 5; stableMemoryBytes = 196608; memoryBytes = 7 };
  });

  test("zero stable pages give zero bytes", func() {
    assert Health.resources(true, 1, 0, 2) == ?{ cycles = 1; stableMemoryBytes = 0; memoryBytes = 2 };
  });
});
