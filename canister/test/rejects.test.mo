import Rejects "../src/Rejects";
import Store "../src/Store";

var s = Rejects.empty();
assert Rejects.total(s, "a", 0, 10) == 0;
s := Rejects.record(s, "a", 3);
s := Rejects.record(s, "a", 3);
s := Rejects.record(s, "a", 5);
s := Rejects.record(s, "a", 7);
s := Rejects.record(s, "ab", 3);

assert Rejects.total(s, "a", 0, 10) == 4;
assert Rejects.total(s, "ab", 0, 10) == 1;
assert Rejects.total(s, "unknown", 0, 10) == 0;
assert Rejects.total(s, "a", 3, 3) == 2;
assert Rejects.total(s, "a", 3, 5) == 3;
assert Rejects.total(s, "a", 4, 6) == 1;
assert Rejects.total(s, "a", 5, 7) == 2;
assert Rejects.total(s, "a", 8, 10) == 0;
assert Rejects.total(s, "a", 7, 3) == 0;

let today = 4 + Store.retentionDays;
s := Rejects.record(s, "a", today);
assert Rejects.total(s, "a", 0, 4) == 0;
assert Rejects.total(s, "a", 5, 5) == 1;
assert Rejects.total(s, "a", today, today) == 1;
assert Rejects.total(s, "ab", 3, 3) == 1;

s := Rejects.deleteSite(s, "a");
assert Rejects.total(s, "a", 0, today) == 0;
assert Rejects.total(s, "ab", 0, today) == 1;
s := Rejects.record(s, "a", today);
assert Rejects.total(s, "a", 0, today) == 1;
