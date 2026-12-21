import PureMap "mo:core/pure/Map";
import Hits "Hits";

module {
  public let pageview : Text = "pageview"; // event name of a page view
  public type Count = { views : Nat; sessions : Nat; visitors : Nat; bounces : Nat };
  // The value of a dimension map of a day (no bounces).
  public type KeyCount = { views : Nat; sessions : Nat; visitors : Nat };
  // Exits and bounces of one path on one day (the path key is a stored key of `Day.path`).
  public type PageCount = { exits : Nat; bounces : Nat };
  // The aggregates of one site for one UTC day. Every map is keyed by Text and ordered with Text.compare.
  public type Day = {
    total : Count;
    path : PureMap.Map<Text, KeyCount>;
    referrer : PureMap.Map<Text, KeyCount>; // referrer host
    utmSource : PureMap.Map<Text, KeyCount>;
    utmMedium : PureMap.Map<Text, KeyCount>;
    utmCampaign : PureMap.Map<Text, KeyCount>;
    ref : PureMap.Map<Text, KeyCount>;
    device : PureMap.Map<Text, KeyCount>;
    browser : PureMap.Map<Text, KeyCount>;
    os : PureMap.Map<Text, KeyCount>;
    language : PureMap.Map<Text, KeyCount>;
    timeZone : PureMap.Map<Text, KeyCount>;
    events : PureMap.Map<Text, KeyCount>; // custom event name -> views and visitors (sessions is 0)
    pages : PureMap.Map<Text, PageCount>; // path key -> exits and bounces
  };
  // What the beacon body gives (parsed and cleaned; each value is the final key).
  public type Payload = { name : Text; path : Text; referrer : Text; utmSource : Text; utmMedium : Text; utmCampaign : Text; ref : Text; language : Text; timeZone : Text };
  // A payload plus the User-Agent classification. This is what the store records.
  public type Hit = { name : Text; path : Text; referrer : Text; utmSource : Text; utmMedium : Text; utmCampaign : Text; ref : Text; device : Text; browser : Text; os : Text; language : Text; timeZone : Text };
  public type Row = { key : Text; views : Nat; sessions : Nat; visitors : Nat };
  public type DayRow = { day : Nat; views : Nat; sessions : Nat; visitors : Nat; bounces : Nat };
  public type HourRow = { hour : Nat; views : Nat; sessions : Nat; visitors : Nat; bounces : Nat };
  public type SiteHours = { site : Text; hours : [HourRow] };
  public type MinuteRow = { minute : Nat; views : Nat; visitors : Nat };
  public type Realtime = { live : Nat; minutes : [MinuteRow] };
  public type EventRow = { name : Text; count : Nat; visitors : Nat };
  public type EventDayRow = { day : Nat; name : Text; count : Nat; visitors : Nat };
  public type PageRow = { key : Text; views : Nat; sessions : Nat; exits : Nat; bounces : Nat };
  public type DurationRow = { day : Nat; seconds : Nat };
  // Sums over the range for one path key: engaged seconds, scroll depth in percent, and the number of page views that sent an engagement beacon.
  public type EngagementRow = { key : Text; seconds : Nat; depth : Nat; count : Nat };
  public type Stats = {
    site : Text; from : Nat; to : Nat;
    total : Count;
    days : [DayRow];
    paths : [Row]; referrers : [Row]; utmSources : [Row]; devices : [Row];
    utmMediums : [Row]; utmCampaigns : [Row]; refs : [Row];
    browsers : [Row]; oses : [Row]; languages : [Row]; timeZones : [Row];
    // Rows of country keys (2-letter code or "(none)"), page views only, sorted like timeZones.
    countries : [Row];
    events : [EventRow];
    eventDays : [EventDayRow];
    // One row per UTC day of the range that has a sum of session durations in seconds; filled in a later change.
    durations : [DurationRow];
    // Beacons of the site answered with HTTP 429 on the days of the range.
    rejected : Nat;
    // One row per key of `pages` that has engagement data, in the order of `pages`.
    engagement : [EngagementRow];
    pages : [PageRow];
    exitPages : [PageRow];
  };
  public type FilterOp = { #is; #isNot; #contains };
  public type Filter = { dimension : Text; keys : [Text]; op : ?FilterOp };
  public type FilteredStats = {
    site : Text; from : Nat; to : Nat;
    firstDay : ?Nat;
    partial : Bool;
    total : Count;
    days : [DayRow];
    hours : [HourRow];
    // One row per UTC day of the range that has a sum of session durations in seconds; filled in a later change.
    durations : [DurationRow];
    paths : [Row]; referrers : [Row]; utmSources : [Row]; utmMediums : [Row]; utmCampaigns : [Row]; refs : [Row];
    devices : [Row]; browsers : [Row]; oses : [Row]; languages : [Row]; timeZones : [Row];
    // Rows of country keys (2-letter code or "(none)"), page views only, sorted like timeZones.
    countries : [Row];
    events : [EventRow];
    pages : [PageRow]; exitPages : [PageRow];
  };
  public type SiteInfo = { id : Text; origins : [Text]; isPublic : Bool; pathPatterns : [Text] };
  public type Resources = { cycles : Nat; stableMemoryBytes : Nat; memoryBytes : Nat; memoryLimitBytes : ?Nat; lowMemory : ?Bool };
  public type RawHitDay = Hits.RawHitDay;
  // From the Unix second `from` on, local time = UTC + `minutes` minutes, until the next entry.
  public type ZoneOffset = { from : Int; minutes : Int };
  // `setAt` is the canister time in nanoseconds of the last set, or null if the site has no entry.
  // `since` is the first day number cut in the current zone, or null if the site has no entry.
  public type SiteTimeZone = { zone : Text; offsets : [ZoneOffset]; setAt : ?Int; since : ?Nat };

  // A goal of a site: an `#event` name or a `#path` key (a text ending in `*` is a prefix). `currency` is
  // null or three letters A to Z; it is stored and returned, nothing else reads it yet.
  public type GoalKind = { #event : Text; #path : Text };
  public type Goal = { name : Text; kind : GoalKind; currency : ?Text };

  // A funnel of a site: a name and 2 to 8 steps, each an `#event` name or a `#path` key (matched like a goal).
  // `visitors` of FunnelStats has one entry per step, in step order: entry i is the number of visitors that
  // reached step i+1.
  public type FunnelStep = { #event : Text; #path : Text };
  public type Funnel = { name : Text; steps : [FunnelStep] };
  public type FunnelStats = { firstDay : ?Nat; partial : Bool; visitors : [Nat] };

  // Conversions of one goal: the rows that match the goal in a session that matches the filters, and the
  // distinct visitors of those rows within a day, summed over the days. `currency` is the currency of the
  // goal (null for a goal without one). `revenue` is the sum, in thousandths of a unit, of the amounts of
  // the conversion rows whose revenue currency equals the goal currency, and `revenueCount` the number of
  // those rows. Both are null when `currency` is null.
  public type GoalConversions = { name : Text; conversions : Nat; visitors : Nat; currency : ?Text; revenue : ?Nat; revenueCount : ?Nat };
  // `visitors` is the visitors of the filtered range (the `total.visitors` of `filtered_stats`); `goals`
  // has one row per goal of the site in the stored order.
  public type Conversions = { firstDay : ?Nat; partial : Bool; visitors : Nat; goals : [GoalConversions] };

  // The values of one property name of an event: `count` rows, `visitors` distinct visitors within a day, summed over the days.
  public type PropValueRow = { value : Text; count : Nat; visitors : Nat };
  public type PropRows = { name : Text; values : [PropValueRow] };
  public type EventProps = { firstDay : ?Nat; partial : Bool; props : [PropRows] };

  // The role that an invite link gives: owner, or viewer of one site.
  public type InviteRole = { #owner; #viewer : Text };
  // An open invite. Times are in nanoseconds since 1970.
  public type InviteInfo = { id : Nat; role : InviteRole; createdBy : Principal; createdAt : Int; expiresAt : Int };
  // The answer to `create_invite`. It is the only time that the canister gives the secret.
  public type NewInvite = { id : Nat; secret : Text; expiresAt : Int };
  // The answer to `accept_invite`. `used` is false only when the owner who made the invite opens it: the link then stays open.
  public type AcceptedInvite = { role : InviteRole; used : Bool };

  // One named type for each Result shape of the Candid service (moc would name a generic Result
  // `Result_<n>`).
  public type UnitResult = { #ok; #err : Text };
  public type StatsResult = { #ok : Stats; #err : Text };
  public type FilteredStatsResult = { #ok : FilteredStats; #err : Text };
  public type PrincipalsResult = { #ok : [Principal]; #err : Text };
  public type HourRowsResult = { #ok : [HourRow]; #err : Text };
  public type SiteHoursResult = { #ok : [SiteHours]; #err : Text };
  public type SiteInfosResult = { #ok : [SiteInfo]; #err : Text };
  public type NatResult = { #ok : Nat; #err : Text };
  public type RawHitDaysResult = { #ok : [RawHitDay]; #err : Text };
  public type RealtimeResult = { #ok : Realtime; #err : Text };
  public type ResourcesResult = { #ok : Resources; #err : Text };
  public type ConversionsResult = { #ok : Conversions; #err : Text };
  public type EventPropsResult = { #ok : EventProps; #err : Text };
  public type GoalsResult = { #ok : [Goal]; #err : Text };
  public type FunnelsResult = { #ok : [Funnel]; #err : Text };
  public type FunnelResult = { #ok : FunnelStats; #err : Text };
  public type SiteTimeZoneResult = { #ok : SiteTimeZone; #err : Text };
  public type InvitesResult = { #ok : [InviteInfo]; #err : Text };
  public type NewInviteResult = { #ok : NewInvite; #err : Text };
  public type AcceptedInviteResult = { #ok : AcceptedInvite; #err : Text };
}
