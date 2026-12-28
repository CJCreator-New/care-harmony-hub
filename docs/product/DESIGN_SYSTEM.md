# Design system

How CareHarmony HIMS looks and behaves, and the rules that keep it that way. The code is the
source of truth: tokens in `scripts/design/tokens.mjs`, scales in `tailwind.config.ts`,
components in `src/components/ui`. Open `/design-system` in development to see every component
and state in one place.

## The idea

**The worklist comes first, the numbers second.** Someone opening a page is asking "who needs me
next?". The page answers that before it reports anything.

**Colour means someone is needed.** The canvas, sidebar, badges for roles and icons are neutral.
Red, amber, green and blue appear only for a clinical or operational state, always with a word and
usually a shape. When everything is quiet, one critical result cannot be missed.

## Tokens

Colours are authored in OKLCH, checked for contrast, and shipped as sRGB HSL triplets, because
hospital PCs on Chrome 109 cannot parse `oklch()`. To change one, edit `scripts/design/tokens.mjs`
and run `npm run tokens:build`. The build fails when a pair misses its contrast target.

| Use                                     | Token                                         | Not for                                |
| --------------------------------------- | --------------------------------------------- | -------------------------------------- |
| Page, card, menu                        | `background`, `card`, `popover`               | Nesting a card in a card               |
| Quiet fill, hover fill                  | `muted`, `accent`                             | Text                                   |
| Text, secondary text                    | `foreground`, `muted-foreground`              | `/50` style fades: they fail contrast  |
| The one main action, selection          | `primary`, `primary-subtle`, `primary-border` | Decoration                             |
| Someone is at risk, or something failed | `destructive`, `-subtle`, `-border`           | "High" numbers, delete icons in a list |
| Needs attention soon                    | `warning`, `-subtle`, `-border`               | Every pending item                     |
| Done and confirmed                      | `success`, `-subtle`, `-border`               | Decoration                             |
| Neutral process state                   | `info`, `-subtle`, `-border`                  | Links                                  |
| Unacknowledged critical result          | `critical`                                    | Anything else                          |
| Chart series, in this order             | `chart-1` to `chart-6`                        | Status                                 |

Raw palette classes (`bg-red-50`), hex values and `dark:` colour overrides are not used. Tokens
already carry both themes and the high-contrast variants.

**Type.** Atkinson Hyperlegible Next for text, Mono for identifiers (`.identifier`: MRN, invoice,
batch, dose). It was drawn to keep `0/O`, `1/l/I` and `5/S` apart, which matters on a drug label.
Sizes run `text-xs` (12px, the floor) to `text-6xl`. Pages use 2xl for the title, `text-base`
semibold for section and card titles, `text-sm` for content. Digits align in tables and stats.

**Space** follows Tailwind's 4px grid in 8px steps: 24 between page sections, 16 inside cards and
between related groups, 8 between items, 4 between a label and its value.

**Radius** is concentric: 8 for controls, 12 for cards, 16 for overlays. **Elevation**: resting
surfaces have a border and no shadow (`.surface`); a shadow means the thing floats above the page.

**Layers** are named: `z-header`, `z-dock`, `z-sidebar`, `z-modal`, `z-popover`, `z-toast`,
`z-skip`. `z-10` to `z-50` are for stacking inside one component.

**Motion**: `duration-press` (100ms) for feedback, `duration-enter` (240ms), `duration-exit`
(160ms). Only opacity and transform move. `prefers-reduced-motion` turns it off globally.

## Page anatomy

```tsx
<DashboardLayout>
  <div className="space-y-6">
    <PageHeader
      title="Queue"
      description="6 waiting, longest 41 min"
      actions={<Button>Add walk-in</Button>}
    />
    {/* the worklist */}
    {/* StatGroup, only when a figure changes a decision */}
  </div>
</DashboardLayout>
```

- One `h1` per page, from `PageHeader`. It names the place. No greeting. When the description needs
  loaded data, pass `descriptionPending` so the page does not jump when it arrives.
- One `default` button per view. Its neighbours are `outline`; repeated row actions are `ghost` or
  `outline` size `sm`. More than two header actions go into an overflow menu.
- Critical results and connection trouble live in the status dock (`StatusDock`), never in the page.

## Components

| Need                                        | Use                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------- |
| Title and actions                           | `PageHeader`                                                                    |
| Figures                                     | `StatGroup` with `Stat`                                                         |
| Switch panels / filter in place / long list | `Tabs` / `SegmentedControl` / `Select`, and `Combobox` from about 12 options    |
| Priority                                    | `PriorityBadge`: shape and word, not just colour. An unknown value is shown raw |
| Rows on a wide screen, cards on a phone     | `Table` with `TableCardList`                                                    |
| Loading / failed / empty                    | `DataStatus` and `Skeleton` / `DataError` / `EmptyState`                        |
| Steps                                       | `Stepper`                                                                       |
| Phone number                                | `PhoneInput`                                                                    |
| Reversible removal                          | `toastWithUndo`                                                                 |
| Irreversible step                           | `AlertDialog` that names the thing and the consequence                          |
| Find anything                               | Command palette (`GlobalSearchDialog`)                                          |

## States

Every list and form has all of these. None is blank.

| State                 | Shows                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| Loading               | Skeleton with the size of the final content. A field says "Loading patients" and is `aria-busy` |
| Empty, nothing exists | What will appear here, and the action that creates it                                           |
| Empty, filtered       | What was searched, and a way to clear it                                                        |
| Failed                | What did not load, and "Retry". Never "0" and never an empty list                               |
| Partial               | The parts that loaded, plus the failed part in place                                            |
| Saving                | `Button loading`. The label stays, the width does not change                                    |
| Saved                 | A toast that says what happened, or the changed row itself                                      |
| Overflow              | Names wrap or truncate with a `title`; numbers never truncate                                   |

## Words

Sentence case everywhere. Lead with the object or the outcome: "3 results to verify", "Invoice
INV-2041 paid". Buttons say what happens: "Record vitals", not "Submit". Errors say what happened
and what to do next. Dates are `17 Mar 2026`, times are 24-hour, money is `formatCurrency` (₹, lakh
grouping), phones are `+91 98400 12345`. Use the vocabulary in `CONTEXT.md`. No emoji, no
exclamation marks.

## Accessibility

- One focus ring, defined once in `index.css`. Do not write `outline-none` without a replacement.
- Touch targets are 44px on coarse pointers, set in the base layer.
- Fixed chrome publishes its height (`--header-height`, `--dock-height`, `--tabbar-height`) and
  `scroll-padding` keeps a focused control clear of it. A bar of buttons that sticks to the bottom
  of a form gets `data-footbar`, which adds its height. On short viewports the
  header and tabs scroll away and only the dock stays, because an alert must not push the page down.
- Sizes and breakpoints are in `rem`; nothing with text has a fixed height. Pages work at 320px and
  400% zoom.
- A row of columns inside a panel uses a container query: `cq` on the parent, `cq-md:` on the child.
  It reacts to the space the panel has and to enlarged text, which `md:` does not.
- Blocks stacked under a list that loads go in a `load-in-order` container (`max-lg:load-in-order`
  when they stack only on a phone). They wait for the list, so an empty result cannot move them.
  The page header has a fixed height, so nothing waits for it.
  An error message goes below the figures it explains, for the same reason.
- Shortcuts always use a modifier: `Ctrl/⌘ K` search, `Ctrl/⌘ B` sidebar, `Alt T` notifications.

## Trade-offs

- **Shipped sRGB instead of `oklch()`**: loses wide-gamut colour, keeps old hospital PCs working.
- **Critical dock at the bottom, not a banner on top**: it can cover the end of a page on a phone,
  but it never moves a button under someone's finger and never scrolls away.
- **No greeting, few stat cards**: less friendly at first glance, faster on the fortieth visit.
- **`Stat` count-up removed**: a number that is still moving cannot be read.

## Checking a change

`/design-system` (development builds only) shows every component in every state. Look there first.

`npm run test:visual` builds the app, stubs the backend, pins the clock and runs seven suites from
`tests/visual`. Run one with `npm run test:visual -- focus`.

| Suite           | Fails when                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------- |
| `screens`       | the state gallery or a key page looks different from its stored screenshot                  |
| `layout-shift`  | loading moves the page by 0.05 or more (0.1 when empty or failed), also when slow or zoomed |
| `focus`         | a Tab stop has no ring, a ring under 3:1, or sits behind something; also forced colours     |
| `reflow`        | zoom, large text or 40% longer words cause sideways scrolling or cut-off text               |
| `states`        | a page is blank, crashes, stays loading, hides a failed read, or reports one that worked    |
| `accessibility` | axe finds a WCAG 2.2 AA problem, or two rows have buttons with the same name                |
| `overlays`      | a dialog, menu, drawer or the palette lets focus out, or loses it on closing                |

Set `VISUAL_CHROMIUM_PATH` to use a browser that is already installed.

When a change is meant to look different, run `npm run test:visual:update` and review the image
diff like code. The stored screenshots come from Chromium on Linux. macOS and Windows draw text
differently, so update them on Linux or in CI.

`src/test/design/tokens.test.ts` runs with the unit tests. It checks contrast, that `tokens.css`
matches `tokens.mjs`, and that nobody brought back raw palette classes, text under 12px, one-off
z-index values or hidden focus rings.
