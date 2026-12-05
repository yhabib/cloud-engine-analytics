import { suite; test } "mo:test";
import Health "../src/Health";

suite("Health", func() {
  test("status reports ok", func() {
    assert Health.status() == "ok";
  });
});
