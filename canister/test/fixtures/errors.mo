// Shared contract fixture: the `err` texts of the analytics canister and what the dashboard does
// with each. canister/test/errors.test.mo checks each text against canister/src/Errors.mo,
// canister/pic/access.test.mjs expects these texts from the running canister, and the app tests
// (app/dashboard/errors.test.mjs and the controller and api tests) read them; change all sides together.
module {
  public type Example = { title : Text; text : Text; methods : Text; message : Text };

  public let examples : [Example] = [
    {
      title = "notAuthorized";
      text = "not authorized";
      methods = "get_owners,stats,hourly,realtime,live,filtered_stats,conversions,site_time_zone,list_goals,list_funnels,funnel";
      message = "This site is not public. Sign in as an owner to see it.";
    },
    {
      title = "onlyController";
      text = "only a controller can set owners";
      methods = "set_owners";
      message = "only a controller can set owners";
    },
    {
      title = "notAnOwner";
      text = "not an owner";
      methods = "add_owner,remove_owner,create_invite,revoke_invite,list_invites,add_site,list_sites,remove_site,set_site_public,delete_site_data,set_owners,set_path_patterns,add_viewer,remove_viewer,list_viewers,resources,set_site_time_zone,set_goals,set_funnels";
      message = "not an owner";
    },
    {
      title = "unknownSite";
      text = "unknown site";
      methods = "set_site_public,add_viewer,create_invite,set_path_patterns,set_site_time_zone,set_goals,set_funnels";
      message = "There is no site with this ID.";
    },
    {
      title = "invalidRange";
      text = "invalid range";
      methods = "stats,hourly,overview,filtered_stats,conversions,funnel";
      message = "invalid range";
    },
    {
      title = "invalidFilter";
      text = "invalid filter";
      methods = "filtered_stats,conversions,funnel";
      message = "invalid filter";
    },
    {
      title = "rangeTooLarge";
      text = "range too large for a filter";
      methods = "filtered_stats,conversions,funnel";
      message = "range too large for a filter";
    },
    {
      title = "invalidViewer";
      text = "invalid viewer";
      methods = "add_viewer";
      message = "invalid viewer";
    },
    {
      title = "invalidPathPattern";
      text = "invalid path pattern";
      methods = "set_path_patterns";
      message = "invalid path pattern";
    },
    {
      title = "tooManyPathPatterns";
      text = "too many path patterns";
      methods = "set_path_patterns";
      message = "too many path patterns";
    },
    {
      title = "invalidTimeZone";
      text = "invalid time zone";
      methods = "set_site_time_zone";
      message = "invalid time zone";
    },
    {
      title = "invalidOffsets";
      text = "invalid offsets";
      methods = "set_site_time_zone";
      message = "invalid offsets";
    },
    {
      title = "unknownFunnel";
      text = "unknown funnel";
      methods = "funnel";
      message = "unknown funnel";
    },
    {
      title = "invalidSetupCode";
      text = "invalid setup code";
      methods = "claim_owner,print_setup_code";
      message = "invalid setup code";
    },
    {
      title = "invalidInvite";
      text = "invalid invite";
      methods = "accept_invite";
      message = "invalid invite";
    },
    {
      title = "tooManyInvites";
      text = "too many open invites";
      methods = "create_invite";
      message = "too many open invites";
    },
  ];
};
