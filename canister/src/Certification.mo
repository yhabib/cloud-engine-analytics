import Array "mo:core/Array";
import Blob "mo:core/Blob";
import Char "mo:core/Char";
import Nat "mo:core/Nat";
import Nat8 "mo:core/Nat8";
import Nat16 "mo:core/Nat16";
import Text "mo:core/Text";
import Sha256 "mo:sha2/Sha256";
import Http "Http";

/// Response certification version 2 of the HTTP gateway protocol, for the fixed error responses of
/// the query `http_request`. The gateway answers 503 in place of a query response with no valid
/// certificate. Only these exact responses are certified, so a dishonest node cannot serve other content.
module {
  public type Tree = {
    #fork : (Tree, Tree);
    #labeled : (Blob, Tree);
    #leaf : Blob;
  };

  // Each response has exactly these headers: see `textHeaders` in Http.mo.
  let expression = "default_certification(ValidationArgs{certification:Certification{no_request_certification:Empty{},response_certification:ResponseCertification{certified_response_headers:ResponseHeaderList{headers:[\"content-type\",\"access-control-allow-origin\"]}}}})";

  func sha(b : Blob) : Blob = Sha256.fromBlob(#sha256, b);

  func join(blobs : [Blob]) : Blob = Array.toBlob(Array.flatten(Array.map<Blob, [Nat8]>(blobs, Blob.toArray)));

  func separator(name : Text) : Blob {
    let t = Text.encodeUtf8(name);
    join([Array.toBlob([Nat.toNat8(t.size())]), t]);
  };

  public func rootHash(tree : Tree) : Blob {
    switch (tree) {
      case (#fork(l, r)) sha(join([separator("ic-hashtree-fork"), rootHash(l), rootHash(r)]));
      case (#labeled(name, t)) sha(join([separator("ic-hashtree-labeled"), name, rootHash(t)]));
      case (#leaf b) sha(join([separator("ic-hashtree-leaf"), b]));
    };
  };

  /// Unsigned LEB128, as the representation-independent hash encodes a number.
  func leb128(n : Nat) : Blob {
    var rest = n;
    var bytes : [Nat8] = [];
    while (rest >= 128) {
      bytes := Array.concat(bytes, [Nat.toNat8(rest % 128 + 128)]);
      rest /= 128;
    };
    Array.toBlob(Array.concat(bytes, [Nat.toNat8(rest)]));
  };

  func responseHash(r : Http.HttpResponse) : Blob {
    let fields = Array.map<Http.HeaderField, Blob>(
      Array.concat(r.headers, [("ic-certificateexpression", expression)]),
      func((k, v)) = join([sha(Text.encodeUtf8(k)), sha(Text.encodeUtf8(v))]),
    );
    let status = join([sha(Text.encodeUtf8(":ic-cert-status")), sha(leb128(Nat16.toNat(r.status_code)))]);
    let headersHash = sha(join(Array.sort(Array.concat(fields, [status]), Blob.compare)));
    sha(join([headersHash, sha(r.body)]));
  };

  /// The tree that certifies each of `responses` (at least one) for every URL.
  public func treeOf(responses : [Http.HttpResponse]) : Tree {
    // The labels of a hash tree are in order.
    let hashes = Array.sort(Array.map(responses, responseHash), Blob.compare);
    let leaves = Array.map<Blob, Tree>(hashes, func h = #labeled(h, #leaf(Blob.empty())));
    let last : Nat = leaves.size() - 1;
    var all = leaves[last];
    var i = last;
    while (i > 0) {
      i -= 1;
      all := #fork(leaves[i], all);
    };
    let certified = #labeled(sha(Text.encodeUtf8(expression)), #labeled(Blob.empty(), all));
    #labeled("http_expr", #labeled("<*>", certified));
  };

  // The CBOR tag 55799 (self-described CBOR) starts each value.
  let cborTag : Blob = "\D9\D9\F7";

  /// A CBOR string head (major type 2 for bytes, 3 for text) for a length under 256.
  func cborHead(major : Nat, size : Nat) : Blob {
    if (size < 24) Array.toBlob([Nat.toNat8(major * 32 + size)]) else Array.toBlob([Nat.toNat8(major * 32 + 24), Nat.toNat8(size)]);
  };

  func cborBytes(b : Blob) : Blob = join([cborHead(2, b.size()), b]);

  func cborText(t : Text) : Blob {
    let b = Text.encodeUtf8(t);
    join([cborHead(3, b.size()), b]);
  };

  func cborNode(tree : Tree) : Blob {
    switch (tree) {
      case (#fork(l, r)) join(["\83\01", cborNode(l), cborNode(r)]);
      case (#labeled(name, t)) join(["\83\02", cborBytes(name), cborNode(t)]);
      case (#leaf b) join(["\82\03", cborBytes(b)]);
    };
  };

  public func base64(b : Blob) : Text {
    let digits = Text.toArray("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/");
    let bytes = Blob.toArray(b);
    let size = bytes.size();
    func at(i : Nat) : Nat = if (i < size) Nat8.toNat(bytes[i]) else 0;
    var out = "";
    var i = 0;
    while (i < size) {
      let n = at(i) * 65536 + at(i + 1) * 256 + at(i + 2);
      out #= Char.toText(digits[n / 262144]) # Char.toText(digits[n / 4096 % 64]);
      out #= if (i + 1 < size) Char.toText(digits[n / 64 % 64]) else "=";
      out #= if (i + 2 < size) Char.toText(digits[n % 64]) else "=";
      i += 3;
    };
    out;
  };

  /// The part of the `IC-Certificate` header that is the same for each response of `tree`.
  public func proof(tree : Tree) : Text {
    let path = join([cborTag, "\82", cborText("http_expr"), cborText("<*>")]);
    "tree=:" # base64(join([cborTag, cborNode(tree)])) # ":, expr_path=:" # base64(path) # ":, version=2";
  };

  /// `response` with the headers that let the gateway verify it. An upgrade needs none: the
  /// gateway drops the query response and makes the update call.
  public func certify(response : Http.HttpResponse, certificate : ?Blob, proof : Text) : Http.HttpResponse {
    if (response.upgrade == ?true) return response;
    let ?c = certificate else return response;
    {
      response with headers = Array.concat(
        response.headers,
        [
          ("ic-certificateexpression", expression),
          ("ic-certificate", "certificate=:" # base64(c) # ":, " # proof),
        ],
      );
    };
  };
};
