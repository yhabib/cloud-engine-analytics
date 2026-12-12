# Implementation plan

Target: `cloud-engine-analytics`, `app/` (Preact + Vite + TS). No new dependency, no chart library, no router. Each PR is about 300 changed lines or fewer, without tests and generated files. Validation for each PR: `bash scripts/ci.sh`.

Line counts are estimates from the current files.

## Rules for all PRs

- The start JS budget of `site/index.html` is 141 kB gzip with about 5 kB free (`app/size-check.mjs`). New parts that are not on the first screen load lazily, like `Help.tsx` does today (`app/src/site/SitePage.tsx:250-286`). The CSS budget is 30 kB.
- The e2e suite asserts on visible text and on class names (37 spec files in `app/e2e/`). Before a PR changes a string or a class, grep `app/e2e` and `app/src/**/*.test.ts` for it.
- No competitor name in any copy.
- Each PR adds before and after screenshots (light, dark, 1440 px, 390 px).

## Order and dependencies

```
PR 1 tokens ──┬─ PR 2 chart marks ── PR 3 tooltip ── PR 4 drag zoom
              ├─ PR 5 tiles and sky spacing ── PR 6 control bar ──┬─ PR 6b comparison menu
              │                                                  └─ PR 15 filter menu ── PR 16 is not, contains
              ├─ PR 7 rows ── PR 8 places and devices
              │            └─ PR 9 goals, funnel, events
              ├─ PR 10 notes
              ├─ PR 11 /sites list
              ├─ PR 12 header and settings
              ├─ PR 13 command palette
              └─ PR 14 load states
```

PR 1 goes first. After it, these chains are independent of each other and can run in parallel: {2, 3, 4}, {5, 6, 6b, 15, 16}, {7, 8, 9}, {10}, {11}, {12}, {13}, {14}. Inside a chain the order is fixed.

Approved by the owner: the `/sites` list (PR 11), the period as a segmented control (PR 6), today's visitors as the divisor of the event rate (PR 9).

Also approved by the owner: an optional `op` (`is`, `isNot`, `contains`) in the public `Filter` type, and an entry page filter dimension in the canister (PR 16).

---

## PR 1. `refactor(app): one token set and one type scale` (about 220 lines)

Independent. All others depend on it.

- `shared/styles/tokens.css`: add `--dash-wash`, `--dash-wash-2`, `--dash-field`, `--dash-pop`, `--dash-pop-shadow`, `--dash-accent-ink`, `--dash-accent-wash`, `--dash-warn`, `--dash-bar-prev`, `--dash-bar-partial`, `--dash-map-lo`, `--dash-map-hi`, the type steps `--t-12` to `--t-40` and the spacing steps. Change `--dash-ink-3` to `#66635b` / `#99958b` and `--dash-up` to `#146c36` / `#5fcf97`. Point `--color-bg`, `--color-surface`, `--color-surface-2`, `--color-text`, `--color-text-muted`, `--color-border` at the warm values, so inputs, buttons, dialogs and tables match the page with no change in their files.
- `shared/styles/input.css`, `shared/styles/button.css`: focus ring and caret from the accent, press scale.
- `shared/styles/base.css`: selection, scrollbar colours, `tabular-nums` helper.
- `app/e2e/colours.spec.ts`: update the expected values (test, not counted).

The landing page reads the same token file. Check `landing/` screenshots in this PR. If the landing must not change, scope the `--color-*` overrides to `.dash`.

## PR 2. `feat(chart): thin bars, paired comparison, partial bucket` (about 260 lines)

Depends on PR 1.

- `app/src/lib/plot.ts`: cap the bar width at 24 px (11 px when compared), return the slot width, add `previousBars`. Round the data end only.
- `app/src/site/Chart.tsx`: draw bars as paths (4 px top radius), draw the previous period as bars in the same slot, mark the partial bucket, draw realtime as bars. Remove the `plot-chart--scrub` dim.
- `app/styles/plot.css`: `.plot-bar--prev`, `.plot-bar--partial`, grow animation only when the change came from a pointer, reduced-motion rule.
- `app/src/site/ChartPanel.tsx`: legend line under the axis (period, period before, "Today so far", note).
- Tests: `app/src/lib/plot.test.ts`, `app/e2e/site-chart.spec.ts`.

## PR 3. `feat(chart): tooltip at the pointer` (about 240 lines)

Depends on PR 2.

- New `app/src/site/ChartTip.tsx`: date, value, previous value, change, top source, top page, note text. It takes the data that `DayDetails` loads today.
- `app/src/site/Chart.tsx`: slot band, tooltip position (top of the plot, flips side, above the plot on touch), accent only for the scrubbed bar. Give spikes their own mark (ink ring), not the accent.
- `app/src/site/ChartPanel.tsx`: remove the `#spike` paragraph, keep its `aria-live` text for screen readers.
- `app/styles/plot.css`: `.plot-tip`, `.plot-band`.
- Tests: `app/e2e/site-chart.spec.ts`, `app/e2e/site-details.spec.ts`.

## PR 4. `feat(chart): drag across days to zoom` (about 180 lines)

Depends on PR 3.

- `app/src/site/Chart.tsx`: pointer capture, brush rectangle, readout, release calls `actions.selectCustomRange`. Mouse and pen only.
- `app/src/lib/plot.ts`: `brushRange(startIndex, endIndex, series)`, pure.
- `app/src/site/ChartPanel.tsx`: "Back to 30 days" link when the period is custom, hint text.
- `app/styles/plot.css`: `.plot-brush`.
- Tests: `app/src/lib/plot.test.ts`, one case in `app/e2e/site-chart.spec.ts`.

## PR 5. `ux(site): tiles without sparklines, tighter upper part` (about 200 lines)

Depends on PR 1. Independent of the chart chain.

- `app/src/site/MetricRow.tsx`: remove the sparkline, add "from <previous value>" after the change, move the two footnotes to `title` and a foot line under the chart.
- `app/src/lib/tile-change.ts`: return the previous value text.
- `app/styles/metric-row.css`, `app/styles/say.css` (sentence 40 px, 28 px under 900 px, reserved two lines on mobile), `app/styles/dashboard.css` (spacing of the sky), `app/styles/plot.css` (height 300 px).
- `app/src/site/Header.tsx`: second line in words ("Up 19% on the 30 days before. The best day was …"), from `app/src/lib/headline.ts`.
- Tests: `tile-change.test.ts`, `headline.test.ts`, `site-header.spec.ts`, `visitors-note.spec.ts`, `mobile.spec.ts`.

## PR 6. `feat(site): sticky control bar with the period` (about 240 lines, was 280)

Depends on PR 5. Changed in round 2: the Compare switch and the filter chips moved to PR 6b and PR 15.

- New `app/src/site/ControlBar.tsx`: period segmented control (from `RANGES` in `shared/range.ts`), a slot for the comparison menu, a slot for the Filter button, the live count. Sticky, with a sentinel for the stuck style.
- `app/src/site/Live.tsx`: moves into the bar, soft ring on the dot.
- `app/src/site/Header.tsx`: the period token leaves the sentence (the phrase stays as text). Site and metric tokens stay.
- `app/src/site/ChartPanel.tsx`: the Compare switch moves into the bar as it is (PR 6b replaces it).
- `app/src/site/FilterBar.tsx`: renders inside the bar as row 2, no other change (PR 15 replaces it).
- `app/src/site/SitePage.tsx`: place the bar, draw the sky as a background of the page wrapper so the bar can stick past the horizon.
- New `app/styles/control-bar.css`, edit `app/styles/live.css`, `app/src/styles.css` (import).
- `app/src/lib/shortcuts.ts`: `1` to `6` for the metric.
- Tests: `shortcuts.test.ts`, `site-live.spec.ts`, `site-header.spec.ts`.

## PR 6b. `feat(site): comparison menu in the period control` (about 260 lines, new)

Depends on PR 6 and PR 2. No canister change: a comparison is one more read of another range.

- New `app/src/site/CompareMenu.tsx` (about 70 lines): the button "vs previous period ⌄" in the period track, and a menu with Off, Previous period, Same period last year, Custom period…. Each row shows its dates. It uses `app/src/components/Menu.tsx`.
- `app/src/lib/changes.ts`: `previousPeriod` takes a mode (`off`, `previous`, `year`, `custom`) and returns the range and its label. "Year" moves by 364 days so the weekdays match. Hour ranges: the day before, the same weekday last year, or a picked day.
- `app/src/site/store.ts`: `compare` in the state and in the URL (`?compare=year`, `?compare=2026-09-13..2026-10-12`), default `previous`. Fetch the compared range with the same calls as today (`store.ts:504-535`).
- `app/src/site/RangeDialog.tsx`: a title prop, so "Custom period…" can reuse it.
- `app/src/site/ChartPanel.tsx`: remove the old switch. The legend names the compared period.
- `app/src/site/MetricRow.tsx`, `app/src/site/Header.tsx`: hide the change and the second line when the mode is off, and name the compared period in the second line.
- `app/src/lib/shortcuts.ts`: `x` switches off and previous.
- Tests: `changes.test.ts`, `store.test.ts`, `tile-change.test.ts`, `site-chart.spec.ts`, `site-recut.spec.ts`.

If the store part passes 300 lines with `RangeDialog`, ship "Custom period…" as PR 6c.

## PR 7. `ux(report): rows are buttons, lists say their size` (about 230 lines)

Depends on PR 1.

- `app/src/site/BarList.tsx`: the whole row is the button, `aria-pressed` and a check mark for a filtered row, column heads, bar width transition.
- `app/src/components/Tabs.tsx`: tabs as small segmented buttons that never clip (wrap under the title when they do not fit).
- `app/src/site/Details.tsx`: the trigger becomes the foot link "All 48 pages →".
- `app/styles/ledger.css`: row height, hover wash, one title size, column heads. Remove the hidden scroll of the tabs.
- `app/src/site/Sources.tsx`: remove the globe icon.
- Tests: `site-filters.spec.ts`, `site-details.spec.ts`, `site-ledger.spec.ts`.

## PR 8. `feat(report): map with legend and filter, devices in three columns` (about 260 lines)

Depends on PR 7.

- `app/src/site/Places.tsx`: map and list side by side. Tabs only for Countries / Languages on the list.
- `app/src/site/WorldMap.tsx`: square-root fill between `--dash-map-lo` and `--dash-map-hi`, tooltip at the pointer, click to filter, legend.
- `app/src/lib/map.ts`: `fillShare` with the square-root scale.
- `app/src/site/Devices.tsx`: three lists (Browsers, Systems, Screens). Screens gets the segmented bar.
- `app/styles/map.css`, `app/styles/ledger.css` (three-column strip, show the share).
- Tests: `map.test.ts`, `site-places.spec.ts`.

## PR 9. `feat(report): funnel figure, revenue column, event rate` (about 220 lines)

Depends on PR 7.

- `app/src/site/Funnels.tsx`: step badge, 6 px bar, "left here" line, final rate line.
- `app/src/site/Goals.tsx`: Revenue as a column (`BarItem.second`).
- `app/src/site/Events.tsx`: Times as a column. Fix the rate above 100% in realtime. The divisor is today's visitors (approved).
- `app/src/styles.css` (the funnel rules live there today), `app/styles/ledger.css`.
- Tests: `funnels.test.ts`, `conversions.test.ts`, `site-funnels.spec.ts`, `site-goals-revenue.spec.ts`, `site-events.spec.ts`.

## PR 10. `ux(notes): notes as a list, add from the chart` (about 200 lines)

Depends on PR 1. Touches `Chart.tsx` in a small way: land it after PR 3 if both are open.

- `app/src/site/Notes.tsx`: a compact section in the report (date, text, "7 days around"), one input for today. Remove the form above the report.
- `app/src/site/ChartPanel.tsx`: remove `<Notes>` from the upper part.
- `app/src/site/SitePage.tsx`: put Notes beside Events.
- `app/src/lib/shortcuts.ts`: `n` opens the note field for the scrubbed day.
- `app/styles/notes.css`.
- Tests: `notes.test.ts`, the notes cases in `site-chart.spec.ts`.

## PR 11. `feat(sites): one list with hourly bars` (about 290 lines)

Depends on PR 1. The owner approved the list.

- `app/src/sites/SitesPage.tsx`: sentence headline from the totals, tool row, list head, the hour under the pointer.
- `app/src/sites/SiteCard.tsx`: becomes `SiteRow` (name, host or flag, 24 bars, online, visitors, change, page views). The "All sites" card becomes the sentence. New-site and silent rows.
- New `app/src/sites/HourBars.tsx` (about 40 lines). `app/src/components/Sparkline.tsx` stays for other users, or goes if none is left (a deleted file needs the owner).
- `app/src/lib/overview.ts`: page views per site and the online count, if the overview call gives them. If not, leave these two columns out and note it.
- `app/src/settings/CanisterSection.tsx` or the canister block of `SitesPage.tsx`: three meters with a meaning line (`app/src/lib/canister-status.ts`, `memory.ts`).
- `app/styles/sites.css`.
- Tests: `overview.test.ts`, `sites.spec.ts`, `sites-routes.spec.ts`, `mobile.spec.ts`.

If this passes 300 lines, move the Engine meters into PR 11b.

## PR 12. `feat(shell): site switcher, quiet header` (about 290 lines, was 180)

Depends on PR 1.

- New `app/src/components/SiteSwitcher.tsx` (about 110 lines): the button (favicon or monogram, name, chevron) and a menu with a search box, each site with its host and today's visitors, and "All sites" and "Add site" at the foot. The data comes from `app/src/sites/useOverview.ts`, loaded when the menu opens. The `siteMenu` of `SitePage.tsx` moves here, so the sentence token opens the same menu.
- `app/src/components/AppHeader.tsx`: place the switcher after the brand. "Jump to… ⌘K" button (opens Help until PR 13 lands), account button with the principal and a menu that holds Sign out. Nav says Sites, Settings, Docs.
- `app/src/site/SitePage.tsx`, `app/src/sites/SitesPage.tsx`: pass the site list. `S` opens the switcher.
- `app/src/components/Menu.tsx`: origin-aware entry (`@starting-style`, scale from the trigger).
- `shared/styles/shell.css`, `shared/styles/menu.css` (search row, foot row): tokens and type steps.
- If the PR passes 300 lines, move `shared/styles/dialog.css` and `app/styles/settings.css` (tokens only) to a PR 12b.
- Tests: `sign-in.spec.ts`, `settings.spec.ts`, `viewer.spec.ts`, `site-header.spec.ts`, `sites-routes.spec.ts`.

## PR 13. `feat(app): command palette` (about 280 lines)

Depends on PR 1. Best after PR 6 and PR 12, but it works without them.

- New `app/src/components/Palette.tsx`, loaded lazily: `<dialog>`, input, grouped list, arrow keys, Enter. No open animation.
- New `app/src/lib/palette.ts`, pure: builds the commands (sites, periods, metrics, compare, filters from the loaded rows, theme) and matches the query.
- `app/src/site/SitePage.tsx`, `app/src/sites/SitesPage.tsx`: `⌘K` / `Ctrl K` handler, pass the state and the actions.
- `app/src/site/Help.tsx`: add the new keys.
- New `app/styles/palette.css`, import in `app/src/styles.css`.
- Tests: `palette.test.ts`, one e2e spec, `csp.spec.ts` still green, `size-check` still green.

## PR 14. `ux(app): frame-first load and useful empty states` (about 160 lines)

Depends on PR 1. Small overlap with PR 7 in `BarList.tsx`: land after PR 7 if both are open.

- `app/src/site/SitePage.tsx`: replace "Loading…" with the frame (tiles with dashes, grid, ruled empty lists).
- `app/src/site/BarList.tsx`: empty text by case ("No visitors in this period." and a "Clear the filters" button when a filter is on).
- `app/src/site/Goals.tsx`, `app/src/site/Funnels.tsx`: the same frame while they load.
- `app/styles/ledger.css`, `app/styles/dashboard.css`.
- Tests: `smoke.spec.ts`, `site-ledger.spec.ts`.

## PR 15. `feat(site): filter menu and chips that open` (about 290 lines, new)

Depends on PR 6. Frontend only: it uses the filter that the canister has today.

- New `app/src/site/FilterMenu.tsx` (about 150 lines), loaded lazily: the dimensions on the left, a search box, and the values of the loaded report with their visitors. Dimensions come from `FILTER_DIMENSIONS` (`app/src/lib/filters.ts:7-21`): Page, Source (referrer), Campaign (the three UTM fields and `ref`), Country (time zone), Language, Browser, System, Screen (device), Goal, Event, and the event properties.
- Condition in this PR: "is" (one or more values, the canister takes up to `MAX_FILTER_KEYS`), and "contains" as a helper that selects all loaded values that match the text and says so ("4 pages match"). It is honest only for the loaded values, so the menu shows the count. "is not" comes in PR 16.
- `app/src/site/FilterBar.tsx`: a chip is two buttons (open, remove), with an icon for remove. "Clear all" at the end. The row is row 2 of the control bar.
- `app/src/site/ControlBar.tsx`: the "Filter" button.
- `app/src/lib/filters.ts`: `valuesOf(stats, dimension)` and `matchKeys(values, text)`, pure.
- `app/src/lib/shortcuts.ts`: `f`.
- New `app/styles/filter-menu.css`, edit `app/styles/filter-bar.css`.
- Tests: `filters.test.ts`, `shortcuts.test.ts`, `site-filters.spec.ts`.

## PR 16. `feat(filters): "is not" and "contains" in the canister` (2 PRs, about 250 and 150 lines)

Depends on PR 15. Approved by the owner: public API and canister change. The upgrade must stay stable-compatible.

- PR 16a, canister: `canister/src/Types.mo` and `canister/src/FilteredStats.mo` (`validate` at line 76, `prepare` at line 234): an optional `op` in `Filter` (`is`, `isNot`, `contains`). A missing `op` means `is`, so old clients work. Add the entry page dimension here. Tests in `canister/pic`.
- PR 16b, app: `shared/api-types.ts:58`, `shared/api.ts:252`, `app/src/lib/filters.ts` (URL form `f.path=!/docs` and `f.path=~docs`, labels), `app/src/site/FilterMenu.tsx` (the condition control), `app/e2e/stub-api.ts`. Tests: `api.test.ts`, `contract.test.ts`, `filters.test.ts`, `site-filters.spec.ts`.

## After the last PR

- Update `design/dashboard-mock.html` with this mock (owner's repository, one small PR).
- Add `DESIGN.md` with the tokens, the type scale and the motion table from `direction.md`.
- Deploy with `scripts/deploy.sh` needs the owner.

## Risks

- **The sky and the sticky bar (PR 6).** The sky is a container today (`.dash-sky`, `app/styles/dashboard.css:38-41`). A sticky child cannot leave its container. The mock paints the sky as a background of the page wrapper with a measured height. A second way: keep `.dash-sky` and make the bar a sibling with a negative margin. Decide in PR 6.
- **Text asserts.** The period token text, "Compare with previous period", "Details", "Loading…" and "No data for this period." are in e2e specs. Each PR that changes one must grep first.
- **Filter conditions (PR 15, PR 16).** The mock shows "is / is not / contains" and an "Entry page" dimension as the target. The canister supports only "is one of" today. PR 15 ships what works now, PR 16 needs the canister.
- **Comparison data (PR 6b).** "Same period last year" is empty for a site that is younger than a year. The menu row is then disabled with the text "No data yet".
- **Bundle size.** The tooltip and the control bar are on the first screen. Removing the sparklines and the upper Notes form gives room back. Check `npm run check` in each PR.
