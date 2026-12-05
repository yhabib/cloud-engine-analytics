import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Rollup "Rollup";
import Store "Store";
import Types "Types";

/// Previous stored shapes (V1 before `bounces`, V2 before event visitors) and their conversion to the current ones.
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

  public type DayV2 = {
    total : Types.Count;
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

  public type StoreV2 = {
    sites : PureMap.Map<Text, PureMap.Map<Nat, DayV2>>;
    day : Nat;
    last : PureMap.Map<Text, Int>;
    seen : PureSet.Set<Text>;
    bouncing : PureSet.Set<Text>;
  };

  public type RollupV2 = {
    months : PureMap.Map<Text, PureMap.Map<Nat, DayV2>>;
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

  public func emptyStoreV2() : StoreV2 = {
    sites = PureMap.empty<Text, PureMap.Map<Nat, DayV2>>();
    day = 0;
    last = PureMap.empty<Text, Int>();
    seen = PureSet.empty<Text>();
    bouncing = PureSet.empty<Text>();
  };

  public func emptyRollupsV2() : RollupV2 = {
    months = PureMap.empty<Text, PureMap.Map<Nat, DayV2>>();
    upTo = 0;
  };

  func dayV2(d : DayV1) : DayV2 = {
    d with total = { d.total with bounces = 0 };
  };

  func daysV2(ds : PureMap.Map<Text, PureMap.Map<Nat, DayV1>>) : PureMap.Map<Text, PureMap.Map<Nat, DayV2>> {
    PureMap.map<Text, PureMap.Map<Nat, DayV1>, PureMap.Map<Nat, DayV2>>(
      ds,
      func(_, days) = PureMap.map<Nat, DayV1, DayV2>(days, func(_, d) = dayV2(d)),
    );
  };

  public func storeV2(s : StoreV1) : StoreV2 = {
    sites = daysV2(s.sites);
    day = s.day;
    last = s.last;
    seen = s.seen;
    bouncing = PureSet.empty<Text>();
  };

  public func rollupsV2(r : RollupV1) : RollupV2 = {
    months = daysV2(r.months);
    upTo = r.upTo;
  };

  func dayV3(d : DayV2) : Types.Day = {
    d with events = PureMap.map<Text, Nat, Types.KeyCount>(
      d.events,
      func(_, n) = { views = n; sessions = 0; visitors = 0 },
    );
  };

  func daysV3(ds : PureMap.Map<Text, PureMap.Map<Nat, DayV2>>) : PureMap.Map<Text, PureMap.Map<Nat, Types.Day>> {
    PureMap.map<Text, PureMap.Map<Nat, DayV2>, PureMap.Map<Nat, Types.Day>>(
      ds,
      func(_, days) = PureMap.map<Nat, DayV2, Types.Day>(days, func(_, d) = dayV3(d)),
    );
  };

  public func storeV3(s : StoreV2) : Store.State = {
    sites = daysV3(s.sites);
    day = s.day;
    last = s.last;
    seen = s.seen;
    bouncing = s.bouncing;
  };

  public func rollupsV3(r : RollupV2) : Rollup.State = {
    months = daysV3(r.months);
    upTo = r.upTo;
  };
}
