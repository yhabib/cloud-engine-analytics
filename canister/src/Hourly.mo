import Array "mo:core/Array";
import Int "mo:core/Int";
import Iter "mo:core/Iter";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import PureMap "mo:core/pure/Map";
import Store "Store";
import Types "Types";

/// Totals per site and UTC hour for the last 192 hours (8 days). Only counts, no visitor
/// hashes. The hour number is the Unix time in hours.
module {
  /// Hours kept: an hour h is kept only while h + keptHours > the current hour.
  public let keptHours : Nat = 192;

  let hourNs : Int = 3_600_000_000_000;

  type Hours = PureMap.Map<Nat, Types.Count>;

  /// site -> hour number -> counts
  public type State = PureMap.Map<Text, Hours>;

  public func empty() : State = PureMap.empty<Text, Hours>();

  /// The hour number of a time in nanoseconds.
  public func hourOf(ns : Int) : Nat = Int.abs(ns / hourNs);

  let zero : Types.Count = { views = 0; sessions = 0; visitors = 0; bounces = 0 };

  func keep(h : Nat, nowHour : Nat) : Bool = h + keptHours > nowHour;

  func add(c : Types.Count, views : Nat, sessions : Nat, visitors : Nat, bounces : Nat) : Types.Count = {
    views = c.views + views;
    sessions = c.sessions + sessions;
    visitors = c.visitors + visitors;
    bounces = c.bounces + bounces;
  };

  /// Records what `Store.recordCounted` counted for one hit of `site` at `nowNs`, and drops the
  /// hours of that site that are no longer kept. A hit that counted no view changes nothing.
  public func record(s : State, site : Text, nowNs : Int, counted : Store.Counted) : State {
    if (counted.views == 0) return s;
    let nowHour = hourOf(nowNs);
    let old = switch (PureMap.get(s, Text.compare, site)) { case (?m) m; case null PureMap.empty<Nat, Types.Count>() };
    var hs = PureMap.filter<Nat, Types.Count>(old, Nat.compare, func(h, _) = keep(h, nowHour));
    let c = switch (PureMap.get(hs, Nat.compare, nowHour)) { case (?c) c; case null zero };
    hs := PureMap.add(hs, Nat.compare, nowHour, add(c, counted.views, counted.sessions, counted.visitors, if (counted.bounceAdded) 1 else 0));
    switch (counted.bounceRemovedFrom) {
      case null {};
      case (?startNs) {
        let sh = hourOf(startNs);
        switch (PureMap.get(hs, Nat.compare, sh)) {
          case (?b) if (b.bounces > 0) {
            hs := PureMap.add(hs, Nat.compare, sh, { b with bounces = Nat.sub(b.bounces, 1) });
          };
          case _ {};
        };
      };
    };
    PureMap.add(s, Text.compare, site, hs);
  };

  /// Stored hours of `site` in [fromHour, toHour] that are still kept at `nowHour`, ascending.
  public func rows(s : State, site : Text, fromHour : Nat, toHour : Nat, nowHour : Nat) : [Types.HourRow] {
    if (fromHour > toHour) return [];
    switch (PureMap.get(s, Text.compare, site)) {
      case null [];
      case (?hs) {
        let it = Iter.filter(PureMap.entries(hs), func((h, _) : (Nat, Types.Count)) : Bool = h >= fromHour and h <= toHour and keep(h, nowHour));
        Iter.toArray(Iter.map(it, func((h, c) : (Nat, Types.Count)) : Types.HourRow = { hour = h; views = c.views; sessions = c.sessions; visitors = c.visitors; bounces = c.bounces }));
      };
    };
  };

  /// One entry per ID, in the given order, with the same rows `rows` returns for it.
  public func overview(s : State, ids : [Text], fromHour : Nat, toHour : Nat, nowHour : Nat) : [Types.SiteHours] {
    Array.map<Text, Types.SiteHours>(ids, func(id) = { site = id; hours = rows(s, id, fromHour, toHour, nowHour) });
  };

  /// Removes all hours of `site`.
  public func deleteSite(s : State, site : Text) : State = PureMap.remove(s, Text.compare, site);
}
