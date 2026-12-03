import RateLimit "../src/RateLimit";

assert RateLimit.minuteOf(0) == 0;
assert RateLimit.minuteOf(59_999_999_999) == 0;
assert RateLimit.minuteOf(60_000_000_000) == 1;
assert RateLimit.minuteOf(-5) == 0;

let e = RateLimit.empty();
assert e.minute == 0;
assert RateLimit.count(e, "a") == 0;
assert RateLimit.count(e, "") == 0;

let w = RateLimit.increment(RateLimit.increment(e, "a"), "a");
assert RateLimit.count(w, "a") == 2;
assert RateLimit.count(w, "b") == 0;

let same = RateLimit.roll(w, 0);
assert same.minute == 0;
assert RateLimit.count(same, "a") == 2;

let later = RateLimit.roll(RateLimit.roll(w, 5), 7);
assert later.minute == 7;
assert RateLimit.count(later, "a") == 0;

let w9 = RateLimit.roll(w, 9);
let earlier = RateLimit.roll(RateLimit.increment(w9, "a"), 3);
assert earlier.minute == 3;
assert RateLimit.count(earlier, "a") == 0;
