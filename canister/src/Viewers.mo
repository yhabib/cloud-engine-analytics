import Array "mo:core/Array";
import Errors "Errors";
import Principal "mo:core/Principal";
import Result "mo:core/Result";

module {
  /// Viewers per site ID. A site without viewers has no entry.
  public type State = [(Text, [Principal])];

  public func empty() : State { [] };

  public func list(s : State, site : Text) : [Principal] {
    for ((id, ps) in s.vals()) {
      if (id == site) return ps;
    };
    [];
  };

  public func isViewer(s : State, site : Text, p : Principal) : Bool {
    for (v in list(s, site).vals()) {
      if (v == p) return true;
    };
    false;
  };

  /// Appends p to the site's list unless already present; rejects the anonymous principal.
  public func add(s : State, site : Text, p : Principal) : Result.Result<State, Text> {
    if (Principal.isAnonymous(p)) return #err(Errors.invalidViewer);
    if (isViewer(s, site, p)) return #ok s;
    let ps = list(s, site);
    if (ps.size() == 0) return #ok(Array.concat(s, [(site, [p])]));
    #ok(Array.map<(Text, [Principal]), (Text, [Principal])>(s, func((id, xs)) { if (id == site) (id, Array.concat(xs, [p])) else (id, xs) }));
  };

  /// Drops p from the site's list; a no-op if absent. An emptied list loses its entry.
  public func remove(s : State, site : Text, p : Principal) : State {
    if (not isViewer(s, site, p)) return s;
    let mapped = Array.map<(Text, [Principal]), (Text, [Principal])>(
      s,
      func((id, xs)) { if (id == site) (id, Array.filter<Principal>(xs, func(v) { v != p })) else (id, xs) },
    );
    Array.filter<(Text, [Principal])>(mapped, func((_, xs)) { xs.size() > 0 });
  };

  public func deleteSite(s : State, site : Text) : State {
    Array.filter<(Text, [Principal])>(s, func((id, _)) { id != site });
  };

  /// IDs of the sites the caller may read, in site-list order: all for an owner, otherwise the
  /// public ones and the ones the caller views.
  public func readableIds(sites : [Text], publicSites : [Text], s : State, caller : Principal, isOwner : Bool) : [Text] {
    if (isOwner) return sites;
    Array.filter<Text>(
      sites,
      func(id) {
        isViewer(s, id, caller) or Array.any<Text>(publicSites, func(x) { x == id });
      },
    );
  };
};
