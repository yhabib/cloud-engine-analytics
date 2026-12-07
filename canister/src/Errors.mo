// Trap texts of the canister. These texts are a contract with the dashboard, which matches them
// in the reject message. A change to one of them must also change canister/test/fixtures/errors.mo.
module {
  public let notAuthorized : Text = "not authorized";
  public let onlyController : Text = "only a controller can set owners";
  public let notAnOwner : Text = "not an owner";
  public let unknownSite : Text = "unknown site";
  public let invalidRange : Text = "invalid range";
  public let invalidFilter : Text = "invalid filter";
  public let rangeTooLarge : Text = "range too large for a filter";
};
