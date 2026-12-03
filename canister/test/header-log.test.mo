import HeaderLog "../src/HeaderLog";

let empty : [HeaderLog.Entry] = [];

// one item after adding to an empty log
let one = HeaderLog.add(empty, [("a", "b")]);
assert one.size() == 1;
assert one[0] == [("a", "b")];

// newest first
let two = HeaderLog.add(one, [("c", "d")]);
assert two.size() == 2;
assert two[0] == [("c", "d")];
assert two[1] == [("a", "b")];

// capacity
assert HeaderLog.capacity == 20;
var log : [HeaderLog.Entry] = [];
var n = 1;
while (n <= 25) {
  log := HeaderLog.add(log, [("n", debug_show n)]);
  n += 1;
};
assert log.size() == 20;
assert log[0] == [("n", "25")];
assert log[19] == [("n", "6")];

// empty entry
let e = HeaderLog.add(empty, []);
assert e.size() == 1;
assert e[0].size() == 0;

// case and order preserved
let h : HeaderLog.Entry = [("X-B", "Val"), ("a", "B"), ("X-B", "val")];
let c = HeaderLog.add(empty, h);
assert c[0] == h;
assert c[0][0] == ("X-B", "Val");
assert c[0][1] == ("a", "B");
assert c[0][2] == ("X-B", "val");
