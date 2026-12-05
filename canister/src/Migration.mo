import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Rollup "Rollup";
import Store "Store";
import Types "Types";

/// Previous stored shapes and their conversion to the current ones.
/// V1 predates `bounces`, V2 event visitors, V3 per-page counts, and V4 the `utm_medium`, `utm_campaign` and `ref` maps.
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

  public func emptyStoreV3() : StoreV3 = {
    sites = PureMap.empty<Text, PureMap.Map<Nat, DayV3>>();
    day = 0;
    last = PureMap.empty<Text, Int>();
    seen = PureSet.empty<Text>();
    bouncing = PureSet.empty<Text>();
  };

  public func emptyRollupsV3() : RollupV3 = {
    months = PureMap.empty<Text, PureMap.Map<Nat, DayV3>>();
    upTo = 0;
  };

  func dayV3(d : DayV2) : DayV3 = {
    d with events = PureMap.map<Text, Nat, Types.KeyCount>(
      d.events,
      func(_, n) = { views = n; sessions = 0; visitors = 0 },
    );
  };

  func daysV3(ds : PureMap.Map<Text, PureMap.Map<Nat, DayV2>>) : PureMap.Map<Text, PureMap.Map<Nat, DayV3>> {
    PureMap.map<Text, PureMap.Map<Nat, DayV2>, PureMap.Map<Nat, DayV3>>(
      ds,
      func(_, days) = PureMap.map<Nat, DayV2, DayV3>(days, func(_, d) = dayV3(d)),
    );
  };

  public func storeV3(s : StoreV2) : StoreV3 = {
    sites = daysV3(s.sites);
    day = s.day;
    last = s.last;
    seen = s.seen;
    bouncing = s.bouncing;
  };

  public func rollupsV3(r : RollupV2) : RollupV3 = {
    months = daysV3(r.months);
    upTo = r.upTo;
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

  public func emptyStoreV4() : StoreV4 = {
    sites = PureMap.empty<Text, PureMap.Map<Nat, DayV4>>();
    day = 0;
    last = PureMap.empty<Text, Int>();
    lastPath = PureMap.empty<Text, Text>();
    seen = PureSet.empty<Text>();
    bouncing = PureSet.empty<Text>();
  };

  public func emptyRollupsV4() : RollupV4 = {
    months = PureMap.empty<Text, PureMap.Map<Nat, DayV4>>();
    upTo = 0;
  };

  func dayV4(d : DayV3) : DayV4 = {
    d with pages = PureMap.empty<Text, Types.PageCount>();
  };

  func daysV4(ds : PureMap.Map<Text, PureMap.Map<Nat, DayV3>>) : PureMap.Map<Text, PureMap.Map<Nat, DayV4>> {
    PureMap.map<Text, PureMap.Map<Nat, DayV3>, PureMap.Map<Nat, DayV4>>(
      ds,
      func(_, days) = PureMap.map<Nat, DayV3, DayV4>(days, func(_, d) = dayV4(d)),
    );
  };

  /// Copies everything and adds empty `pages` maps and an empty `lastPath`.
  public func storeV4(s : StoreV3) : StoreV4 = {
    sites = daysV4(s.sites);
    day = s.day;
    last = s.last;
    lastPath = PureMap.empty<Text, Text>();
    seen = s.seen;
    bouncing = s.bouncing;
  };

  public func rollupsV4(r : RollupV3) : RollupV4 = {
    months = daysV4(r.months);
    upTo = r.upTo;
  };

  func dayV5(d : DayV4) : Types.Day = {
    d with
    utmMedium = PureMap.empty<Text, Types.KeyCount>();
    utmCampaign = PureMap.empty<Text, Types.KeyCount>();
    ref = PureMap.empty<Text, Types.KeyCount>();
  };

  func daysV5(ds : PureMap.Map<Text, PureMap.Map<Nat, DayV4>>) : PureMap.Map<Text, PureMap.Map<Nat, Types.Day>> {
    PureMap.map<Text, PureMap.Map<Nat, DayV4>, PureMap.Map<Nat, Types.Day>>(
      ds,
      func(_, days) = PureMap.map<Nat, DayV4, Types.Day>(days, func(_, d) = dayV5(d)),
    );
  };

  public func storeV5(s : StoreV4) : Store.State = {
    s with sites = daysV5(s.sites);
  };

  public func rollupsV5(r : RollupV4) : Rollup.State = {
    r with months = daysV5(r.months);
  };
}
