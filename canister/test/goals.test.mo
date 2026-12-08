import Goals "../src/Goals";
import Types "../src/Types";
import Array "mo:core/Array";
import Nat "mo:core/Nat";
import Text "mo:core/Text";

func rep(c : Text, n : Nat) : Text { Text.join(Array.tabulate<Text>(n, func _ { c }).vals(), "") };
func goal(name : Text) : Types.Goal { { name; kind = #event "e"; currency = null } };
func withCurrency(c : ?Text) : Types.Goal { { name = "a"; kind = #path "/x*"; currency = c } };
func err(gs : [Types.Goal]) : Text { switch (Goals.validate(gs)) { case (#err m) m; case (#ok) "" } };
func isOk(gs : [Types.Goal]) : Bool { Goals.validate(gs) == #ok };

assert Goals.maxGoals == 20;

// count
assert isOk([]);
assert isOk(Array.tabulate<Types.Goal>(20, func i { goal("g" # Nat.toText(i)) }));
assert err(Array.tabulate<Types.Goal>(21, func i { goal("g" # Nat.toText(i)) })) == "too many goals";

// name length in characters
assert err([goal("")]) == "invalid goal name: ";
assert isOk([goal("a")]);
assert isOk([goal(rep("a", 64))]);
assert err([goal(rep("a", 65))]) == "invalid goal name: " # rep("a", 65);
assert isOk([goal(rep("é", 64))]); // 128 bytes, 64 characters
assert isOk([goal(rep("€", 32) # rep("😀", 32))]);
assert err([goal(rep("é", 65))]) == "invalid goal name: " # rep("é", 65);

// duplicates are case-sensitive
assert err([goal("a"), goal("b"), goal("a")]) == "duplicate goal name: a";
assert isOk([goal("a"), goal("A")]);

// currency
assert isOk([withCurrency(null)]);
assert isOk([withCurrency(?"USD")]);
assert err([withCurrency(?"usd")]) == "invalid goal currency: usd";
assert err([withCurrency(?"US")]) == "invalid goal currency: US";
assert err([withCurrency(?"USDX")]) == "invalid goal currency: USDX";
assert err([withCurrency(?"U1D")]) == "invalid goal currency: U1D";
assert err([withCurrency(?"")]) == "invalid goal currency: ";

// order of the checks: count first, then goal by goal (name, duplicate, currency)
let many = Array.tabulate<Types.Goal>(21, func _ { goal("") });
assert err(many) == "too many goals";
assert err([goal("a"), { name = ""; kind = #event "e"; currency = ?"x" }]) == "invalid goal name: ";
assert err([goal("a"), { name = "a"; kind = #event "e"; currency = ?"x" }]) == "duplicate goal name: a";
assert err([{ name = "a"; kind = #event "e"; currency = ?"x" }, goal("")]) == "invalid goal currency: x";

// get, set, deleteSite
let s0 = Goals.empty();
assert Goals.get(s0, "x") == [];
let list = [goal("b"), goal("a")];
let s1 = Goals.set(s0, "x", list);
assert Goals.get(s1, "x") == list;
assert Goals.get(s1, "y") == [];
let s2 = Goals.set(s1, "x", [goal("c")]);
assert Goals.get(s2, "x") == [goal("c")];
assert Goals.get(Goals.set(s2, "x", []), "x") == [];
assert Goals.get(Goals.deleteSite(s1, "x"), "x") == [];
assert Goals.get(Goals.deleteSite(s1, "y"), "x") == list;
