import { suite; test } "mo:test";
import RateLimit "../src/RateLimit";

suite("RateLimit", func() {
  test("minuteOf maps nanoseconds to whole minutes and clamps negatives to 0", func() {
    assert RateLimit.minuteOf(0) == 0;
    assert RateLimit.minuteOf(59_999_999_999) == 0;
    assert RateLimit.minuteOf(60_000_000_000) == 1;
    assert RateLimit.minuteOf(-5) == 0;
  });

  test("an empty window counts nothing for any key", func() {
    let e = RateLimit.empty();
    assert e.minute == 0;
    assert RateLimit.count(e, "a") == 0;
    assert RateLimit.count(e, "") == 0;
  });

  test("increment counts per key", func() {
    let e = RateLimit.empty();
    let w = RateLimit.increment(RateLimit.increment(e, "a"), "a");
    assert RateLimit.count(w, "a") == 2;
    assert RateLimit.count(w, "b") == 0;
  });

  test("rolling to the same minute keeps the counts", func() {
    let e = RateLimit.empty();
    let w = RateLimit.increment(RateLimit.increment(e, "a"), "a");
    let same = RateLimit.roll(w, 0);
    assert same.minute == 0;
    assert RateLimit.count(same, "a") == 2;
  });

  test("rolling to a later minute clears the counts", func() {
    let e = RateLimit.empty();
    let w = RateLimit.increment(RateLimit.increment(e, "a"), "a");
    let later = RateLimit.roll(RateLimit.roll(w, 5), 7);
    assert later.minute == 7;
    assert RateLimit.count(later, "a") == 0;
  });

  test("rolling to an earlier minute clears the counts", func() {
    let e = RateLimit.empty();
    let w = RateLimit.increment(RateLimit.increment(e, "a"), "a");
    let w9 = RateLimit.roll(w, 9);
    let earlier = RateLimit.roll(RateLimit.increment(w9, "a"), 3);
    assert earlier.minute == 3;
    assert RateLimit.count(earlier, "a") == 0;
  });
});
