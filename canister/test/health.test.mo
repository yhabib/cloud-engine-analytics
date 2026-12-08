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
    assert Health.resources(false, 5, 3, 7, 0) == null;
  });

  test("resources returns the values to an owner", func() {
    assert Health.resources(true, 5, 3, 7, 0) == ?{ cycles = 5; stableMemoryBytes = 196608; memoryBytes = 7; memoryLimitBytes = ?3221225472; lowMemory = ?false };
  });

  test("zero stable pages give zero bytes", func() {
    assert Health.resources(true, 1, 0, 2, 0) == ?{ cycles = 1; stableMemoryBytes = 0; memoryBytes = 2; memoryLimitBytes = ?3221225472; lowMemory = ?false };
  });

  test("resources reports lowMemory when the heap is near the limit", func() {
    let low = Health.resources(true, 0, 0, 0, Health.memoryLimitBytes - Health.memoryReserveBytes);
    assert (switch (low) { case (?r) r.lowMemory == ?true; case null false });
  });

  test("lowMemory is false below the boundary", func() {
    assert not Health.lowMemory(699, 1000, 300);
  });

  test("lowMemory is true at the boundary", func() {
    assert Health.lowMemory(700, 1000, 300);
  });

  test("lowMemory is true above the boundary", func() {
    assert Health.lowMemory(701, 1000, 300);
  });
});
