import { suite; test; expect } "mo:test";
import PureMap "mo:core/pure/Map";
import PureSet "mo:core/pure/Set";
import Text "mo:core/Text";
import Migration "../src/Migration";

suite(
  "migration",
  func() {
    test(
      "empty legacy input gives the empty record",
      func() {
        let old = {
          store = {
            sites = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV1>>();
            day = 0;
            last = PureMap.empty<Text, Int>();
            seen = PureSet.empty<Text>();
          };
          rollups = { months = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV1>>(); upTo = 0 };
          days = {
            sites = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV2>>();
            day = 0;
            last = PureMap.empty<Text, Int>();
            seen = PureSet.empty<Text>();
            bouncing = PureSet.empty<Text>();
          };
          months = { months = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV2>>(); upTo = 0 };
          dayState = {
            sites = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV3>>();
            day = 0;
            last = PureMap.empty<Text, Int>();
            seen = PureSet.empty<Text>();
            bouncing = PureSet.empty<Text>();
          };
          monthState = { months = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV3>>(); upTo = 0 };
          dayStateV4 = {
            sites = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV4>>();
            day = 0;
            last = PureMap.empty<Text, Int>();
            lastPath = PureMap.empty<Text, Text>();
            seen = PureSet.empty<Text>();
            bouncing = PureSet.empty<Text>();
          };
          monthStateV4 = { months = PureMap.empty<Text, PureMap.Map<Nat, Migration.DayV4>>(); upTo = 0 };
          visitorLimitPerMinute = 30;
          siteLimitPerMinute = 3000;
        };
        let out : {} = Migration.run(old);
        expect.bool(out == {}).equal(true);
      },
    );
  },
);
