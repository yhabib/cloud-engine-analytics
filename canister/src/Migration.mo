import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Runtime "mo:core/Runtime";
import Types "Types";

/// One-time migration that drops the legacy stable vars and the 2 stable rate limits.
/// It ships in exactly one production deploy; a follow-up change removes this module.
/// The types are the shapes in `stable/before.most`, as `run` needs them for its input.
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

  public type DayV3 = {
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

  public type StoreV3 = {
    sites : PureMap.Map<Text, PureMap.Map<Nat, DayV3>>;
    day : Nat;
    last : PureMap.Map<Text, Int>;
    seen : PureSet.Set<Text>;
    bouncing : PureSet.Set<Text>;
  };

  public type RollupV3 = {
    months : PureMap.Map<Text, PureMap.Map<Nat, DayV3>>;
    upTo : Nat;
  };

  public type DayV4 = {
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

  public type StoreV4 = {
    sites : PureMap.Map<Text, PureMap.Map<Nat, DayV4>>;
    day : Nat;
    last : PureMap.Map<Text, Int>;
    lastPath : PureMap.Map<Text, Text>;
    seen : PureSet.Set<Text>;
    bouncing : PureSet.Set<Text>;
  };

  public type RollupV4 = {
    months : PureMap.Map<Text, PureMap.Map<Nat, DayV4>>;
    upTo : Nat;
  };

  type Legacy = {
    store : StoreV1;
    rollups : RollupV1;
    days : StoreV2;
    months : RollupV2;
    dayState : StoreV3;
    monthState : RollupV3;
    dayStateV4 : StoreV4;
    monthStateV4 : RollupV4;
    visitorLimitPerMinute : Nat;
    siteLimitPerMinute : Nat;
  };

  /// Drops all legacy vars. `postupgrade` has emptied them on every upgrade, so production holds no data in them;
  /// if one still does, trap so that the upgrade rolls back and keeps the data.
  public func run(old : Legacy) : {} {
    let hasData = PureMap.size(old.store.sites) > 0 or PureMap.size(old.rollups.months) > 0 or PureMap.size(old.days.sites) > 0 or PureMap.size(old.months.months) > 0 or PureMap.size(old.dayState.sites) > 0 or PureMap.size(old.monthState.months) > 0 or PureMap.size(old.dayStateV4.sites) > 0 or PureMap.size(old.monthStateV4.months) > 0;
    if hasData {
      Runtime.trap("migration: a legacy stable var still holds data; refusing to drop it");
    };
    {};
  };
};
