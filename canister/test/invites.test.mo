import { suite; test } "mo:test";
import Principal "mo:core/Principal";
import Invites "../src/Invites";

let a = Principal.fromText("knmfz-ltpgk-nteny-qjrgt-cxdg5-7e6gr-wyrtk-phtux-jddu4-2svwx-cae");
let b = Principal.fromText("ryjl3-tyaaa-aaaaa-aaaba-cai");
let h1 = Invites.hashOf("00010aff102030405060708090a0b0c0");
let h2 = Invites.hashOf("00010aff102030405060708090a0b0c1");

func added(s : Invites.State, hash : Blob, role : Invites.Role, by : Principal, now : Int) : Invites.State {
  switch (Invites.add(s, hash, role, by, now)) {
    case (#ok(next, _)) next;
    case (#err _) { assert false; s };
  };
};

suite("Invites", func() {
  test("the hash is the SHA-256 of the secret", func() {
    assert h1.size() == 32;
    assert h1 != h2;
    assert Invites.hashOf("00010aff102030405060708090a0b0c0") == h1;
  });

  test("add gives increasing IDs and an end 7 days later", func() {
    let s1 = added(Invites.empty(), h1, #owner, a, 1000);
    let s2 = added(s1, h2, #viewer "x", b, 2000);
    let infos = Invites.infos(s2, 3000);
    assert infos.size() == 2;
    assert infos[0] == { id = 1; role = #owner; createdBy = a; createdAt = 1000; expiresAt = 1000 + Invites.lifetimeNs };
    assert infos[1].id == 2;
    assert infos[1].role == #viewer "x";
    assert Invites.lifetimeNs == 7 * 24 * 3600 * 1_000_000_000;
  });

  test("find gives an open invite, not an ended one, and not an unknown hash", func() {
    let s = added(Invites.empty(), h1, #owner, a, 1000);
    assert Invites.find(s, h1, 1000 + Invites.lifetimeNs - 1) != null;
    assert Invites.find(s, h1, 1000 + Invites.lifetimeNs) == null;
    assert Invites.find(s, h2, 2000) == null;
  });

  test("prune and infos drop the ended invites", func() {
    let s1 = added(Invites.empty(), h1, #owner, a, 0);
    let s2 = added(s1, h2, #owner, a, 500);
    assert Invites.prune(s2, Invites.lifetimeNs - 1).open.size() == 2;
    assert Invites.prune(s2, Invites.lifetimeNs).open.size() == 1;
    assert Invites.infos(s2, Invites.lifetimeNs).size() == 1;
    assert Invites.prune(s2, Invites.lifetimeNs + 500).open.size() == 0;
  });

  test("add refuses more than the limit of open invites", func() {
    var s = Invites.empty();
    var n = 0;
    while (n < Invites.maxOpen) {
      s := added(s, h1, #owner, a, 0);
      n += 1;
    };
    assert Invites.add(s, h2, #owner, a, 0) == #err "too many open invites";
    // an ID is not used again after a removal
    let s2 = added(Invites.remove(s, 1), h2, #owner, a, 0);
    assert s2.open[s2.open.size() - 1].id == Invites.maxOpen + 1;
  });

  test("remove, keepCreators and deleteSite drop only their invites", func() {
    let s1 = added(Invites.empty(), h1, #owner, a, 0);
    let s2 = added(s1, h2, #viewer "x", b, 0);
    let s3 = added(s2, h2, #viewer "y", b, 0);
    assert Invites.remove(s3, 2).open.size() == 2;
    assert Invites.remove(s3, 9).open.size() == 3;
    let onlyA = Invites.keepCreators(s3, func(p) { p == a });
    assert onlyA.open.size() == 1;
    assert onlyA.open[0].createdBy == a;
    let noX = Invites.deleteSite(s3, "x");
    assert noX.open.size() == 2;
    assert Invites.find(noX, h1, 1) != null;
  });
});
