import PureMap "mo:core/pure/Map";

module {
  public let pageview : Text = "pageview"; // event name of a page view
  public type Count = { views : Nat; sessions : Nat; visitors : Nat };
  // The aggregates of one site for one UTC day. Every map is keyed by Text and ordered with Text.compare.
  public type Day = {
    total : Count;
    path : PureMap.Map<Text, Count>;
    referrer : PureMap.Map<Text, Count>; // referrer host
    utmSource : PureMap.Map<Text, Count>;
    device : PureMap.Map<Text, Count>;
    browser : PureMap.Map<Text, Count>;
    os : PureMap.Map<Text, Count>;
    language : PureMap.Map<Text, Count>;
    timeZone : PureMap.Map<Text, Count>;
    events : PureMap.Map<Text, Nat>; // custom event name -> count
  };
  // What the beacon body gives (parsed and cleaned; each value is the final key).
  public type Payload = { name : Text; path : Text; referrer : Text; utmSource : Text; language : Text; timeZone : Text };
  // A payload plus the User-Agent classification. This is what the store records.
  public type Hit = { name : Text; path : Text; referrer : Text; utmSource : Text; device : Text; browser : Text; os : Text; language : Text; timeZone : Text };
  public type Row = { key : Text; views : Nat; sessions : Nat; visitors : Nat };
  public type DayRow = { day : Nat; views : Nat; sessions : Nat; visitors : Nat };
  public type EventRow = { name : Text; count : Nat };
  public type Stats = {
    site : Text; from : Nat; to : Nat;
    total : Count;
    days : [DayRow];
    paths : [Row]; referrers : [Row]; utmSources : [Row]; devices : [Row];
    browsers : [Row]; oses : [Row]; languages : [Row]; timeZones : [Row];
    events : [EventRow];
  };
  public type SiteInfo = { id : Text; origins : [Text]; isPublic : Bool };
}
