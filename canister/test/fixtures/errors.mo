// Shared contract fixture: the trap texts of the analytics canister and what the dashboard does
// with each. canister/test/errors.test.mo checks each text against canister/src/Errors.mo,
// canister/pic/access.test.mjs expects these texts from the running canister, and the app tests
// (app/dashboard/errors.test.mjs and the controller and api tests) read them; change all sides together.
module {
  public type Example = { title : Text; text : Text; methods : Text; message : Text };

  public let examples : [Example] = [
    {
      title = "notAuthorized";
      text = "not authorized";
      methods = "get_owners,stats,hourly,realtime,live,filtered_stats";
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
      methods = "add_owner,remove_owner,add_site,list_sites,remove_site,set_site_public,delete_site_data,set_owners,set_path_patterns,add_viewer,remove_viewer";
      message = "not an owner";
    },
    {
      title = "unknownSite";
      text = "unknown site";
      methods = "set_site_public";
      message = "There is no site with this ID.";
    },
    {
      title = "invalidRange";
      text = "invalid range";
      methods = "stats,hourly,overview,filtered_stats";
      message = "invalid range";
    },
    {
      title = "invalidFilter";
      text = "invalid filter";
      methods = "filtered_stats";
      message = "invalid filter";
    },
    {
      title = "rangeTooLarge";
      text = "range too large for a filter";
      methods = "filtered_stats";
      message = "range too large for a filter";
    },
  ];
};
