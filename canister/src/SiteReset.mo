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

  /// Resets `site` for its day `today`: `start` and `tidy`.
  public func run(s : State, site : Text, today : Nat) : State = tidy(start(s, site), site, today);

  /// The part of the reset that a new day needs: the salt, the session state, the live visitors and
  /// the visitor numbers of `site` go. It removes one entry of each map of sites, so its cost does
  /// not depend on the visitors or the days of any site.
  public func start(s : State, site : Text) : State {
    {
      s with
      days = Store.dropSession(s.days, site);
      live = Live.deleteSite(s.live, site);
      hits = Hits.dropNumbers(s.hits, site);
      salts = PureMap.remove(s.salts, Text.compare, site);
    };
  };

  /// The rest of the reset: drops the days of `site` past the retention and freezes the raw-hit
  /// buffers of the days before `today`. It can run at any time of the day, and again. A new day
  /// can take page views before it runs.
  public func tidy(s : State, site : Text, today : Nat) : State {
    let hits = Hits.pruneSite(s.hits, site, today);
    {
      s with
      days = Store.pruneSite(s.days, site, today);
      countries = Countries.pruneSite(s.countries, site, today);
      hits;
      // The side lists go with their block: dropped with it, frozen with it.
      hitProps = HitProps.retainSite(s.hitProps, site, func(d) = Hits.hasBlock(hits, site, d), today);
      hitRevenue = HitRevenue.retainSite(s.hitRevenue, site, func(d) = Hits.hasBlock(hits, site, d), today);
      durations = Durations.pruneSite(s.durations, site, today);
    };
  };

  /// Drops the salt, the session state and the visitor numbers of each site for which `exists` is false.
  /// The reset of a site cannot reach them when the site is gone.
  public func dropOrphans(s : State, exists : Text -> Bool) : State {
    func keep<V>(m : PureMap.Map<Text, V>) : PureMap.Map<Text, V> = PureMap.filter<Text, V>(m, Text.compare, func(site, _) = exists(site));
    {
      s with
      days = { s.days with sessions = keep(s.days.sessions) };
      hits = { s.hits with visitors = keep(s.hits.visitors) };
      salts = keep(s.salts);
    };
  };

  /// Advances the day of `site` and runs `start` when a local midnight has passed. `tidy` is left to
  /// the caller.
  public func step(s : State, days : SiteDays.State, site : Text, offsets : [Types.ZoneOffset], nowNs : Int, floor : Nat) : (State, SiteDays.State, SiteDays.Entry) {
    let (nextDays, reset) = SiteDays.advance(days, site, offsets, nowNs, floor);
    let entry = SiteDays.current(nextDays, site, offsets, nowNs, floor);
    (if reset start(s, site) else s, nextDays, entry);
  };
}
