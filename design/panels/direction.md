# The panels direction

This file holds the target shape of the dashboard and the list of what leaves and what stays. The line numbers are from commit 030c60e.

## 1. The target shape

Name: keep "ledger" for the values (honest marks, ink for text). The shape becomes the standard one.

### 1.1 Site page, desktop (900 px and wider)

Content: 1120 px max, 32 px side padding. Ground: flat `--dash-paper`. No gradient, no horizon line.

```
┌────────────────────────────────────────────────────────────────────────────────────────────┐
│ ▮ Analytics / [L landing ⌃]   Sites  Settings  Docs           [⌕ Jump to… ⌘K]   ☼   (me)  │ 56
├────────────────────────────────────────────────────────────────────────────────────────────┤
│ [Today|Yesterday|7 days|30 days|This month|12 months|▦ Custom] [vs previous period ⌄]      │ 52, sticky
│                                                   ● 3 online   [≡ Filter]   [↗ Share]      │ (same row, right)
│ (chips row, only with a filter:  Source is Hacker News ×   Clear all)                      │
├────────────────────────────────────────────────────────────────────────────────────────────┤
│ ┌ OVERVIEW PANEL ────────────────────────────────────────────────────────────────────────┐ │
│ │▔▔▔▔▔▔▔▔▔▔▔▔▔│             │             │             │             │                 │ │ selected tile: 2 px top line
│ │ Visitors     │ Page views  │ Sessions    │ Views/sess. │ Bounce rate │ Visit duration  │ │ 13 px label
│ │ 18,578       │ 32,853      │ 21,828      │ 1.5         │ 31%         │ 1m 43s          │ │ 28 px number
│ │ ▲ 19%        │ ▲ 20%       │ ▲ 17%       │ ▲ 3%        │ ▼ 4%        │ New             │ │ 13 px delta, always
│ ├────────────────────────────────────────────────────────────────────────────────────────┤ │
│ │ 2k ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │ │
│ │ ░░░░░░░░░░░░ │          ▉                                                              │ │ chart 280
│ │ 1k ░ no data ░│┄┄┄┄┄┄┄┄ ▉ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄▉┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │ │ ▉ now, ▒ before
│ │ ░ before ░░░ │ ▒▉ ▒▉ ▒▉ ▉ ▒▉ ▒▉ ▒▉ ▒▉ ▒▉ ▒▉ ▒▉ ▉ ▒▉ ▒▉ ▒▉ ▒▉ ▒▉ ▒▉ ▒▉ ▒▉ ▒▉ ▒▨         │ │ ▨ today so far
│ │ 0 ───────────┴───────────────────────────────────────────────────────────────────────── │ │
│ │     Nov 21        Nov 28         Dec 5          Dec 12                         Today    │ │
│ ├────────────────────────────────────────────────────────────────────────────────────────┤ │
│ │ Up 19% on the 30 days before. Best day: Fri, Nov 20, with 1,440.   ■ Now ■ Before  ⓘ  │ │ 44 foot
│ └────────────────────────────────────────────────────────────────────────────────────────┘ │
│ ┌ WHAT CHANGED (only with a comparison and data in both periods) ────────────────────────┐ │
│ │ ▲ +1,212 Hacker News    ▲ +640 /pricing    ▼ −310 Germany    ▲ +120 Firefox    All →  │ │ 56
│ └────────────────────────────────────────────────────────────────────────────────────────┘ │
│ ┌ Sources ─ Channels|Referrers|Campaigns ┐   ┌ Pages ─ Top|Entry|Exit|Bounce ───────────┐ │
│ │ Source                Visitors      %  │   │ Page                    Visitors      %  │ │
│ │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ Direct   6,317    34%  │   │▓▓▓▓▓▓▓▓▓▓▓▓▓▓ /            5,759    31%  │ │ 9 rows × 36
│ │▓▓▓▓▓▓▓▓ Hacker News      3,158    17%  │   │▓▓▓▓▓▓ /pricing             2,601    14%  │ │
│ │ …                                      │   │ …                                        │ │
│ │ All 27 sources →                       │   │ All 48 pages →                           │ │
│ └────────────────────────────────────────┘   └──────────────────────────────────────────┘ │
│ ┌ Locations ─ Countries|Map|Languages ───┐   ┌ Devices ─ Browsers|Systems|Screens ──────┐ │
│ │ (same rows)                            │   │ (same rows)                              │ │
│ └────────────────────────────────────────┘   └──────────────────────────────────────────┘ │
│ ┌ Conversions ─ Goals|Events|Funnels|Notes ──────────────────────────────────────────────┐ │
│ │ Goal                              Visitors      Rate      Revenue                      │ │
│ └────────────────────────────────────────────────────────────────────────────────────────┘ │
│ No cookies. The IP is never stored. The data lives on your engine.      App · Backend      │
└────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 1.2 Site page, mobile (under 900 px, one breakpoint)

```
┌──────────────────────────────┐
│ ▮  [L landing ⌃]        (me) │ 52
├──────────────────────────────┤
│ [30 days ⌄] [vs ⌄] ●3  [≡]   │ 48, sticky. Period is one menu button.
├──────────────────────────────┤
│ ┌──────────────────────────┐ │
│ │ Visitors    │ Page views │ │ tiles 2 × 3, number 22 px
│ │ 18,578      │ 32,853     │ │
│ │ ▲ 19%       │ ▲ 20%      │ │
│ │ Sessions    │ Views/s.   │ │
│ │ Bounce      │ Duration   │ │
│ ├──────────────────────────┤ │
│ │ ▒▉▒▉▒▉▉▒▉▒▉▒▉▒▉▒▉▒▨      │ │ chart 200. Tap reads a bar. No drag zoom.
│ ├──────────────────────────┤ │
│ │ Up 19% on the 30 days    │ │
│ │ before.              ⓘ   │ │
│ └──────────────────────────┘ │
│ ┌ What changed ────────────┐ │ 2 movers, "All →"
│ ┌ Sources  [Channels ⌄] ───┐ │ tabs become one menu button
│ │ 6 rows × 44, "All 27 →"  │ │
│ ┌ Pages ───────────────────┐ │
│ ┌ Locations ───────────────┐ │
│ ┌ Devices ─────────────────┐ │
│ ┌ Conversions ─────────────┐ │
└──────────────────────────────┘
```

### 1.3 Exact rules

**Tokens.** New tokens in `shared/styles/tokens.css`. Existing tokens keep their values.

| Token                                                | Light                           | Dark                            | Use                                                                                        |
| ---------------------------------------------------- | ------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------ |
| `--dash-paper` (exists)                              | `#fbfaf6`                       | `#151412`                       | Page ground                                                                                |
| `--dash-surface` (new)                               | `#ffffff`                       | `#1d1b18`                       | Panel ground                                                                               |
| `--dash-rule` (exists)                               | ink 12%                         | ink 14%                         | Panel border, row lines, grid lines                                                        |
| `--dash-ink`, `--dash-ink-2`, `--dash-ink-3` (exist) | `#151412`, `#57554f`, `#66635b` | `#f2efe8`, `#b3afa5`, `#99958b` | Text. `ink-3` on surface: 6.0:1 light, 5.75:1 dark                                         |
| `--dash-data` (new)                                  | `#3451d1`                       | `#8ea4ff`                       | Chart line, selected tile line, hour bars on the index. 6.5:1 on surface light, 7.3:1 dark |
| `--dash-data-prev` (new)                             | `#a4b1ea`                       | `#505980`                       | Bar of the compared period. 3.1:1 against the data bar                                     |
| `--dash-data-wash` (new)                             | `#e3e7f9`                       | `#383c4f`                       | Filled row bar. Ink on it: 15.0:1 light, 9.5:1 dark                                        |
| `--dash-data-wash-2` (new)                           | `#cdd4f4`                       | `#454b69`                       | Row bar on hover and on a pressed row                                                      |
| `--dash-up` / `--dash-down` (exist)                  | `#146c36` / `#c0301f`           | `#5fcf97` / `#f2796a`           | Delta text. An arrow always goes with the colour                                           |
| `--dash-accent` (exists)                             | `#d23f27`                       | `#f26a52`                       | Brand mark, focus ring, note dot. Not for data, not for hover                              |
| `--dash-live-dot` (exists)                           | `#1f9d55`                       | `#4cc38a`                       | Live dot                                                                                   |

Colour roles, three only: blue is data, green and red are change, the accent red is the brand and the notes.

**Panel.** `background: var(--dash-surface)`, `border: 1px solid var(--dash-rule)`, `border-radius: 12px`, no shadow. Head: 52 px, title 15 px weight 600, tabs at the right (13 px, the selected tab on `--dash-wash-2`, radius 7 px). Body padding: 8 px 16 px 12 px. Gap between panels: 24 px. Two columns of equal width. Panels in one row have the same height.

**Type.** Keep Switzer and the eight sizes of `tokens.css:21-28`. `--t-40` leaves the site page. The largest text is the 28 px tile number.

**Control bar.** One row, 52 px, sticky, `--dash-paper` ground with a bottom rule when stuck. Left: period segments, then the comparison menu. Right: live pill, Filter, Share. Labels: Today, Yesterday, 7 days, 30 days, This month, 12 months, Custom. "Realtime" leaves the segments: the live pill opens it (key `R` stays) and is pressed in Realtime. The live pill reads "● 3 online". It is never alone on a row.

**Tiles.** Six equal columns, a 1 px vertical rule between them, padding 16 px. Lines: label 13 px `ink-2`, number 28/34 px weight 500 `ink`, delta 13 px. Selected tile: a 2 px `--dash-data` line at the top and the label in `ink`. The whole tile is the button.

**When the change shows.**

1. Comparison is on and both values exist and the base is not 0: `▲ 19%` in `--dash-up`, or `▼ 4%` in `--dash-down`, or `0%` in `ink-3`. Bounce rate inverts the colour (exists). The title and the tooltip give "from 15,670".
2. Comparison is on and the period before has no data: no change line in the tiles. The foot of the panel says "No data in the period before." one time.
3. Comparison is off, or Realtime: the line keeps its room and is empty.
4. During a scrub: the tiles keep the totals and the change lines. The tip of the chart carries the day.

**Chart.** A line with a soft area for each period (the bars of the first version are gone). No chart library.

- Plot height 280 px (200 px on mobile). A 40 px gutter at the left holds the y labels (12 px, `ink-3`).
- Two grid lines (top and half) in `--dash-rule`, and a zero line in ink at 30%.
- Line: straight segments, 2 px, `--dash-data`, round joins. Area: `--dash-data` from 20% at the top to 0 at the zero line. A missing value is a gap, not a zero.
- The segment to the bucket that still fills is dotted, legend "Today so far".
- The compared period: a 1.5 px line in `--dash-data-prev`, no area. It is off when that period has no data, also in the legend.
- Dots: none by default. Each point has a dot when there are 6 points or fewer, and a point that stands alone is a dot.
- Hover: the whole column reads. A 1 px vertical guide, a dot on the line, and the tooltip beside the guide (`ChartTip.tsx`).
- Data that fills less than half of the range: the chart starts at the first stored day, and the row above the chart says "Data since Dec 16" in `ink-3`.
- First day with data inside the range (days and months), with data in half of the range or more: the slots before it have no line and one quiet label on the zero line, "No data before Dec 3". The first stored day comes from `state.baseline`.
- Drag zoom, arrow keys, note dots (accent) and spike dots stay.
- Foot of the panel, one line, 13 px: at the left the change in words and the best day (from `lib/headline.ts` `subline`). At the right the legend and an ⓘ button. The ⓘ popover holds the three lines of fine print (`ChartPanel.tsx:105-135`).

**Rows.** Height 36 px (44 px on touch). Grid: name `1fr`, value 72 px right, share 48 px right in `ink-3`. The bar is a block behind the name: 28 px high, radius 6 px, `--dash-data-wash`, width = value / largest value of the name column. Hover: `--dash-wash` on the whole row and the bar goes to `--dash-data-wash-2`. Pressed (filter on): bar in `--dash-data-wash-2` and the check mark (exists). The whole row is the button. Column heads stay (12 px, `ink-3`). Icons and flags stay. Nine rows in a panel, then "All 27 sources →".

**Empty states.**

- Panel with no rows: the panel keeps its height. One centred line, 15 px `ink-2`: "No visitors in this period." With a filter: plus a "Clear the filters" button (exists, `BarList.tsx:43-55`).
- Conversions: each tab has one centred block. Goals, owner: "No goals yet." and a primary button "Add a goal". Viewer: "This site has no goals yet." Events: the text and the `track` snippet with a Copy button. Funnels: same pattern as Goals.
- New site: the Waiting screen stays (`Waiting.tsx`).
- First load: the same panels with dashes and empty rows. No text "Loading…".
- Locations with partial country data: one line under the list, "Countries are known for 9 of 43 visitors."

### 1.4 Sites index

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ ▮ Analytics / [All sites ⌃]   Sites Settings Docs              ☼  (me)           │
├──────────────────────────────────────────────────────────────────────────────────┤
│ Sites                                     [⌕ Search /] [Most visitors ⌄] [+ Add] │ 20 px title
│ 3 sites, 1,428 visitors in the last 24 hours. ▲ 12%                              │ 15 px, ink-2
│ ┌──────────────────────────────────────────────────────────────────────────────┐ │
│ │ Site                Visitors per hour, last 24 h      Visitors  Change  Views│ │
│ │ [L] landing         ▂▃▅▇▅▃▂▁▁▂▃▅▆▇▇▆▅▃▂▂▃▄▅▆           1,022    ▲ 14%   2,310│ │ 64 px row
│ │     landing.app                                                              │ │
│ │ [D] docs            ▁▁▂▃▃▂▁▁▁▁▂▃▃▄▄▃▂▁▁▁▂▂▃▃             406    ▼ 3%      911│ │
│ │ ┄ + Add a site ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │ │ owner, 3 sites or fewer
│ └──────────────────────────────────────────────────────────────────────────────┘ │
│ ┌ Engine ──────────────────────────────────────────────────────────────────────┐ │
│ │ Memory 212 MB of 3 GB ▓░░░░░░   Cycles: Included in your engine   Backend 0.1│ │
│ └──────────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────┘
```

Rules: no gradient and no 40 px sentence. The list is one panel. The hour bars use `--dash-data`. The hover that shows one hour for all sites stays (`SiteRow.tsx:60-70`). With three sites or fewer, an owner sees a dashed "Add a site" row, so one site does not leave an empty page. Mobile: each site is a block (name and total, bars, one line), as today.

---

## 2. What we remove or undo, and what we keep

Remove:

| What                                                                     | Why                                                                                                                           | Where                                                                                                             |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| The sentence as the page title, with the site and metric menus inside it | It costs 150 px, it hides controls in words, and it delays the numbers. The site switcher and the tiles already do both jobs. | `app/src/site/Header.tsx:89-205`, `app/styles/say.css`, `app/src/site/SitePage.tsx:231-239`                       |
| The sky gradient and the horizon line                                    | It makes a tool look like a landing page, and it needs measured heights.                                                      | `app/styles/dashboard.css:43-47` and the `--sky-h` rules after it, `SitePage.tsx:255-256`, `SitePage.tsx:398-415` |
| Ink as the data colour ("Ink is data. Red is you.")                      | One black series on beige reads as a wireframe. Red on hover reads as an error.                                               | `shared/styles/tokens.css:86`, `:108-111`, `app/styles/plot.css`, `app/styles/ledger.css:164-166`                 |
| The 2 px underline as the row bar                                        | It is elegant and nobody sees a bar in it.                                                                                    | `app/styles/ledger.css:135-145`                                                                                   |
| Sections with no frame ("No cards")                                      | Panels give the eye blocks, and they hold an empty state.                                                                     | `app/src/components/Tabs.tsx:26`, `app/styles/ledger.css:2-10`                                                    |
| "Show, do not tab" for devices, and the segmented Screens bar            | Three thin columns and one special figure break the grid.                                                                     | `app/src/site/Devices.tsx:44-53`, `:79-85`                                                                        |
| Three lines of fine print under the chart                                | True, and nobody needs them on each visit. They go behind ⓘ.                                                                  | `app/src/site/ChartPanel.tsx:105-135`                                                                             |
| "Realtime" as a period segment, and the live count on its own row        | Two controls for one thing.                                                                                                   | `app/src/site/ControlBar.tsx:44-53`, `:79`, `app/styles/control-bar.css`                                          |
| Events, Goals, Funnels as three stacked sections                         | Three empty rules at the foot of a new site.                                                                                  | `app/src/site/SitePage.tsx:380-391`                                                                               |
| The sentence hero of the index                                           | Same reason as the site page.                                                                                                 | `app/src/sites/SitesPage.tsx:210-227`                                                                             |

Keep, because they are really better:

- Paper, ink for text, Switzer, the type scale.
- A row click filters, and the address holds the whole view.
- The paired bar for the comparison, and the lighter bar for the day that still fills.
- Drag across days to zoom. Single keys. Arrow keys on the chart.
- Hold and dim on refetch. The frame on first load.
- The hour hover across all sites on the index.
- No chart library.
- The sentence itself (`app/src/lib/headline.ts`). It moves to the foot of the chart and into the Share menu, where a person can paste it into a message. That is where a sentence is better than a number.
