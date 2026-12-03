import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Rollup "Rollup";
import Store "Store";
import Types "Types";

/// The stored shapes before `bounces`, and their conversion to the current ones.
module {
  public type Count = { views : Nat; sessions : Nat; visitors : Nat };

  public type DayV1 = {
    total : Count;
    path : PureMap.Map<Text, Types.KeyCount>;
    referrer : PureMap.Map<Text, Types.KeyCount>;
    utmSource : PureMap.Map<Text, Types.KeyCount>;
    device : PureMap.Map<Text, Types.KeyCount>;
    browser : PureMap.Map<Text, Types.KeyCount>;
    os : PureMap.Map<Text, Types.KeyCount>;
    language : PureMap.Map<Text, Types.KeyCount>;
    timeZone : PureMap.Map<Text, Types.KeyCount>;
    events : PureMap.Map<Text, Nat>;
  };

  public type StoreV1 = {
    sites : PureMap.Map<Text, PureMap.Map<Nat, DayV1>>;
    day : Nat;
    last : PureMap.Map<Text, Int>;
    seen : PureSet.Set<Text>;
  };

  public type RollupV1 = {
    months : PureMap.Map<Text, PureMap.Map<Nat, DayV1>>;
    upTo : Nat;
  };

  public func emptyStore() : StoreV1 = {
    sites = PureMap.empty<Text, PureMap.Map<Nat, DayV1>>();
    day = 0;
    last = PureMap.empty<Text, Int>();
    seen = PureSet.empty<Text>();
  };

  public func emptyRollups() : RollupV1 = {
    months = PureMap.empty<Text, PureMap.Map<Nat, DayV1>>();
    upTo = 0;
  };

  func newDay(d : DayV1) : Types.Day = {
    d with total = { d.total with bounces = 0 };
  };

  func newDays(ds : PureMap.Map<Text, PureMap.Map<Nat, DayV1>>) : PureMap.Map<Text, PureMap.Map<Nat, Types.Day>> {
    PureMap.map<Text, PureMap.Map<Nat, DayV1>, PureMap.Map<Nat, Types.Day>>(
      ds,
      func(_, days) = PureMap.map<Nat, DayV1, Types.Day>(days, func(_, d) = newDay(d)),
    );
  };

  public func store(s : StoreV1) : Store.State = {
    sites = newDays(s.sites);
    day = s.day;
    last = s.last;
    seen = s.seen;
    bouncing = PureSet.empty<Text>();
  };

  public func rollups(r : RollupV1) : Rollup.State = {
    months = newDays(r.months);
    upTo = r.upTo;
  };
}
