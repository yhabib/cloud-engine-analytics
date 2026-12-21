// Error texts of the canister (the `err` texts of its methods). These texts are a contract with the
// dashboard, which matches them in the `err` text. A change to one of them must also change canister/test/fixtures/errors.mo.
module {
  public let notAuthorized : Text = "not authorized";
  public let onlyController : Text = "only a controller can set owners";
  public let notAnOwner : Text = "not an owner";
  public let unknownSite : Text = "unknown site";
  public let invalidRange : Text = "invalid range";
  public let invalidFilter : Text = "invalid filter";
  public let rangeTooLarge : Text = "range too large for a filter";
  public let invalidViewer : Text = "invalid viewer";
  public let invalidPathPattern : Text = "invalid path pattern";
  public let tooManyPathPatterns : Text = "too many path patterns";
  public let invalidTimeZone : Text = "invalid time zone";
  public let invalidOffsets : Text = "invalid offsets";
  public let unknownFunnel : Text = "unknown funnel";
  // One text for each reason, so that an answer does not say how near a code or a secret was.
  public let invalidSetupCode : Text = "invalid setup code";
  public let invalidInvite : Text = "invalid invite";
  public let tooManyInvites : Text = "too many open invites";
};
