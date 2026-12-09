import PureMap "mo:core/pure/Map";
import Text "mo:core/Text";
import Countries "Countries";
import Durations "Durations";
import HitProps "HitProps";
import HitRevenue "HitRevenue";
import Hits "Hits";
import Live "Live";
import SiteDays "SiteDays";
import Store "Store";
import Types "Types";
import Visitor "Visitor";

/// The reset of one site at its local midnight (or when its zone changes): its salt, session
/// state, live visitors and raw-hit visitor numbers go; the side lists of the dropped raw-hit blocks go too. Pure; no other site is touched.
module {
  public type State = {
    days : Store.State;
    countries : Countries.State;
    live : Live.State;
    hits : Hits.State;
    hitProps : HitProps.State;
    hitRevenue : HitRevenue.State;
    durations : Durations.State;
    salts : PureMap.Map<Text, Visitor.Salt>;
  };

  /// Resets `site` for its day `today`.
  public func run(s : State, site : Text, today : Nat) : State {
    let hits = Hits.resetSite(s.hits, site, today);
    {
      days = Store.resetSite(s.days, site, today);
      countries = Countries.pruneSite(s.countries, site, today);
      live = Live.deleteSite(s.live, site);
      hits;
      // The side lists go with their block: dropped with it, frozen with it.
      hitProps = HitProps.retainSite(s.hitProps, site, func(d) = Hits.hasBlock(hits, site, d), today);
      hitRevenue = HitRevenue.retainSite(s.hitRevenue, site, func(d) = Hits.hasBlock(hits, site, d), today);
      durations = Durations.pruneSite(s.durations, site, today);
      salts = PureMap.remove(s.salts, Text.compare, site);
    };
  };

  /// Advances the day of `site` and resets it when a local midnight has passed.
  public func step(s : State, days : SiteDays.State, site : Text, offsets : [Types.ZoneOffset], nowNs : Int, floor : Nat) : (State, SiteDays.State, SiteDays.Entry) {
    let (nextDays, reset) = SiteDays.advance(days, site, offsets, nowNs, floor);
    let entry = SiteDays.current(nextDays, site, offsets, nowNs, floor);
    (if reset run(s, site, entry.day) else s, nextDays, entry);
  };
}
