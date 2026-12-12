# Design direction: "The ledger"

This is a refinement of the current identity, not a new one. Paper, ink, Switzer, one accent and the sentence stay. The work is in the reading order, the chart, and the speed of each next question. The mock is `mock.html` in this folder.

Note: I did not interview the owner. I took the product truth from the brief, from the repository and from the rendered app.

## The idea in one line

A dashboard that you read like a good financial page: one sentence, one row of figures, one chart, then ruled lists. Each mark is ink. The only colour is the thing that you touch.

## Principles

1. **Answer first.** The sentence says the number, the change and the best day in words. A person who reads only that line has the answer.
2. **Each next question is one move.** Hover gives the day. Drag gives a range. A click on a row gives a filter. A key gives a period. No dialog is in these paths.
3. **Ink is data. Red is you.** Bars, rules and map fills are ink. The accent marks only what the pointer or the keyboard selects, and the notes that a person wrote.
4. **Show, do not tab.** If the data fits, it is on the page. Tabs are only for a different cut of the same list (top, entry, exit).
5. **Dense, not tight.** Rows are 40 px. Sections have 72 px between them. The density comes from fewer wasted blocks, not from small text.
6. **The frame never jumps.** Reserved room for each line that comes and goes. Old data stays, dimmed, during a refetch.
7. **Honest marks.** A partial day looks partial. A comparison uses the same mark as the thing it compares. A tracker that is silent says so.

## Why this is better than typical analytics tools

| Typical analytics tools                                                 | This direction                                                                                                                                                                           |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A line chart and a tooltip. To change the range you open a date picker. | Drag across the bars to zoom to those days. "Back to 30 days" is one click.                                                                                                              |
| The previous period is a faint second line, behind a loose switch.      | The comparison is the second half of the period control: "30 days vs previous period". It is a second bar in the same slot, and the tooltip gives both numbers and the change.           |
| Today looks like a fall each morning.                                   | The partial bucket is lighter and the legend says "Today so far".                                                                                                                        |
| Realtime is a separate page.                                            | "14 online now" is in the control bar of each view. One key (`R`) shows the last 30 minutes in the same frame.                                                                           |
| Filter: click a row, then scroll up to check.                           | A "Filter" button in the sticky bar opens every dimension with search. The chips travel with you and open again for a change. A row and a map country are shortcuts for the same filter. |
| Mouse only, or a long list of keys.                                     | Single keys for each period and metric, arrows on the chart, and `⌘K` to jump to a site, a period, or "Source is Hacker News".                                                           |
| A grid of site cards, each with its own sparkline.                      | One ruled list with 24 hourly bars per site. Hover one hour and each site shows that hour.                                                                                               |
| Numbers only.                                                           | A sentence that a person can paste into a message.                                                                                                                                       |

## Layout

Content width: 1200 px max, 32 px side padding (16 px under 900 px).

`/sites/<id>`, top to bottom:

1. Top bar, 60 px: brand, the site switcher, Sites / Settings / Docs, "Jump to… ⌘K", theme, account (Sign out goes in the account menu).
2. Sentence, 40 px type. Second line, 17 px: the change in words.
3. Control bar, sticky. Row 1: period (segmented) with the comparison menu in the same track, the Filter button, "N online now". Row 2, only when a filter is on: the chips and "Clear all".
4. Six tiles: label, number, change with the previous value. No sparklines.
5. Chart, 300 px. Its base is the horizon: the tinted sky ends there with a full-width ink rule.
6. Axis and legend line.
7. Pages (7 parts) and Sources (5 parts).
8. Places: map (7 parts) and Countries / Languages list (5 parts).
9. Browsers, Systems, Screens in three columns. All visible.
10. Goals with a Revenue column, and the Funnel as a figure.
11. Events, and Notes.

`/sites`: the same sky and sentence ("6 sites had 1,428 visitors in the last 24 hours."), a tool row (search, sort, Add site), then one ruled list. Columns: site, 24 hourly bars, online, visitors, change, page views. Below: Engine, three meters that say what the number means ("About 14 months at the current use.").

## Site switcher

- It sits at the left of the top bar, after the brand: a monogram tile (the favicon of the site when the app has one), the site name, and an up-down chevron. It looks like a control, on a filled field.
- It opens a menu with a search box (focus is in it), each site with its host and today's visitors, and a foot with "All sites" and "Add site". Enter opens the first match. `S` opens it.
- On `/sites` the same control says "All sites", so it is in the same place on each page.
- The site token in the sentence stays. It opens the same menu. The sentence still reads well, and now it is a second path, not the only one.

## Period and comparison

- One track holds both: `Live | Today | … | Custom  │  vs previous period ⌄`. A person reads it as one phrase.
- The menu has four choices, and each shows the dates that it means for the current period: Off, Previous period (Oct 13 – Nov 11), Same period last year (Nov 13, 2025 – Dec 12, 2025), Custom period….
- The choice drives everything that compares: the changes in the tiles, the second line of the sentence ("Up 106% on the same days last year."), the second bar in the chart, the tooltip and the legend.
- The default is "Previous period". With "Off", the tiles keep the room of the change line and the chart shows single bars of 24 px.
- When a slot is narrower than 22 px (30 days on a phone), the comparison bar goes behind the current bar and the current bar gets thinner. Two bars side by side are not readable there.
- `X` switches between Off and Previous period. Live has no comparison, the menu hides.

## Filters

- **Find:** a "Filter" button with an icon is in the sticky bar, after the period. `F` opens it.
- **Menu:** the dimensions are a list on the left: Page, Entry page, Source, Campaign, Country, Browser, System, Screen, Goal, Event. A dot marks a dimension that has a filter. On the right: the condition (is / is not / contains), a search box with focus, and the values with their visitors. A click on a value applies the filter and closes the menu. With "contains", the first row says what Enter does ("Page contains "docs", 4 matches").
- **Chips:** each filter is a chip in a row of its own under the bar: "Source is **Hacker News** ×". A click on the chip opens the menu on that dimension for a change. × removes it. "Clear all" is at the end of the row.
- **Shortcuts:** a click on a row or on a map country sets "is" for that value. A second click removes it. The row shows a check mark.
- **Phone:** the menu takes the screen width, and the dimensions are a row that scrolls sideways.
- One filter for each dimension, as today. The command palette can set a filter too.

## Type

One family: Switzer 400, 500, 600. System mono only for paths, event names and code. Fixed px, no fluid type.

| Token    | Size / line       | Weight     | Use                                               |
| -------- | ----------------- | ---------- | ------------------------------------------------- |
| `--t-40` | 40 / 46, -0.032em | 500        | The sentence (28 px under 900 px)                 |
| `--t-28` | 28 / 34, -0.03em  | 500        | Tile number (20 px under 900 px)                  |
| `--t-20` | 20 / 26, -0.02em  | 500 to 600 | Tooltip value, site total                         |
| `--t-17` | 17 / 24, -0.015em | 600        | Section title, site name. 400 for the second line |
| `--t-15` | 15 / 22           | 400 to 500 | Body, row label, row value                        |
| `--t-14` | 14 / 20           | 500        | Controls, tabs                                    |
| `--t-13` | 13 / 18           | 400 to 500 | Share, change, footnote, chip                     |
| `--t-12` | 12 / 16           | 400        | Axis, column heads                                |

Eight sizes replace eighteen. Tile numbers and the sentence use proportional figures. `tabular-nums` is for columns, axes, and numbers that change in place.

## Spacing

4 px base: 4, 8, 12, 16, 24, 32, 48, 72. Rules: 12 px inside a group, 24 px between a control and its content, 48 px between two columns that belong together, 72 px between sections. More room above a section title than below it.

Radius: 7 to 9 px for controls, 12 px for popovers, 14 px for the palette, 99 px for the one primary pill and the chips. Bars: 4 px at the data end, square at the base.

## Colour tokens

One system. The `--color-*` cool greys go away from `app/`. Names below are the mock names, the plan maps them to `--dash-*`.

| Role                                      | Light                  | Dark                   |
| ----------------------------------------- | ---------------------- | ---------------------- |
| `paper` (ground)                          | `#fbfaf6`              | `#151412`              |
| `sky-0` to `sky-1` (upper band)           | `#e8e4d8` to `#f4f2e9` | `#211f1b` to `#171614` |
| `ink`                                     | `#151412`              | `#f2efe8`              |
| `ink-2` (secondary text)                  | `#4f4d47`              | `#bdb9af`              |
| `ink-3` (labels, axis)                    | `#66635b`              | `#99958b`              |
| `rule`                                    | ink at 12%             | ink at 14%             |
| `rule-strong` (section head, horizon)     | ink at 90%             | ink at 50%             |
| `wash` / `wash-2` (hover, tracks, inputs) | ink at 4.5% / 8%       | ink at 5.5% / 10%      |
| `field` (controls on the sky)             | white at 62%           | white at 5%            |
| `pop` (menus, tooltip, palette)           | `#ffffff`              | `#24221e`              |
| `accent` (selection, notes)               | `#d23f27`              | `#f26a52`              |
| `accent-ink` (accent as text)             | `#b02e1a`              | `#f58a76`              |
| `accent-wash` (chips, brush)              | accent at 10%          | accent at 16%          |
| `up`                                      | `#146c36`              | `#5fcf97`              |
| `down`                                    | `#b02e1a`              | `#f58a76`              |
| `live`                                    | `#1f9d55`              | `#4cc38a`              |
| `warn` (tracker silent)                   | `#8a5a00`              | `#e0b354`              |
| `bar`                                     | `#151412`              | `#ddd8cc`              |
| `bar-prev`                                | ink at 20%             | ink at 22%             |
| `bar-partial`                             | ink at 38%             | ink at 40%             |
| `map-lo` to `map-hi`                      | `#cfcbbf` to `#151412` | `#4a4740` to `#f2efe8` |

Checks:

- `ink-3` is `#66635b` now (was `#706d65`): 4.7:1 on the darkest sky and 5.7:1 on paper. `up` is `#146c36` (was `#17803f`): 5.1:1 on the darkest sky.
- The accent is never body text. Text uses `accent-ink`.
- Up and down always carry an arrow. Colour is never the only signal.
- I ran the `dataviz` palette validator on bar against accent on both surfaces. Separation for colour-blind readers and contrast pass (worst ΔE 30.4 light, 20.2 dark). The lightness-band and chroma checks fail by design: the data colour is ink, not a hue. This is correct for one series. If a second series ever comes, it needs a validated hue, not a grey.

## Chart

- Bars, for each period. A count per bucket is a bar. Width is capped at 24 px, the rest of the slot is air.
- Two gridlines (top and half), hairline, solid. Labels sit on the left above their line. No axis line except the horizon.
- Comparison (on by default, see "Period and comparison"): two bars of 11 px in one slot, the compared one at 20% ink on the left. A legend line under the axis names both.
- Partial bucket: 38% ink, and the legend says "Today so far".
- Notes: an accent dot above the bar. The tooltip shows the text.
- Hover: a soft band on the slot, the bar turns accent, and a tooltip sits at the top of the plot beside the slot. It shows the date, the value, the previous value, the change, the top source and the top page. The other bars do not dim.
- The sentence and the tiles also change with the hover (this exists today, keep it). The changes under the tiles keep their room.
- Drag across two or more days: an accent wash, a readout ("Nov 20 to Nov 27, 6,912 visitors in 8 days, release to zoom"), and on release the period is those days.
- Keyboard: `←` `→` read one bar, `Esc` goes back to the total. The `aria-live` sentence stays.
- Touch: a tap pins a bar, a second tap frees it. The tooltip goes above the plot so the finger does not cover it.
- Live: the same bars, one per minute, for page views. A new minute comes in at the right edge.
- A table of the buckets stays reachable (the Details dialog and CSV export exist today).

## Lists

- A row is one button, 40 px high (44 px on touch). Hover: a wash behind the whole row and an accent bar. Click: filter. Click again: remove.
- The bar is the 2 px rule under the row. It animates its width when a filter changes the numbers.
- Three columns, each with a small head: name, visitors, share. Goals and Events add a fourth (Revenue, Times).
- The foot of a list says what is behind it: "All 48 pages →". This replaces the "Details" button.
- Countries show the two-letter code as a small label. No flags, no favicons, no icons without meaning.

## Map

- The same projection and shapes as today, without Antarctica.
- One hue: `map-lo` to `map-hi`, on a square-root scale so small countries stay visible. Countries without data are a flat 9% ink.
- A legend under the map ("1 ▬▬▬ 4,459 visitors").
- The tooltip follows the pointer. A click filters. The list beside it holds the same numbers, so the map never gates a value.

## Funnel, goals, screens

- Funnel: each step has a number badge, the name, the visitors, the share of step 1, and a 6 px bar. Under each step, one line: "12,169 left here, 66%". The last line is the answer: "11.9% of the visitors finish the flow".
- Goals: visitors, rate, revenue as three aligned columns.
- Screens: one 28 px segmented bar (three ink steps, the share printed inside when it fits) and three rows under it as legend and filter.

## Motion

Short, and only for a change of state. `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`.

| What                                  | Motion                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| Press on any control                  | `scale(0.97)`, 140 ms                                                             |
| Hover wash, colours                   | 100 to 120 ms, `ease`                                                             |
| Selected tile rule                    | `scaleX` from the left, 260 ms                                                    |
| Bars after a period change by pointer | grow from 55% height, 320 ms, 6 ms stagger, max 180 ms                            |
| Bars after a period change by key     | no animation                                                                      |
| Row bar width after a filter          | 320 ms                                                                            |
| Tooltip                               | opacity 120 ms on entry. Position snaps, no slide                                 |
| Menu, chip                            | opacity and `scale(0.97)` from the trigger, 140 to 160 ms, with `@starting-style` |
| Command palette                       | no animation. A person opens it 100 times a day                                   |
| Live dot                              | one soft ring, 2.4 s. This is the only loop on the page                           |
| Refetch                               | old frame at 45%, 120 ms. No skeleton flash                                       |

All hover effects are behind `(hover: hover) and (pointer: fine)`. With `prefers-reduced-motion`, the grow, the ring and the width transitions stop. Colour and opacity changes stay.

## States

- **First load:** the real frame with empty rules: the sentence with a dash in place of the number, six tiles with dashes, the gridlines, and list heads with ruled empty rows. No "Loading…" text and no jump when the data comes.
- **Refetch:** hold and dim (exists, keep).
- **Empty period:** the chart keeps its grid and says in the sentence "landing had 0 visitors yesterday." Lists say "No visitors in this period." and, if a filter is on, give a "Clear the filters" button.
- **New site:** the row on `/sites` says "Waiting for the first page view." with the snippet and a Copy button.
- **Tracker silent:** the row says "Tracker silent since Dec 8" in the warn colour, with no change value.
- **Error:** in place, one line with the reason and a Retry button. The rest of the page stays.
- **Not an owner / not public:** keep the current texts.
- **Filter too large:** keep the current notice, show it under the chips.

## Mobile (under 900 px)

- Top bar: brand, search (opens the palette), theme, account. Nav moves into the account menu.
- Sentence at 28 px with room for two lines, so a scrub does not move the chart.
- Top bar: the site switcher stays, the word "Analytics" hides.
- Period: a row of pills that scrolls sideways with a fade at the right edge. The selected pill is filled. The comparison menu and the Filter button are pills under it.
- Tiles: 3 x 2. The previous value hides, the change stays.
- Chart: 220 px. Tap to read a bar. No drag-zoom (the page must scroll), the hint hides on touch.
- One column. Lists show five rows and "All N →". Rows are 44 px.
- `/sites`: each site is a block: name and total, the hourly bars, then one line (online, change, page views).
- One breakpoint: 900 px.

## Keyboard map

| Key                             | Action                                          |
| ------------------------------- | ----------------------------------------------- |
| `R` `D` `E` `W` `T` `M` `L` `U` | Period (same as today)                          |
| `1` to `6`                      | Metric                                          |
| `X`                             | Comparison: off, or previous period             |
| `F`                             | Filter menu                                     |
| `S`                             | Site switcher                                   |
| `G` then `S`                    | All sites                                       |
| `←` `→`                         | Read one bar                                    |
| `N`                             | Note for the selected day                       |
| `/`                             | Search on `/sites`                              |
| `⌘K`                            | Jump to a site, a period, a metric, or a filter |
| `Esc`                           | Close, or back to the total                     |
| `?`                             | The list of keys                                |

`C` opens the metric menu today. The tiles make that menu redundant, so `1` to `6` replace it. `C` can stay as an alias.

## What the mock does not show

Settings, the range dialog, the Details dialog and the sign-in screen. They take the same tokens and controls (plan, PR 12).
