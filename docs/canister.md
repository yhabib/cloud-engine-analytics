# The analytics canister

This file describes the backend: its limits, its data, its methods, the access rules, the cycles and the memory. Back to the [README](../README.md).

## Limits and abuse

The canister stops these beacons:

- A site ID that does not exist, or an `Origin` that is not allowed for the site: 403. Nothing is counted and no update call runs.
- No `X-Real-IP`, or an empty one: 400.
- A body that does not parse, or is over 2048 bytes: 400.
- More than 30 beacons per minute from one visitor (the hash of the IP, the User-Agent and the site; only when the IP is real): 429.
- More than 3000 beacons per minute for one site: 429.

It stores no IPs, no visitor hashes of past days and no User-Agent in its rows, so forged beacons cannot leak data of real visitors.

The canister cannot stop these:

- `Origin` is only checked against the allowed list. A script outside a browser can set any `Origin`.
- `http_request_update` is a public method. Anyone can call it directly, without the gateway, with any headers, including `X-Real-IP` and `X-Country-Code`.
- A direct call can send a false `X-Real-IP` or `X-Country-Code`, so the country can be false, as the visitor hash can.
- Through the gateway, the source of `ic-gateway` replaces a client-sent `X-Real-IP` with the IP it sees, unless the sender is a trusted network. This is read from source only. It is not confirmed on the live gateway, so do not rely on it.

So one script with random `X-Real-IP` values can use the whole 3000-per-minute budget of a site. Real visitors of that site then get 429, and their page views are not counted for that minute. Forged beacons also count as page views and visitors, and can fill the daily caps: 100000 visitors per site per day, 3000000 pairs of a visitor and a key per site per day, 500000 raw-hit rows per site per day, 1000 keys per list per day (more count as "(other)"), and 20000 live visitors per site.

The caps are per site and day, not for the whole canister. So a stranger who sends forged beacons at the site limit, to several sites or over many days, can fill the memory. The canister then answers 503 to the beacons of all sites (see [Memory](#memory)). The visitor hashes go at the local midnight of each site, but the daily stats and the raw-hit rows stay for their retention. An owner can delete the data of a site with `delete_site_data`, also while the canister answers 503.

What you can do:

- Treat the counts as only as good as the beacons. A spike of new visitors from one site can be forged.
- An owner can delete the stored data of a site with `delete_site_data(site)`. It deletes every stored day of the site.

There is no filter for forged beacons yet.

## What the canister stores

The canister stores daily aggregates per site, and one small row for each accepted page view and custom event of the last 90 days. It never stores IPs or visitor hashes of past days. At the local midnight of each site, the canister resets that site: it drops the salt, the visitor hashes, the session state, the live visitors and the link between each visitor hash and its visitor number. The number stays in the rows of that day. The reset does not touch other sites. A timer runs at the earliest next local midnight of all sites, even when no beacon arrives, and is armed again after an upgrade and after `set_site_time_zone`. The first beacon of a new local day also runs the reset. The session state of each site is one entry of a map, so the reset costs the same for a quiet and for a busy site (`canister/bench/site-reset-sites.bench.mo`). The timer first arms the next midnight and then resets each site in its own message, so a failed reset of one site does not stop the others or the timer. In a second message for each site it drops the days past the retention. A zone change also resets the site. A site with no zone is in UTC, so its reset is at 00:00 UTC. Days, the visitor cap, events, durations, rejects and the retention (396 days, 90 for raw-hit rows) count in days of the site.

A row holds the minute since the local midnight of the site; one integer id for each of path, referrer, `utm_source`, `utm_medium`, `utm_campaign`, `ref`, device, browser, OS, language, time zone, country, event name and event value; and a visitor number and a session number, both counted from 1 on that site and day. The ids point to lookup tables of the block of that site and day (text key to id). Raw-hit blocks written before the country was stored have the country "(none)". A row never holds the visitor hash, the IP or the User-Agent. A block is one site and one local day, so it has 23 to 25 hours. Rows are kept 90 days. A site stores at most 500000 rows for each day of the site. Over that, the aggregates still count the hit, no row is stored, and the day is marked `full`. A row takes about 35 bytes of heap (measured for 1 million rows with `mops bench` and `canister/bench/hits-size.bench.mo`). Only an owner can call `raw_hit_days(site)`, a query that returns `day`, `rows` and `full` for each kept day of the site. `delete_site_data` and `remove_site` delete the rows of the site. `filtered_stats` reads them (see "Filtered stats" under "Stats").

The canister also stores, for each site and day, the daily page views, sessions and visitors per country (the 2-letter code, or "(none)"). Custom events do not count. A page view over the visitor cap counts as a view only. The counts are kept 396 days, and `delete_site_data` and `remove_site` delete them.

Event properties live only with the raw-hit blocks for 90 days. The daily aggregates and monthly rollups hold no properties. Each version-2 block has a table of up to 32 property names. Once the name table is full, properties with new names are dropped. Each name has its own value table with up to 1000 distinct values, with further values stored under `(other)`. A side list keyed by site and day stores integer ids for the hit row, property name and property value. It expires with the block. Older version-1 blocks have no properties. The benchmark in `canister/bench/hit-props-size.bench.mo` measured 4.98 heap bytes per property for the side list with 1,000,000 properties. Both `delete_site_data` and `remove_site` delete the site's properties.

Revenue of a custom event row is stored as an amount in thousandths and a currency id in a side list of the raw-hit block (version-3 blocks, with up to 1000 distinct currencies per block; further currencies are not stored), only for rows that have valid revenue. It is kept and deleted with the block (90 days, and removed by `delete_site_data` and `remove_site`); older blocks have no revenue. The canister stores only an amount and a currency, never payment data.

For each day of the site it counts page views, sessions and unique visitors, in total and by:

- path
- referrer host
- UTM source
- UTM medium
- UTM campaign
- ref
- device class
- browser
- OS
- language
- time zone
- country

A path that ends with `/index.html` is counted as the path of its folder (`/docs/index.html` counts as `/docs/`), for beacons received after this change; days stored before keep their paths. The tracker cuts it too, before it joins a hash route (`/index.html#/about` counts as `/about`) and before it matches the path patterns, and a route change between the two paths is not a new page view.

A site can have path patterns, so that IDs and principals stay out of the stored keys and out of the 1000-key cap of a day. A pattern is a path with at least one parameter, for example `/proposal/:id` or `/user/:principal/posts/:post`.

- A pattern has 2 to 200 characters, starts with `/` and does not end with `/`. Its segments (the text between the `/`) are never empty. A segment is a parameter (`:` followed by 1 to 32 characters of `A-Z`, `a-z`, `0-9` and `_`) or a literal (any text that does not start with `:` and has none of `?`, `#`, `,`, space, tab or a line break). At least one segment is a parameter.
- A path matches a pattern when it has the same number of segments, every literal is equal (case-sensitive, no decoding) and every parameter faces a non-empty segment. One trailing `/` of the path is ignored. The path is stored as the pattern text, so `/proposal/123` and `/proposal/456` both count as `/proposal/:id`.
- The first pattern of the list that matches wins. A path that matches none is stored unchanged, and a grouped path such as `/proposal/:id` matches itself again.
- The patterns are applied before storage, to the beacons received after they are set, after the path is normalized (query and hash cut, `/index.html` folded). Days stored before keep their raw paths.
- A site has at most 50 patterns.

Each day also counts bounces. A bounce is a session with exactly one page view, with the same session rule as sessions (below). The only extra state is, for the current day, which sessions have had one page view so far. It uses the same visitor hash as the session state and is dropped at the end of the day like it.

Each day also counts, per path, the exits (sessions whose last page view was on that path) and the bounces whose single page view was on that path. The extra state is, for the current day, the last path of each visitor, keyed by the same visitor hash and dropped at the local midnight of the site like the session state. On the day of the upgrade that adds this, the per-page counts of sessions begun before the upgrade are approximate.

Custom events keep a count and unique visitors per name and day of the site. A visitor is counted for an event only if they also sent a page view to that site the same day of the site; events stored before this version keep their count with 0 visitors, and the month of the upgrade has partial event visitors. When a beacon has a value, the key is `name:value` instead, each part cut to 64 characters. The cap of 1000 keys per day, and per month rollup, is the same, so values must come from a small fixed set.

One site counts at most 100000 distinct visitors per day of the site. After that, page views of new visitors are still counted, but not as new visitors or sessions.

To count the visitors of a key (a path, a referrer, an event and so on), the canister keeps the pairs of a visitor hash and a key of the current day. One site keeps at most 3000000 pairs per day of the site. A visitor with one page view uses 13 pairs. After that, a page view or an event with a new pair still counts in the views and sessions of the key, but not in its visitors. The total visitors of the day are not affected.

The body of a beacon is UTF-8 text in `application/x-www-form-urlencoded` form, at most 2048 bytes. The keys are `n` (event name, empty or `pageview` for a page view), `p` (path), `r` (referrer origin, e.g. https://news.ycombinator.com), `u` (`utm_source`), `m` (`utm_medium`), `c` (`utm_campaign`), `f` (`ref`), `l` (browser language) and `z` (IANA time zone), plus the optional `v` (event value, ignored on page views), `a` and `q` (revenue amount and currency, ignored on page views) and `k.<name>` keys for custom event properties. The canister also accepts a full referrer URL and stores only its host, up to 100 characters. Unknown keys are ignored. A body that does not parse gets a 400.

Device class, browser and OS come from the `User-Agent` header.

A session ends after 30 minutes without a page view. Daily visitors are summed over a range, so a visitor seen on three days counts three times. A visitor is the hash of the IP, the User-Agent and the site, so a browser whose IP changes between two page views (a mobile network, a VPN, or a relay service that changes the address) counts as a new visitor with a new session, and each such session has one page view (a bounce). A redirect that a router makes with `history.replaceState` is not a page view.

The canister stores the sum of session durations in seconds for each site and day of the site. The reset drops sums outside the 396-day retention window. Both `delete_site_data` and `remove_site` delete the site's sums. Counting starts with the upgrade that adds visit duration. Earlier days and days without page views have no duration row. On the upgrade day only page views recorded after the upgrade add to the sum.

For each site, day of the site and path the canister also stores the sums of the engagement beacons: `seconds` (sum of `e`), `depth` (sum of `d`) and `count` (the number of beacons with `i=1`). Paths are the keys of that day's `path` map. The reset drops the days outside the 396-day retention window, and `delete_site_data` and `remove_site` delete the sums of the site. Counting starts with the upgrade that adds it; earlier days have no sums.

The canister keeps 13 months (396 days). Older days are dropped.

Besides the days, the canister keeps one rollup of each UTC calendar month per site. A rollup is built from closed days. A day is rolled up once every site has passed it. A rollup keeps at most 1000 keys in each dimension and in the events. Further keys count as "(other)". Rollups end with the retention, like the days.

For the dashboard, the canister also keeps a total for each UTC hour of the last 192 hours (8 days) per site: only counts, no visitor hashes. The hour number is the Unix time in hours (UTC), and hour `h` belongs to UTC day `floor(h / 24)`. In each hour:

- views are the page views of that hour;
- sessions are the sessions that started in that hour;
- visitors are the visitors at their first page view of the local day of the site. For a site not in UTC, the hours of a UTC day do not add up to the visitors of a day;
- bounces are the sessions that started in that hour and have exactly one page view so far. A second page view removes the bounce from the hour where the session started, even if that is an earlier hour (and does nothing if that hour was already dropped).

A page view over the visitor cap counts as a view only. Custom events are not counted. An hour `h` is kept while `h + 192` is greater than the current hour; older hours are dropped by the next page view of the site and are never returned. The hourly totals start empty after the upgrade that adds them: they are not rebuilt from the daily data.

The asset canister of the platform adds one technical cookie, `ic_env`, to the HTML pages of the dashboard and of the landing page. It holds the public key of the network and canister IDs, the same for each visitor. The dashboard reads it to find its backend canister. The script and the beacon set no cookie and read none, so your own pages get none from the analytics.

## Countries from IP

Each beacon takes the country from the `X-Country-Code` header. The ICP gateway (`ic-gateway` v0.7.7 and later) sets this header from its own GeoIP lookup of the client IP, and removes a value that the client sends. The canister uses the header only when it is 2 letters in A to Z and not "ZZ". Otherwise the key is "(none)". The canister never stores, logs or puts the IP in an error text.

Earlier builds had their own IP-to-country table (`geo_begin`, `geo_chunk`, `geo_commit`, `geo_info`). An upgrade empties that table and frees its memory.

## API guide for AI agents

`get_api_doc()` is a query that returns a markdown guide to this API, at most 6000 bytes: the access rule, the day and hour numbers, the read-only queries, the filters, the limits and the calls that change data. Each caller can call it, also the anonymous caller. The text is a constant (`canister/src/ApiDoc.mo`). It holds no data of a site and gives no access.

## Stats

`stats(site, from, to)` returns the aggregates of a site for the days `from` to `to`, both included. Days are the day numbers of the site: its local days from the zone change on. Days stored before the change stay UTC days, and a site with no zone is in UTC. "Today" in the clamp is the day of the site. A caller who is not an owner and not a viewer of the site gets `err` with "not authorized" for a private site, and every caller gets the same `err` for a site that does not exist, so the answer does not reveal which site IDs exist. This check runs before the range check. It then returns `err` with "invalid range" if `from` is greater than `to`. Days older than the retention are not returned. Every method that can fail returns `variant { ok: ...; err: text }` (`variant { ok; err: text }` for a method that returns nothing), so a caller reads `ok` or `err` and the call does not trap. Each Result type has its own name in `canister/analytics.did` (`UnitResult`, `StatsResult`, `FilteredStatsResult`, `PrincipalsResult`, `HourRowsResult`, `SiteHoursResult`, `SiteInfosResult`, `NatResult`, `RawHitDaysResult`, `RealtimeResult`, `ResourcesResult`), so adding a method does not rename the others.

`total` and each row of `days` have `bounces`. The bounce rate is bounces divided by sessions. The rows of `paths`, `referrers` and the other lists still have no bounces; only `pages` and `exitPages` do.

`durations` returns rows `{ day; seconds }` in ascending day order, one for each day in the same clamped range as `days` that has a duration sum. A session's duration runs from its first to its last page view in whole seconds. A session with one page view contributes 0, and a day with a sum of 0 still has a row. A session ends after 30 minutes without a page view or at the local midnight of the site. The last page of a visit counts for 0 seconds because the time spent on it is unknown, the first page view after the local midnight starts a new session on the new day, and days before the upgrade that added visit duration have no row. Average visit duration is the sum of `seconds` divided by the sum of `sessions` from `days` for the same days.

`pages` and `exitPages` have rows `{ key; views; sessions; exits; bounces }`, one per path key of the `paths` list of the range (a capped path is under "(other)"). `views` and `sessions` are the counts of the path; `exits` are the sessions whose last page view was on that path, and `bounces` the sessions with exactly one page view, on that path; both are 0 when the path has none. `pages` is sorted by views descending, then key ascending. `exitPages` has only the rows with exits above 0, sorted by exits descending, then key ascending. Each has at most 100 rows. The bounce rate of a page is its bounces divided by its sessions, the sessions whose first page view was on that path; a page with 0 sessions has no rate.

The bounce count is correct from the first full day of the site after the canister was upgraded to the version that counts bounces. Days before that give 0 bounces. The day of that upgrade gives too few, because sessions that began before the upgrade are not counted as bounces.

`rejected` is the number of beacons for the site that received HTTP 429 because of the visitor limit, on the days of the site in the requested range, within the retention window. It misses most of the beacons over the site limit: the query call refuses them, and a query cannot store a count. Days before the upgrade that starts counting 429 answers contribute 0.

`engagement` has one row `{ key; seconds; depth; count }` for each row of `pages` that has engagement data in the range, in the order of `pages`; a page without data has no row. Average time on page is `seconds` divided by `count`, and average scroll depth is `depth` divided by `count`, in percent. Only `tracker.auto.js` sends the engagement beacon, so the list is empty for a site that uses `tracker.js`. `filtered_stats` does not return it.

`events` has one row per event name, the 100 with the most events: `name`, `count` (the number of times the event happened) and `visitors` (the distinct visitors of the event per day, summed over the range like the other visitor numbers).

`eventDays` is the per-day series: rows `{ day; name; count; visitors }` for the first 10 events of `events`, only for days on which the event happened, ascending by day and then by name.

The rate of an event is its visitors divided by the visitors of the same day (`days`) or of the range (`total.visitors`). It is absent when the event has 0 visitors (counts stored before event visitors were counted) or the day or range has no visitors. In a range that includes days before the upgrade, the rate counts only the event visitors since then.

`countries` has rows like `timeZones`, with the same sort: the daily page views, sessions and visitors per country key. Custom events do not count.

The stats of a range read the rollup of each month whose closed days are all in the range, and the stored days for the rest.

`canister/bench/stats-year.bench.mo` measures the stats of a full year for one site with 1000 keys in each list every day, and 250 countries each day. CI runs it with `mops bench` and fails above 2 billion instructions. Each day also has 1000 per-page counts. It measures about 0.72 billion instructions with the month rollups and about 6.0 billion without them, which is over the 5 billion limit of a query.

An owner can always call it. A viewer of the site can call it. Anyone can call it for a public site.

`delete_site_data(site)` deletes every stored day of a site. Only an owner can call it. It keeps the site and its public flag.

### Filtered stats

`filtered_stats(site, from, to, filters, recut)` is a query that counts the raw rows of the last 90 days, kept only to answer filters. `filters` is a list of `{ dimension; keys; op }`. `dimension` accepts the standard names `path`, `entryPage`, `referrer`, `utmSource`, `utmMedium`, `utmCampaign`, `ref`, `device`, `browser`, `os`, `language`, `timeZone`, `country`, `event` and `goal`, or `prop:<name>` for a custom event property. Dimensions are case-sensitive, and `keys` holds 1 to 64 texts. A dimension occurs at most once, whatever its `op`. An empty list is valid and filters nothing. The result has the fields of `stats` (`total`, `days`, `durations`, the 12 dimension lists (with `countries`), `events`, `pages`, `exitPages`; no `eventDays` and no `rejected`) and also `firstDay`, `partial` and `hours`. `from` and `to` are returned as given. `firstDay` and the read range are days of the site. `recut` is an optional `bool`, the last argument. A caller that does not send it (or sends null or false) gets the result as before.

With `recut` true, the canister groups the rows by the local day of the current zone of the site (no zone means offset 0) from their exact time, the block start plus the minute of the row (`block.start + minute * 60`), and not by the day of their block. `from`, `to`, `days`, `durations` and `firstDay` are then days of the current zone; `from` and `to` are returned as given. `firstDay` is the first day of the current zone that starts at or after the start of the oldest kept block of the site (absent when the site has no block), and the read range is `max(from, firstDay)` to `min(to, today)`. `hours` is unchanged: it is the `hours` of the same call without `recut`. The errors and the row limit are the same: "invalid filter", and "range too large for a filter" when the blocks read hold more than `Hits.maxScanRows` rows, before any row is read. The limit counts every block read, which can include a block at each edge of the range. `partial` is true when a block read is `full`.

The counting rule: a visitor number and a session number are valid only inside one block, so with `recut` each new day counts the distinct pairs of block and visitor number (and of block and session). A visitor whose block is cut in two new days counts in both days. A bounce stays a session with exactly one page view in its whole block.

`op` is `opt variant { is; isNot; contains }`. A missing `op` (a caller that does not send the field, or sends null) means `is`, as before. For the row dimensions (`path`, `entryPage`, `referrer`, `utmSource`, `utmMedium`, `utmCampaign`, `ref`, `device`, `browser`, `os`, `language`, `timeZone` and `country`):

- `is`: the key of the row is one of the keys of the filter; a key that the lookup table of a day does not hold matches no row of that day.
- `isNot`: the key of the row is none of the keys; a key that a day does not hold excludes nothing.
- `contains`: the key of the row, lowercased, contains at least one key, lowercased, as a substring. For `country` the key text is the stored code (for example "DE", or "(none)").

The `entryPage` dimension: the key of a row is the path of the first page view of its session (the same visitor and session number, on that day). A row with visitor number 0 has no session, so no entry page: it does not match `entryPage` with `is` or `contains`, and it matches `entryPage` with `isNot`.

For the session dimensions (`event`, `goal` and `prop:<name>`, described below):

- `is`: the session holds a matching row (the rule below).
- `isNot`: the session holds no matching row; a row with visitor number 0 matches.
- `contains`: the session holds an event row whose event name (not the `name:value` form) for `event`, whose goal name for `goal`, or whose property value for `prop:<name>`, contains a key, ignoring case.

With `op` `contains`, every key is 1 to 100 characters, else the filter is invalid. The same rules hold in `filtered_stats`, `funnel`, `conversions` and `event_props`.

Without `op` (or with `is`), a row matches a filter when its key in that dimension is one of the keys of the filter; a key that the lookup table of a day does not hold matches no row of that day. A row counts when it matches every filter. The `event` filter works on the session: a row matches when its visitor number is not 0 and its session (the same visitor and session number on that day) holds at least one event row whose name equals a key, or whose `name:value` equals a key (a value that is not empty; a key `name:` matches nothing). The list `events` has one row per event name, so a key `name:value` filters on the event but the row still reads `name`.

Like `event`, `prop:<name>` filters at the session level. The name must be 1 to 32 characters from `A-Z`, `a-z`, `0-9` and `_`, and the keys are stored property values. For example, `{ dimension: "prop:plan", keys: ["pro"] }` matches rows in sessions that contain an event with `plan=pro`. A row without a session cannot match a property filter. When you combine property filters, each can match a different event in the same session.

The `goal` filter also works on the session, like `event`. Its keys are goal names of the site (see "Goals"): a row matches when its visitor number is not 0 and its session (the same visitor and session number on that day) holds at least one row that matches one of the goals named by the keys. A key that is not a goal of the site is ignored, and when no key names a goal no row matches. It is combined with the other filters like them (a row must match all of them).

The call checks in this order and stops at the first failure: (1) the access rule of `stats`, `err` "not authorized", also for a site that does not exist; (2) `from` greater than `to`, "invalid range"; (3) a filter that breaks the rules above, "invalid filter"; (4) more than `Hits.maxScanRows` rows in the days of the range, "range too large for a filter", before any row is read. It never traps.

Only the raw rows of the last 90 days exist. The read range is `max(from, firstDay)` to `min(to, today)`, with `firstDay` the oldest day of the site that has rows for the site (`null` when it has none); when `from` is before `firstDay` the count starts at `firstDay`, and the dashboard reads `firstDay` to tell the user. `days` has one row for each day with rows in the read range, ascending, with zero rows included. `partial` is true when a day of the read range is `full` (more than 500000 hits, so rows were dropped). `hours` has one row for each hour (24 or 48 rows) when the read range is 2 days or less, and is empty otherwise. `hours` is `day * 24 + i`, with `i` the hour since the local midnight of the site; a 25th hour of a day is counted in the last row, so the hours of a day add up to its `days` row.

The counting rules, for the matching rows of a day: a page view is a row without an event name. `views` are the matching page views. `visitors` are the distinct visitor numbers of those page views, summed over the days. `sessions` are the distinct sessions of them. `bounces` are the matching sessions that have exactly one page view in the whole day. A row with visitor number 0 (no session) counts as a view only. In a dimension list, `views` are the matching page views with the key, `visitors` as above, and `sessions` the matching sessions whose first matching page view has the key. In `events`, `count` is the matching event rows and `visitors` their distinct visitors per day, summed. `pages` has a row for each path key: its views and sessions, `exits` are the matching sessions whose last page view of the day (any, not only a matching one) has that path and matches the filters, and `bounces` the matching sessions whose single page view has that path. Sorting and the limit of 100 rows are those of `stats`. With an empty filter list `total` and `days` equal those of `stats` for the same days, and so do the lists, except that `events` gives the event name without its value.

`durations` has one row for each day in `days`, including a sum of 0 when there are no matching sessions. Each session with a matching page view contributes the difference between the recorded minutes of its first and last page views in the whole day. The sum is returned in seconds with one-minute precision.

`Hits.maxScanRows` is 100000. The scan costs instructions in proportion to the rows and the keys of every day, and a query has 5 billion of them. `canister/bench/filtered-stats.bench.mo` builds one site with 90 days of 100000 rows in total, 1000 keys in each dimension of each day, and measures the call with a `path` filter and an `event` filter of 64 keys each: about 1.82 billion instructions. CI runs it with `mops bench` and fails above 2 billion. The `conversions` row of the same bench (the same two filters and 20 goals: 10 `#event` goals, 5 exact `#path` goals and 5 prefix goals) measures about 1.69 billion instructions, and CI fails it above the same 2 billion. The same scan with no filter, where every row matches, takes about 4.5 billion. Above 100000 rows in the days of the range the call gives "range too large for a filter"; a shorter range, which holds fewer rows, still works.

#### Event properties

`event_props(site, from, to, event, filters)` reads the last 90 days of raw hits and groups the stored properties of an event by name and value. Pass the stored event name, such as `signup`, even if the event also had a value. It accepts the same filters as `filtered_stats`, including `prop:<name>`. With filters, it counts event rows in sessions with at least one page view that matches all the filters. With an empty filter list, all rows for that event count, including those without a session.

The access rule is the same as for `stats`. Anyone can read a public site. Owners and the site's viewers can read a private site. The query returns `err` at the first failed check, in this order.

1. "not authorized" if the caller cannot read the site or the site does not exist.
2. "invalid range" if `from > to`.
3. "invalid filter" if the filter list breaks the rules above.
4. "range too large for a filter" if the days in range hold more than 100000 raw rows, checked before any row is read.

The `ok` result has `firstDay`, `partial` and `props`. As in `filtered_stats`, `firstDay` is the oldest kept raw-hit day for the site (absent if there is none), and `partial` is true when any block in the read range is full. `props` contains one `{ name; values }` group per matching property name, sorted by name ascending. Each `{ value; count; visitors }` row gives the number of matching event rows with that value and their distinct visitors per day, summed over the range. Rows without a session add zero visitors. Values sort by count descending, then by value ascending, with up to 100 values per property.

The `event_props` row in `canister/bench/filtered-stats.bench.mo` measured 1,396,058,872 instructions over 90 days and 100000 raw rows, with 8 properties per event row and the path and event filters above. CI fails the benchmark above 2 billion instructions.

### Goals

A goal is a named outcome of a site: `{ name; kind; currency }`. `kind` is `#event` with the name of a custom event, or `#path` with a path key. An `#event` goal matches the custom events with that name. A `#path` goal matches page views with that path key; a text ending in `*` matches each path key that starts with the text before the `*`. The text is stored as given. `currency` is null or three letters A to Z (for example "EUR"); when set, `conversions` sums the revenue of the goal's conversion rows whose currency matches `currency` (no currency conversion).

An owner sets the goals of a site with `set_goals(site, goals)`. It replaces the whole list (an empty list clears it) and returns `#ok`. `list_goals(site)` is a query with the access rule of `stats`; it returns the goals in the order they were set. A site has at most 20 goals. `set_goals` returns `err` with these texts, checked in this order: "not an owner" for a caller that is not an owner, "unknown site" for a missing site, "too many goals" for more than 20, then goal by goal in list order: "invalid goal name: <name>" (a name has 1 to 64 characters; characters are counted, not bytes), "duplicate goal name: <name>" (a name used earlier in the list; case-sensitive) and "invalid goal currency: <currency>". A rejected call keeps the old list. `remove_site` deletes the goals of the site; `delete_site_data` and `add_site` on an existing site keep them. The goals are kept in a stable var that starts empty on the upgrade that adds it.

`conversions(site, from, to, filters)` is a query with the access rule of `stats`: "not authorized" first, then "invalid range" when `from > to`, then the checks of `filtered_stats` ("invalid filter", and "range too large for a filter" above `Hits.maxScanRows` rows in the days of the range, before any row is read). It counts the raw rows, so it covers the last 90 days only, and `filters` are the filters of `filtered_stats` (including `goal` and the session-level `prop:<name>`). The result is `{ firstDay; partial; visitors; goals }`. `firstDay` and `partial` are those of `filtered_stats`. `visitors` are the visitors of the filtered range, equal to `total.visitors` of `filtered_stats` for the same arguments. `goals` has one row `{ name; conversions; visitors; currency; revenue; revenueCount }` for each goal of the site, in the stored order, also when its counts are 0; a site without goals gives `[]`. `currency` is the goal's currency (null for a goal without one). When `currency` is set, `revenue` is the sum (in thousandths of a unit) of the amounts of the conversion rows whose revenue currency equals `currency`, and `revenueCount` is the number of those rows (both 0 when no row has matching revenue); rows with another currency or without revenue still count as conversions, with no currency conversion. When `currency` is null, both `revenue` and `revenueCount` are null.

A session matches the filters when it holds at least one page view that `filtered_stats` counts with them; with an empty filter list every row counts, rows without a session too. For each goal, `conversions` are the rows that match the goal and are in a session that matches the filters, and `visitors` are the distinct visitor numbers of those rows within a day, summed over the days (a row without a session adds no visitor). A `#event` goal matches a custom event row with that name. A `#path` goal matches a page view row with that path key; when the key ends with `*`, a page view matches when its path key starts with the key without that last `*` (`*` alone matches every page view, `/docs/*` matches `/docs/` and `/docs/a/b`); a `*` anywhere else is a literal character. The canister resolves each goal once per day block to the path ids and event name ids it matches, so a row costs the same with 1 or 20 goals. The conversion rate is the visitors of a goal over the `visitors` of the range; the canister does not divide, the dashboard does.

### Funnels

A funnel is a named sequence of steps of a site: `{ name; steps }`. Each step is `#event` with the name of a custom event, or `#path` with a path key, and matches rows like a goal does (see "Goals"): an `#event` step matches the custom events with that name; a `#path` step matches page views with that path key, and a text ending in `*` matches each path key that starts with the text before the `*` (`*` alone matches every page view; a `*` elsewhere is literal). The step texts are stored as given. A funnel has 2 to 8 steps, a site has at most 10 funnels, and a funnel name has 1 to 64 characters and is unique in the site.

An owner sets the funnels of a site with `set_funnels(site, funnels)`. It replaces the whole list (an empty list clears it) and returns `#ok`. `set_funnels` returns `err` with these texts, checked in this order: "not an owner" for a caller that is not an owner, "unknown site" for a missing site, "too many funnels" for more than 10, then funnel by funnel in list order: "invalid funnel name: <name>" (characters are counted, not bytes), "duplicate funnel name: <name>" (a name used earlier in the list; case-sensitive) and "invalid funnel steps: <name>" (fewer than 2 or more than 8 steps). A rejected call keeps the old list. `list_funnels(site)` is a query with the access rule of `stats` ("not authorized"); it returns the funnels in the order they were set. `remove_site` deletes the funnels of the site; `delete_site_data` and `add_site` on an existing site keep them. The funnels are kept in a stable var that starts empty on the upgrade that adds it.

`funnel(site, name, from, to, filters)` is a query that counts, for the stored funnel `name`, the visitors that reach each step. It reads the raw rows, so it covers the last 90 days only. It has the access rule of `stats` and returns `err` at the first failed check, in this order: "not authorized" (also for a missing site), "invalid range" (`from > to`), "unknown funnel" (no funnel with that name in the site; names are case-sensitive), "invalid filter", and "range too large for a filter" (more than `Hits.maxScanRows` rows in the days of the range, checked before any row is read). It never traps. `filters` are those of `filtered_stats`, and `firstDay`, `partial`, "invalid filter" and the row limit are those of `filtered_stats` without `recut`.

The result is `{ firstDay; partial; visitors }`. `visitors` has one entry per step, in step order: entry i is the number of visitors that reached step i+1.

The counting rules, for each block (one site, one day):

- A step matches rows as a goal does (see "Goals"): `#event` matches a custom event row with that name, `#path` a page view row with that path key (with the `*` rule above).
- The rows of a block are read in time order (the stored order). Rows with visitor number 0 are ignored.
- Each visitor starts at 0 steps. For each row of the visitor, in order: when the visitor has reached r steps (r below the number of steps) and the row matches step r+1, the visitor has r+1. One row advances at most one step, so each step needs its own row, and a row that matches a later step before the earlier steps are reached does nothing.
- With an empty filter list every visitor (number not 0) is in the funnel. Otherwise a visitor is in the funnel in a block when at least one page view row of that visitor in that block is a row that `filtered_stats` counts with the filters (every filter matches; `event`, `goal` and `prop:<name>` work on the session, as in `filtered_stats`).
- `visitors[i]` is the sum over the blocks of the visitors in the funnel that reached at least i+1 steps.

A funnel does not cross midnight: a visitor number is valid only inside its day, so a visitor who does step 1 before midnight and step 2 after reaches only step 1 (and counts again on the new day if they start over).

The `funnel` row in `canister/bench/filtered-stats.bench.mo` (a funnel of 8 steps with the path and event filters above, over 90 days and 100000 raw rows) measures 1,194,418,570 instructions in `mops bench`. CI fails the benchmark above 2 billion instructions.

## Hourly

`hourly(site, fromHour, toHour)` returns one row (`hour`, `views`, `sessions`, `visitors`, `bounces`) for each stored hour from `fromHour` to `toHour`, both included, ascending by hour. Hour numbers are the Unix time in hours (`floor(unix ms / 3600000)`). It has the same access rule and the same `err` with "not authorized" as `stats`, checked first. It then returns `err` with "invalid range" if `fromHour` is greater than `toHour`. Hours without a page view are absent, not returned as zero rows, and so are hours older than the last 192.

## Overview

`overview(fromHour, toHour)` returns the hourly totals of every site the caller may read in one call: an entry `{ site, hours }` per site, in the order of the stored site list. An owner gets all sites. A caller who is not an owner gets the public sites (the same sites as `list_public_sites`) plus the sites they view, without duplicates; the anonymous caller gets only the public sites. It never returns `err` with "not authorized". `hours` holds the same rows `hourly` returns for that site, ascending, without hours that had no page view and without hours older than the last 192. A readable site without data in the range is still returned, with `hours = []`. It returns `err` with "invalid range" if `fromHour` is greater than `toHour`. The dashboard uses it to show all sites with one call.

## Live visitors

`live(site)` returns how many different visitors sent a page view in the last 5 minutes, counted by the daily visitor hash. Custom events do not count. The count starts again from 0 at the local midnight of the site. It has the same access rule and the same `err` with "not authorized" as `stats`.

The canister also keeps page views and visitors for each minute of the last 30 minutes, per site. Only counts are stored (no visitor hashes), minutes older than 30 are dropped, and the totals are empty after the upgrade that adds them. A visitor counts once in a minute, however many pages they view in it. Custom events do not count.

`realtime(site)` returns `{ live; minutes }`. `live` is the same number as `live(site)`. `minutes` has exactly 30 rows `{ minute; views; visitors }`, ascending, for the minutes now-29 to now (`minute` = floor(unix ms / 60000); the last row is the current, unfinished minute), with zero rows for minutes without page views. It has the same access rule and the same `err` with "not authorized" as `stats`.

For this count only, the canister keeps the visitor hashes of the last minutes, at most 20000 per site, and drops them at the local midnight of the site.

## Sites

An owner adds a site with an ID and its allowed origins using `add_site`. Calling it again with an existing ID replaces the origins of that site. `list_sites` lists the sites and `remove_site` removes one, together with its public flag, its path patterns, its goals, its viewers and all its stored data. `add_owner(p)` and `remove_owner(p)` change the owner list (the dashboard uses the setup code and invite links for this, see [Access](#access)). An owner or a controller can call them; anyone else gets `err` with "not an owner". `add_owner` rejects the anonymous principal (`err` "invalid owner") and does nothing if the principal is already an owner. `remove_owner` does nothing if the principal is not an owner, and the last owner cannot be removed (`err` "cannot remove the last owner"). An owner may remove themself. Only a controller can replace the whole list with `set_owners`; anyone else gets `err` with "only a controller can set owners". `add_site` returns `err` for an invalid ID or origin, and `list_sites`, `remove_site`, `set_site_public` ("unknown site" for a missing site) and `delete_site_data` return `err` with "not an owner" for a caller that is not an owner.

`system func inspect` rejects the admin update calls (`add_owner`, `remove_owner`, `set_owners`, `add_site`, `remove_site`, `set_site_public`, `set_path_patterns`, `set_goals`, `set_funnels`, `set_site_time_zone`, `delete_site_data`, `add_viewer`, `remove_viewer`, `create_invite` and `revoke_invite`) with "not an owner" before they run when the caller is neither an owner nor a controller. It also rejects `claim_owner` and `print_setup_code` when the canister has an owner, `accept_invite` when no invite is open, and each of the three for the anonymous caller or for an argument of more than 128 bytes. The beacon endpoint (`http_request_update`, with its beacon check) and the queries stay open.

The public query `version()` returns the release version, the `version` of `tracker/package.json` (for example `0.1.0`, without a leading `v`). The file `canister/src/Version.mo` carries it into the canister.

```sh
icp canister call -e ic analytics version '()' --query
```

An owner can mark a site public with `set_site_public`. `list_sites` shows the flag, and the stats, goals, funnels, event properties and revenue of a public site are open to every caller.

An owner sets the path patterns of a site with `set_path_patterns(site, patterns)`. It replaces the whole list (an empty list clears it) and `list_sites` shows the list as `pathPatterns`. It returns `err` with "not an owner" for a caller that is not an owner, "unknown site" for a missing site, "invalid path pattern: <pattern>" for the first invalid pattern, and "too many path patterns" when more than 50 remain after exact duplicates are dropped (the first one is kept). `add_site` on an existing site and `delete_site_data` keep the patterns; `remove_site` drops them. The rules are in "What the canister stores".

## Time zone

An owner sets an IANA time zone for each site in the settings, or with `set_site_time_zone(site, zone, offsets)`. `site_time_zone(site)` reads it, with the access rule of `stats`. A site with no zone is in UTC.

The canister has no time zone database and must not get one. The dashboard computes the UTC offsets of the zone with the browser's `Intl`, for now and the next 10 years, and sends them with the name. The rules:

- `offsets` has 1 to 48 entries `{ from; minutes }`, with `from` (Unix seconds) ascending and `minutes` from -840 to 840. The first entry is not in the future.
- The name has 1 to 64 characters.
- The `err` texts are "invalid time zone" (the name) and "invalid offsets" (the table). Other errors are "not an owner" and "unknown site".

The dashboard reads `site_time_zone` to label the days and hours of the site page, to find its today and to cut the custom range. The settings page sends a new table for the same zone when the stored one has less than 5 years left. `remove_site` deletes the zone.

From the change on, the canister cuts the days of the site in its zone, at the local midnight. Days stored before stay UTC days. A site with no zone is in UTC.

A zone change resets the site (see "What the canister stores"). The day of the site never goes back. If the new local day is lower than the current day, the site keeps its current day until the new zone passes it. The stored aggregates of days before `since` stay UTC days, but `filtered_stats` with `recut` true regroups the raw hits of the last 90 days by the days of the current zone (see "Filtered stats" under "Stats").

`site_time_zone` returns the field `since`: the first day cut in the current zone, or null for a site with no zone.

## Access

The first owner uses the setup code, and other people use invite links. [Add your site](../README.md#add-your-site) has the steps. These are the canister methods:

- `has_owner : () -> (bool) query` is true when the canister has an owner. Each caller can read it. It tells nothing more about the owners.
- `claim_owner(code)` makes the caller the first owner. It works only while the canister has no owner, and never for the anonymous caller. Each failure returns `err` "invalid setup code", also for a code that is almost correct.
- `print_setup_code()` writes the setup code to the canister log again. It answers with no part of the code. With an owner it returns `err` "invalid setup code".
- `create_invite(role)` takes `variant { owner; viewer : text }` and returns `record { id; secret; expiresAt }`. Owners only. The secret has 128 random bits from `raw_rand`, like the setup code. It returns `err` "unknown site" for a viewer invite of a missing site, and "too many open invites" when 20 are open.
- `list_invites()` returns the open invites (`id`, `role`, `createdBy`, `createdAt`, `expiresAt`, in nanoseconds) without their secrets. `revoke_invite(id)` ends one. Owners only.
- `accept_invite(secret)` gives the caller the role and ends the invite. Each failure (a wrong, used, ended or revoked secret, or the anonymous caller) returns `err` "invalid invite". A caller who has the access already keeps it, and the invite ends also then. Only the owner who made an invite can open it and keep it open: the answer then has `used = false`.

The canister writes the setup code to its log, and nothing else that is secret: an invite secret is never in the log.

## Viewers

An owner can add viewers to a site. A viewer is an Internet Identity principal that may read that site only: `stats`, `filtered_stats`, `hourly`, `live`, `realtime`, `conversions`, `funnel`, `event_props`, `list_goals`, `list_funnels`, `site_time_zone`, and that site in `overview`. A viewer cannot call `list_sites` or change anything; those calls return `err` with "not an owner". For any other site, a viewer is treated like any other caller.

- `add_viewer(site, p)` adds `p` as a viewer of `site` and returns `variant { ok; err: text }`. The checks run in this order: `err` "not an owner" for a caller that is not an owner, "unknown site" if the site does not exist, and "invalid viewer" if `p` is the anonymous principal. It returns `ok` and does nothing if `p` is already a viewer.
- `remove_viewer(site, p)` removes `p` and returns `variant { ok; err: text }`: `err` "not an owner" for a caller that is not an owner, otherwise `ok`, also if `p` is not a viewer.
- `list_viewers(site)` returns `variant { ok: vec principal; err: text }`: `err` "not an owner" for a caller that is not an owner, otherwise `ok` with the viewers of the site in the order they were added.

Only an owner can call these three methods. Any other caller, including a controller that is not an owner, gets "not an owner", and this check runs first.

`remove_site` also removes the viewers of the site. `delete_site_data` keeps them. The viewers are kept in a stable var added in this release. An upgrade keeps them and leaves the existing data unchanged.

- A site ID is 1–64 characters of `a-z`, `0-9` and `-`.
- Origins are stored lowercase without a trailing slash, as `scheme://host[:port]`.

## AI agents

The app can publish an architecture manifest of the ICP service discovery at `/.well-known/ic-architecture` (JSON with no file extension). The file names one canister, the analytics canister, and points to its `get_api_doc` query. An AI agent with an ICP connector uses it to find the canister.

The manifest is off by default. No build writes the file, and the app does not serve it, unless the operator turns it on. To turn it on, set `AGENT_MANIFEST=on` in the environment of the build of the app (for our production app: add `AGENT_MANIFEST: on` to the `env` of the deploy job in `.github/workflows/deploy.yml`). The build must also have `ANALYTICS_CANISTER_ID`. To turn it off again, remove the variable and deploy.

Read this before you turn it on: publishing the file opts the app in to ICP MCP, and it is the acceptance of the ICP MCP App Operator Terms by the operator of the app (https://internetcomputer.org/icp-mcp/app-operator-terms/).

The file gives no new access. It holds only the canister ID, which the page already shows. A private site still needs the identity of an owner or a viewer, and a public site is open as before (see "Stats").

## Cycles

On a cloud engine the cycle balance of the canisters is 0 and stays 0. There is nothing to top up. `icp canister status analytics -e ic` shows the memory of the canister, with `Cycles: 0`.

The owner-only query `resources()` returns `variant { ok: Resources; err: text }`, where `Resources` is `{ cycles; stableMemoryBytes; memoryBytes; memoryLimitBytes; lowMemory }`. These are the cycle balance (on an engine `cycles` is 0), the IC stable memory size in bytes and the Wasm main memory size in bytes. With enhanced orthogonal persistence, the stored data lives in Wasm main memory, so `memoryBytes` grows with the data. Any caller outside the owner list, including a controller who is not an owner, gets `err` with "not an owner". The output of the call below is wrapped in `variant { ok = record { ... } }`. `memoryLimitBytes` and `lowMemory` are explained in [Memory](#memory).

```sh
icp canister call -e ic analytics resources '()'
```

A signed-in owner sees the memory in the Canister section of `/settings/`. With a balance above 0, the section also shows the cycles, for example `5.00 T cycles`. On an engine it shows no cycles.

### On a normal application subnet

A canister there needs a cycle balance. When the balance falls to the freezing threshold, the IC freezes the canister and rejects calls, and at zero it is deleted with its data. Watch the balance with `icp canister status analytics -e ic`. This product does not set a threshold.

## Memory

`memoryBytes` is the Wasm main memory. With enhanced orthogonal persistence it holds the stored data. The runtime reserves it in large steps, so it also counts free space: a new install can show 192 MiB after about 50 page views. It never shrinks, but when you delete data, the freed room inside it is reused.

`canister/canister.yaml` sets `wasm_memory_limit: 3gib` (3 GiB) and `wasm_memory_threshold: 256mib` (256 MiB). They match `memoryLimitBytes` and `memoryReserveBytes` in `canister/src/Health.mo`.

The canister guards itself: when the heap plus 256 MiB reaches the limit, each beacon gets HTTP 503 ("service unavailable") and is not stored or counted. Owner calls keep working, so you can still delete data. `resources()` shows the state: `memoryLimitBytes` is the limit and `lowMemory` is true while the guard is on. The IC also calls the canister's `lowmemory` hook, which writes one line, `low memory: <memory bytes> of <limit> bytes used`, to the canister log. Read it with `icp canister logs analytics -e ic`.

Dashboard warning: owners see a banner on each dashboard page when the memory used reaches 80 % of `memoryLimitBytes`, or while the guard is on (`lowMemory`). The banner links here.

What to do:

- Delete the data of sites you no longer need in Settings.
- Or raise the limit: change `wasm_memory_limit` in `canister/canister.yaml` and `memoryLimitBytes` in `canister/src/Health.mo` (and, if needed, the threshold and `memoryReserveBytes`), then upgrade (see [Upgrade](../README.md#upgrade)).

`icp canister settings update analytics -e ic --wasm-memory-limit <size>` alone is reset by the next deploy, and the guard does not see it.
