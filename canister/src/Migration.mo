import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Rollup "Rollup";
import Store "Store";
import Types "Types";

/// Stable state written by the canister before the cleanup.
module {
  type Count = { views : Nat; sessions : Nat; visitors : Nat };

  type DayV1 = {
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

  type StoreV1 = {
    sites : PureMap.Map<Text, PureMap.Map<Nat, DayV1>>;
    day : Nat;
    last : PureMap.Map<Text, Int>;
    seen : PureSet.Set<Text>;
  };

  type RollupV1 = {
    months : PureMap.Map<Text, PureMap.Map<Nat, DayV1>>;
    upTo : Nat;
  };

  type DayV2 = {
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

  type StoreV2 = {
    sites : PureMap.Map<Text, PureMap.Map<Nat, DayV2>>;
    day : Nat;
    last : PureMap.Map<Text, Int>;
    seen : PureSet.Set<Text>;
    bouncing : PureSet.Set<Text>;
  };

  type RollupV2 = {
    months : PureMap.Map<Text, PureMap.Map<Nat, DayV2>>;
    upTo : Nat;
  };

  type DayV3 = {
    total : Types.Count;
    path : PureMap.Map<Text, Types.KeyCount>;
    referrer : PureMap.Map<Text, Types.KeyCount>;
    utmSource : PureMap.Map<Text, Types.KeyCount>;
    device : PureMap.Map<Text, Types.KeyCount>;
    browser : PureMap.Map<Text, Types.KeyCount>;
    os : PureMap.Map<Text, Types.KeyCount>;
    language : PureMap.Map<Text, Types.KeyCount>;
    timeZone : PureMap.Map<Text, Types.KeyCount>;
    events : PureMap.Map<Text, Types.KeyCount>;
  };

  type StoreV3 = {
    sites : PureMap.Map<Text, PureMap.Map<Nat, DayV3>>;
    day : Nat;
    last : PureMap.Map<Text, Int>;
    seen : PureSet.Set<Text>;
    bouncing : PureSet.Set<Text>;
  };

  type RollupV3 = {
    months : PureMap.Map<Text, PureMap.Map<Nat, DayV3>>;
    upTo : Nat;
  };

  type DayV4 = {
    total : Types.Count;
    path : PureMap.Map<Text, Types.KeyCount>;
    referrer : PureMap.Map<Text, Types.KeyCount>;
    utmSource : PureMap.Map<Text, Types.KeyCount>;
    device : PureMap.Map<Text, Types.KeyCount>;
    browser : PureMap.Map<Text, Types.KeyCount>;
    os : PureMap.Map<Text, Types.KeyCount>;
    language : PureMap.Map<Text, Types.KeyCount>;
    timeZone : PureMap.Map<Text, Types.KeyCount>;
    events : PureMap.Map<Text, Types.KeyCount>;
    pages : PureMap.Map<Text, Types.PageCount>;
  };

  type StoreV4 = {
    sites : PureMap.Map<Text, PureMap.Map<Nat, DayV4>>;
    day : Nat;
    last : PureMap.Map<Text, Int>;
    lastPath : PureMap.Map<Text, Text>;
    seen : PureSet.Set<Text>;
    bouncing : PureSet.Set<Text>;
  };

  type RollupV4 = {
    months : PureMap.Map<Text, PureMap.Map<Nat, DayV4>>;
    upTo : Nat;
  };

  public type Before = {
    store : StoreV1;
    rollups : RollupV1;
    days : StoreV2;
    months : RollupV2;
    dayState : StoreV3;
    monthState : RollupV3;
    dayStateV4 : StoreV4;
    monthStateV4 : RollupV4;
    dayStateV5 : Store.State;
    monthStateV5 : Rollup.State;
    siteLimitPerMinute : Nat;
    visitorLimitPerMinute : Nat;
  };

  public func run(before : Before) : { dayState : Store.State; monthState : Rollup.State } = {
    dayState = before.dayStateV5;
    monthState = before.monthStateV5;
  };
}
