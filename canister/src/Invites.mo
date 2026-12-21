import Array "mo:core/Array";
import Errors "Errors";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Sha256 "mo:sha2/Sha256";
import Text "mo:core/Text";
import Types "Types";

// Invite links: an owner makes one, and the person who opens it gets the role. The state keeps the
// SHA-256 hash of the secret of a link, never the secret.
module {
  public type Role = Types.InviteRole;
  public type Invite = { id : Nat; hash : Blob; role : Role; createdBy : Principal; createdAt : Int; expiresAt : Int };

  /// The open invites, oldest first, and the ID of the next one.
  public type State = { next : Nat; open : [Invite] };

  /// An invite ends 7 days after its creation.
  public let lifetimeNs : Int = 604_800_000_000_000;
  public let maxOpen : Nat = 20;

  public func empty() : State { { next = 1; open = [] } };

  public func hashOf(secret : Text) : Blob {
    Sha256.fromBlob(#sha256, Text.encodeUtf8(secret));
  };

  func keep(s : State, f : Invite -> Bool) : State {
    { s with open = Array.filter<Invite>(s.open, f) };
  };

  /// Drops the invites that ended.
  public func prune(s : State, now : Int) : State {
    keep(s, func(i) { i.expiresAt > now });
  };

  /// Adds an invite. Call `prune` first: an ended invite counts for the limit.
  public func add(s : State, hash : Blob, role : Role, by : Principal, now : Int) : Result.Result<(State, Invite), Text> {
    if (s.open.size() >= maxOpen) return #err(Errors.tooManyInvites);
    let invite : Invite = { id = s.next; hash; role; createdBy = by; createdAt = now; expiresAt = now + lifetimeNs };
    #ok({ next = s.next + 1; open = Array.concat(s.open, [invite]) }, invite);
  };

  /// The invite with this hash, unless it ended.
  public func find(s : State, hash : Blob, now : Int) : ?Invite {
    for (i in s.open.vals()) {
      if (i.hash == hash) return if (i.expiresAt > now) ?i else null;
    };
    null;
  };

  public func remove(s : State, id : Nat) : State {
    keep(s, func(i) { i.id != id });
  };

  /// Keeps only the invites of the creators that `isOwner` accepts.
  public func keepCreators(s : State, isOwner : Principal -> Bool) : State {
    keep(s, func(i) { isOwner(i.createdBy) });
  };

  /// Drops the viewer invites of a site.
  public func deleteSite(s : State, site : Text) : State {
    keep(s, func(i) { i.role != #viewer site });
  };

  /// The invites that did not end, without their hashes.
  public func infos(s : State, now : Int) : [Types.InviteInfo] {
    Array.map<Invite, Types.InviteInfo>(
      prune(s, now).open,
      func(i) { { id = i.id; role = i.role; createdBy = i.createdBy; createdAt = i.createdAt; expiresAt = i.expiresAt } },
    );
  };
};
