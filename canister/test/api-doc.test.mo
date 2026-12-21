import { suite; test } "mo:test";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import ApiDoc "../src/ApiDoc";
import Errors "../src/Errors";
import FilteredStats "../src/FilteredStats";
import Hits "../src/Hits";
import Hourly "../src/Hourly";
import Store "../src/Store";

func has(part : Text) : Bool = Text.contains(ApiDoc.text(), #text part);

suite("ApiDoc", func() {
  test("the text fits the size limit", func() {
    assert Text.encodeUtf8(ApiDoc.text()).size() <= ApiDoc.maxBytes;
  });

  test("it gives the day rule and the hour rule", func() {
    assert has("86400000");
    assert has("3600000");
  });

  test("it gives the error texts of the read calls", func() {
    assert has("\"" # Errors.notAuthorized # "\"");
    assert has("\"" # Errors.invalidRange # "\"");
    assert has("\"" # Errors.invalidFilter # "\"");
    assert has("\"" # Errors.rangeTooLarge # "\"");
  });

  test("it gives the limits of the canister", func() {
    assert has("keeps " # Nat.toText(Store.retentionDays) # " days");
    assert has("last " # Nat.toText(Hourly.keptHours) # " hours");
    assert has("for " # Nat.toText(Hits.retentionDays) # " days");
    assert has("more than " # Nat.toText(Hits.maxScanRows) # " raw rows");
    assert has("1 to " # Nat.toText(FilteredStats.maxKeys) # " keys");
    assert has("keeps " # Nat.toText(Store.maxKeys) # " keys");
  });

  test("it names the calls that change data", func() {
    for (name in ["remove_site", "delete_site_data", "add_site", "set_site_public", "set_site_time_zone", "set_path_patterns", "set_goals", "set_funnels", "add_owner", "remove_owner", "set_owners", "add_viewer", "remove_viewer", "claim_owner", "print_setup_code", "create_invite", "revoke_invite", "accept_invite", "http_request_update"].vals()) {
      assert has("`" # name # "`");
    };
  });
});
