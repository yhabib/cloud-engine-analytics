# Audit of the dashboard UI

Base: `main` of `cloud-engine-analytics`, rendered from the e2e build (`npm run build:e2e`, stub API) at 1440 px and 390 px, light and dark. The screenshots are in `current/`. All paths are relative to the repository root.

Short verdict: the identity is good and it is worth keeping (warm paper, ink, Switzer, the sentence as headline, "the rule under a row is its bar"). The problems are in the reading order, the chart, and the interaction model. The page says one number very well, and then makes each next question slow.

The problems are ranked by impact on a person who opens the dashboard each day.

## 1. The first screen answers one question only

- At 1440 x 900 the first screen shows the sentence, the tiles, two footnotes, and the top of the chart. The first breakdown (Pages) starts at about 1300 px. See `current/site-30d-light-desktop.png`.
- The sentence is 56 px (`app/styles/say.css:5`) and it has 54 px above it (`app/styles/dashboard.css:142`). The tiles have 40 px above (`app/styles/metric-row.css:7`), the chart has 44 px above (`app/styles/plot.css:9`).
- Two footnotes sit between the tiles and the chart, in the best part of the page (`app/src/site/MetricRow.tsx:111-126`).
- The Notes form (date field, text field, hint, button, privacy line, empty text) sits between the chart and the breakdowns (`app/src/site/ChartPanel.tsx:91`, `app/src/site/Notes.tsx:53-140`). It is about 240 px of form for a task that a person does one time in a month.

## 2. The chart has no readout at the pointer, and it reads heavy

- A hover moves no tooltip. The value goes to the headline and to the tiles, which are 300 to 600 px away from the pointer (`app/src/site/Chart.tsx:121-131`, `app/src/site/ChartPanel.tsx:162-189`). The eye must leave the bar to read the bar.
- The top source and the top page of a day show as one line of plain text above the chart, with a "Loading…" state (`app/src/site/ChartPanel.tsx:240-247`).
- The bars fill the slot with no cap: `barWidth = step - 4` (`app/src/lib/plot.ts:169`). At 30 days each bar is about 30 px of solid ink. At 12 months each bar is about 80 px. The chart is the loudest block of the page, louder than the number that it explains.
- A hover dims all other bars to 22% (`app/styles/plot.css:62-64`). The whole chart flashes each time the pointer enters.
- The previous period is a dashed diagonal line over bars (`app/styles/plot.css:56-60`). Two different mark types for the same measure are hard to compare, and a dashed line reads as a forecast.
- The partial bucket (today, this hour, this month) looks the same as a full one. Each morning the last bar looks like a crash.
- Realtime draws per-minute counts as a line (`app/src/site/Chart.tsx:150-154`). Counts of 0 to 4 make a sawtooth, see `current/site-realtime-light-desktop.png`.
- A person cannot select a range on the chart. The only path to "these 8 days" is the dialog with two date fields (`app/src/site/RangeDialog.tsx`).

## 3. A filter is hard to find and hard to see

- In a row, only the label text is the button. The number, the share and the bar are not (`app/src/site/BarList.tsx:54-62`). The row has no hover background, the only hover signal is the 2 px bar that changes colour (`app/styles/ledger.css:139-141`).
- A filtered row has no selected state.
- The filter chips use the cool-grey token set on the warm page (`app/styles/filter-bar.css:21`), and the remove button is a "×" character (`app/src/site/FilterBar.tsx:24`).
- The chips are not sticky. After a scroll to Devices, nothing on screen says that the numbers are filtered.
- The map cannot filter: a country has hover and focus, no click (`app/src/site/WorldMap.tsx:38-56`).

## 4. Controls for the same idea are in four places

- Site, metric and range are inside the headline. Compare is a small switch under the chart (`app/src/site/ChartPanel.tsx:76`). Live is a text link under the headline (`app/styles/live.css:7-19`). Filters are a bar above the chart.
- No control stays on screen after a scroll.
- The headline tokens are a good idea, but a new user does not see that a 56 px word is a menu.

## 5. Two colour systems, and one accent with five meanings

- The page uses `--dash-*` (warm). Inputs, buttons, chips, dialogs and tables use `--color-*` (cool blue-grey) (`shared/styles/tokens.css:4-15` against `:50-88`). The Notes inputs are `#f6f7f9` on `#fbfaf6` paper (`shared/styles/input.css:22`). It is visible in each screenshot.
- `--dash-accent` marks the scrubbed bar and the spike dot with one rule (`app/styles/plot.css:66-70`), and also the note marker (`plot.css:91`), the row hover (`ledger.css:140`), the map hover (`map.css:20`), the focus ring and the text selection. A red bar can be "you point here" or "this day is unusual".
- `--dash-ink-3` (`#706d65`, `tokens.css:53`) on the dark end of the sky (`#e4e0d3`) has a contrast of 4.0:1. The 12 px axis labels and the 13 px footnotes use it (`plot.css:27-28`, `metric-row.css:18-20`). It fails 4.5:1.

## 6. The tiles carry decoration and hide the comparison

- Each tile has a sparkline (`app/src/site/MetricRow.tsx:77`). Each sparkline uses its own maximum (`app/src/components/Sparkline.tsx:14-16`), so a flat series draws a full grey block (Views per session, Bounce rate). Three of the six are the same zigzag. They repeat the chart that is 100 px below.
- The change shows a percent only ("↑ 40%"). The previous value is not on screen.
- On a scrub the changes go invisible but keep their room (`MetricRow.tsx:63-67`). That is correct. The sparklines stay and now show the range while the number shows one day.

## 7. Places and Devices hide data behind tabs

- The map and the country list are two tabs (`app/src/site/Places.tsx:64-90`). The map has no legend (`app/styles/map.css:14-16`) and its readout is a text line under it (`WorldMap.tsx:72-74`). The fill is linear, so one large country makes all others the same pale grey.
- Browsers, Systems and Screens are three tabs with three rows each. The Devices rows hide the share (`app/styles/ledger.css:195-197`).
- Tab strips scroll sideways with a hidden scrollbar and no edge hint (`ledger.css:50-68`). At 390 px the labels cut: "Exit p", "Languag", "Screer". At 1440 px "Campaigns" cuts to "Can". See `current/site-30d-light-mobile.png`.

## 8. Goals, funnels and events are text, not figures

- A funnel step is a text row with a 2 px underline (`app/src/site/Funnels.tsx:99-108`). The drop between steps is the point of a funnel, and it is a grey word at the end of the row.
- Goal revenue is inside a text string after the name (`app/src/site/Goals.tsx:70`). It has no column, so it does not align.
- In realtime the event rate can be above 100% ("214%", `current/site-realtime-light-desktop.png`). The rate divides by a total that does not match the event window (`app/src/site/Events.tsx:56`). This is a data bug that the UI shows.

## 9. `/sites` is a grid of equal cards

- The title is the word "Dashboard" at 56 px (`app/src/sites/SitesPage.tsx:176-177`). It says nothing.
- Each card has a sparkline with a grey fill, one number, one change (`app/src/sites/SiteCard.tsx:97-104`). A site without data draws a full grey rectangle (the "shop" card). The cards cannot be compared: each has its own scale and no time axis.
- A card does not show who is online, the page views, or a tracker problem except a small flag.
- The canister numbers are three plain values with no limit and no meaning ("5.00 T cycles": is that good?).

## 10. States

- Page load is the text "Loading…" (`app/src/site/SitePage.tsx:182-186`). Goals and funnels do the same (`Goals.tsx:23`, `Funnels.tsx:81`). The layout jumps when the data comes.
- Refetch is good: the old frame stays at 50% (`app/styles/dashboard.css:220-224`). Keep it.
- Empty lists say "No data for this period." (`app/src/site/BarList.tsx:23`). The text does not say what to do.

## 11. Keyboard

- The single keys are good and rare (`app/src/lib/shortcuts.ts:10-24`). Keep them.
- No search across actions. A person cannot type "pricing" or "hacker" to filter, or a site name to jump.
- "?" is the only way to learn the keys. The header shows a "?" box with no label.

## 12. Smaller points

- "Sign out" is the only filled button in the header (`app/src/components/AppHeader.tsx:89-93`). The strongest control of each page is the one that a person wants least.
- 18 different font sizes are in the CSS (12, 12.5, 13, 14, 15, 16, 18, 20, 24, 30, 32, 56 px and 6 rem tokens). Section titles are 24 px in one row and 18 px in the next (`app/styles/ledger.css:23`, `:31`).
- Three breakpoints mean the same thing: 900, 899 and 899.98 px (`app/styles/say.css:225`, `:231`, `app/styles/sites.css:40`).
- At 390 px the y label gets a background patch to sit over the bars (`app/styles/plot.css:186-189`).
- Sources show a globe icon for each row. The icon carries no information.

## What is good and must stay

- The sentence headline, and the fact that it changes with the scrub.
- Paper, ink, one accent. No cards in the report.
- The rule under a row as its bar.
- The single keys, the arrow keys on the chart, the `aria-live` text for a bar.
- The stale state on refetch.
- No chart library: the SVG is small and it is yours.
