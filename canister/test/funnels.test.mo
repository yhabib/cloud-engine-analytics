import Funnels "../src/Funnels";
import Types "../src/Types";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";

func rep(c : Text, n : Nat) : Text { Text.join(Array.tabulate<Text>(n, func _ { c }).vals(), "") };
func steps(n : Nat) : [Types.FunnelStep] { Array.tabulate<Types.FunnelStep>(n, func i { #event("e" # Nat.toText(i)) }) };
func funnel(name : Text) : Types.Funnel { { name; steps = steps(2) } };
func withSteps(n : Nat) : Types.Funnel { { name = "f"; steps = steps(n) } };
func err(fs : [Types.Funnel]) : Text { switch (Funnels.validate(fs)) { case (#err m) m; case (#ok) "" } };
func isOk(fs : [Types.Funnel]) : Bool { Funnels.validate(fs) == #ok };

assert Funnels.maxFunnels == 10;
assert Funnels.minSteps == 2;
assert Funnels.maxSteps == 8;

// count
assert isOk([]);
assert isOk(Array.tabulate<Types.Funnel>(10, func i { funnel("f" # Nat.toText(i)) }));
assert err(Array.tabulate<Types.Funnel>(11, func i { funnel("f" # Nat.toText(i)) })) == "too many funnels";

// steps
assert err([withSteps(0)]) == "invalid funnel steps: f";
assert err([withSteps(1)]) == "invalid funnel steps: f";
assert isOk([withSteps(2)]);
assert isOk([withSteps(8)]);
assert err([withSteps(9)]) == "invalid funnel steps: f";

// name length in characters
assert err([funnel("")]) == "invalid funnel name: ";
assert isOk([funnel("a")]);
assert isOk([funnel(rep("a", 64))]);
assert err([funnel(rep("a", 65))]) == "invalid funnel name: " # rep("a", 65);
assert isOk([funnel(rep("é", 64))]);
assert isOk([funnel(rep("€", 32) # rep("😀", 32))]);
assert err([funnel(rep("é", 65))]) == "invalid funnel name: " # rep("é", 65);

// duplicates are case-sensitive
assert err([funnel("a"), funnel("b"), funnel("a")]) == "duplicate funnel name: a";
assert isOk([funnel("a"), funnel("A")]);

// order of the checks: count, then funnel by funnel (name, duplicate, steps)
let many = Array.tabulate<Types.Funnel>(11, func _ { { name = ""; steps = [] } });
assert err(many) == "too many funnels";
assert err([{ name = ""; steps = [] }]) == "invalid funnel name: ";
assert err([funnel("a"), { name = "a"; steps = [] }]) == "duplicate funnel name: a";
assert err([{ name = "a"; steps = [] }, { name = ""; steps = steps(2) }]) == "invalid funnel steps: a";
assert err([funnel("a"), { name = ""; steps = steps(2) }, { name = "b"; steps = [] }]) == "invalid funnel name: ";

// steps are stored as given
let odd : Types.Funnel = { name = "x"; steps = [#path "/a*b", #event "*"] };
assert isOk([odd]);

// state
var s = Funnels.empty();
assert Funnels.get(s, "a") == [];
s := Funnels.set(s, "a", [funnel("one"), odd]);
assert Funnels.get(s, "a") == [funnel("one"), odd];
assert Funnels.get(s, "b") == [];
assert Funnels.find(s, "a", "x") == ?odd;
assert Funnels.find(s, "a", "X") == null;
assert Funnels.find(s, "b", "x") == null;
s := Funnels.set(s, "b", [funnel("two")]);
s := Funnels.set(s, "a", []);
assert Funnels.get(s, "a") == [];
assert Funnels.find(s, "a", "one") == null;
assert Funnels.get(s, "b") == [funnel("two")];
s := Funnels.deleteSite(s, "b");
assert Funnels.get(s, "b") == [];
assert s == Funnels.empty();
