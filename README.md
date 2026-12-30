# Unitor

A pedagogical dimensional-analysis tool for physics and science students.
Build a chain of factor cards, see units cancel between them in matching
colors, and read the final quantity off the result card.

This is the standalone web-app version. Its older sibling is an Obsidian
plugin; the pure-logic core (parser, compute, formatter, expression
evaluator) is shared between them.

**Live site:** <https://itmeson.github.io/unitor-web/>

**Writing a tutorial?** See [`tutorials/README.md`](tutorials/README.md).

## What it looks like

Each card is a quantity or a fraction you type directly onto it. This
chain, written out as text with one card per line, converts a speed:

```
#speed in miles per hour
30 mile/hr
1609 meters / 1 mile
1 hr / 60 min
1 min / 60 sec
#speed in meters per sec
```

On screen it is a horizontal row of cards joined by `×` and `=`. Each
conversion factor cancels a unit against its neighbor — `mile` cancels
with `mile`, `hr` with `hr`, `min` with `min` — in matching colors, so a
student can see the dimensional bookkeeping as they set it up. The
residual units on the result card are `meters / sec`, with the numeric
answer filled in. The `#` lines label the first and last cards. A `##` line on top would label
the whole row.

## Editing cards

- **Add:** **+ Add a card** in an empty calculator, **+** at the end of a
  row, **+ New row** for a separate calculation with its own result, or
  **+ Row here** on the line between two rows.
- **Edit:** click the top or bottom of a card and type. Everything
  updates as you go. Enter or clicking away saves; Esc puts the card
  back as it was.
- **Fractions:** type `1609 meters / 1 mile` straight through and the
  cursor moves to the bottom at the `1`. In `30 mile/hr` the `/` stays on
  top, because a unit follows it. A unit alone on the bottom means one
  of it: `mile` becomes `1 mile`.
- **Label:** click **+ label** above a card or a result, or **+ row
  label** above a whole row. With a mouse these appear when you point at
  the row; on a touch screen they are always there. Click a label to
  change it, and clear it to remove it. A new row can be labelled before
  it has any cards; Enter then goes on to its first card.
- **Move:** Tab goes from top to bottom to the next card, and starts a
  new card after the last one in the document. The up and down arrows
  switch halves.
- **Delete:** the ✕ on the card's corner. Clearing a card and pressing
  Enter does the same.
- **Undo:** the Undo button, or Ctrl+Z when you aren't typing.
- **Paste:** several lines pasted onto a card become several cards.
- **Edit as text** shows the document as plain text beside the cards,
  one card per line. Both stay in step. Use it to paste a whole document.

## Input syntax

The whole syntax in one sentence:

> A card is **`value unit`**, optionally **`value unit / value unit`**.
> The value can be arithmetic; wrap it in parentheses if it starts with
> a constant's name. The unit can be compound (`kg*m/s^2`).

That works because a **value** always starts with a digit, `.`, `-` or
`(`, and a **unit** always starts with a letter. So a `/` begins a
denominator exactly when a number follows it, and otherwise belongs to a
compound unit. **Whitespace is not significant** — `5km` and `5 km` are
the same card, and so are `1 hr/60 min` and `1 hr / 60 min`.

The same syntax works on a card and in **Edit as text**, where each
non-empty, non-comment line is a factor (one card). The result card is
computed automatically. In the text, `---` lines or two or more
consecutive blank lines start a new row with its own result card.

- **Basic quantity:** `5 km`, `9.8 m/s^2`, `0.5 kg*m^2/s^2`. `*` is
  unit-level multiplication, `/` followed by a unit is unit-level
  division.
- **Fraction card:** a `/` followed by a *number* splits a line into
  numerator and denominator: `1.609 km / 1 mi`. Spaces around it are
  optional.
- **Expression card:** arithmetic in the value, no wrapper needed:
  `4*pi*6.4^2 m^2`. Constants `pi`, `π`, and `e` are recognised. The
  factor card shows the pretty-printed expression (`4·π·6.4²`); the
  result card resolves to the number. Use parentheses when the value
  *starts* with a constant — `(pi) m^2` — since a leading letter would
  otherwise read as a unit. Backticks (`` `4*pi*6.4^2` m^2 ``) still
  work and are how this was written before; they are no longer needed.
- **Scientific notation:** `3*10^8` parses as 3 × 10⁸ and displays the same
  way on the card.
- **Bare dimensionless numerators:** `1 / 5 km` is valid, and so is
  `/ 5 km` — an omitted numerator means 1.
- **Reserved:** a line starting with `+`, or with `-` followed by a
  space, is held for a future card-addition syntax and reports an error
  rather than being read as a sign. `-5 m` is an ordinary negative
  quantity.
- **Labels:** a `# label` line immediately before a factor attaches a
  caption above that card. A trailing `# label` at the end of a block
  (with no factor after it) labels the result card. A `## label`
  on the first line of a block labels the whole row.

Errors are reported below the row, naming the card. While a card can't be
read, that row's result shows **?** rather than an answer that leaves the
card out; other rows aren't affected. Where Unitor can tell what you
meant, the message names the fix and an **Apply fix** button rewrites
the card for you — `km` → `1 km`, `pi m^2` → `(pi) m^2`, and a pasted
`−` (typographic minus) → `-`.

## Interactive features

- **On-card editing.** Described above. Every keystroke re-renders.
- **Multiple rows.** Each row is an independent calculation with its own
  result card and a thin separator between them.
- **Cancellation.** Matching unit slots between adjacent cards are struck
  through in a color unique to that pair (8-color palette, cycles if
  there are more than 8 pairs).
- **Flip buttons (⇅).** Each factor card has a small flip button that
  swaps its numerator and denominator.
- **Paste repair.** Pasting from a document, PDF or search result
  silently converts typographic characters the parser can't read —
  `−` (U+2212) to `-`, `×` and `·` to `*`, `m²` to `m^2`, non-breaking
  spaces, `½` to `0.5` — and says what it changed. Paste
  `3 × 10⁸ m/s` out of a textbook and the card renders `3 × 10⁸` back.
  Runs on paste only, never while typing.
- **Copy for Docs.** Copies every row, to paste into Google Docs as tables
  with stacked fractions that can be edited there. Colors, strikethroughs
  and labels come along; the outlines around cards don't. A row too long
  for the page wraps. Pasted where formatting isn't allowed, it is one
  line of text per row, without the card labels.
- **Print.** Prints the cards, or saves them as a PDF from the browser's
  print window. Buttons are left out, a row is never split across pages,
  and there is a line for a name and date at the top. A labelled row with
  no cards prints with space to work in. Ctrl+P does the same.
- **Tidy.** A header button that puts every card in canonical
  spacing (`5km` → `5 km`, `1 hr/60 min` → `1 hr / 60 min`, `/ 5 km` →
  `1 / 5 km`) without changing what anything means — `3*10^8` stays
  `3*10^8`. Cards that don't parse are left alone.
- **Syntax help.** A header popover with the one-sentence rule and ten
  worked examples.
- **Explained errors with one-click fixes.** Parse failures are named
  in plain language rather than reported as "could not parse quantity",
  and carry a stable code, a column, and — where the intent is
  guessable — a corrected card applied by an **Apply fix** button.
- **Copy, then place (⧉).** Copying a card doesn't change anything until
  you choose where it goes: each row's **+** becomes **Place here** and
  **+ New row** becomes **Place in new row**. Esc or Cancel stops. Result
  cards copy as the rounded value and residual units, so an answer can be
  carried into another row. While **Edit as text** is open, the copy goes
  in at the text cursor instead.
- **Delete button (✕).** Removes a card and its label, or the whole row
  if it was the only card. A row with a label of its own stays, ready for
  new cards; clear its label to remove it. Undo brings it back.
- **Star buttons (☆/★).** Toggle a factor into/out of the library
  palette. Unlabeled cards prompt for a label first.
- **Library palette.** A side panel (toggled from the header) listing
  saved conversion factors. Click a row to copy it, then choose where it
  goes, as with ⧉. Import/export as JSON files, so teachers can distribute curated factor
  sets and students can build their own over time.
- **Shareable URLs.** Source and library are deflate-compressed and
  base64url-encoded into a `?d=` query parameter. The "Copy share link"
  button copies the current URL; anyone who opens it sees the same
  cards and library. A clipboard fallback via `document.execCommand`
  handles Canvas/LMS iframe embeds where the modern Clipboard API is
  blocked by Permissions Policy. Legacy URLs using the older `?lib=` +
  `#source` format are still decoded on boot.
- **Open in new tab.** A header link that opens the current state in a
  full browser tab — useful when Unitor is embedded in a Canvas iframe.
- **Recents.** A header dropdown listing the last 20 URLs the user has
  edited, stored in `localStorage` under `unitor:recents`. Writes are
  throttled (every 2 minutes + a `beforeunload` flush) so closing a tab
  without bookmarking still leaves a recoverable snapshot. Each entry is
  labelled by the document's first `#label` line.
- **Mobile menu.** On narrow screens the header actions collapse behind
  a `⋮` button to avoid overlapping the branding.

The URL is the sole source of truth for document content. A bare URL is
a blank calculator; there is no default demo block. `localStorage` is
used only for the recents list and the library-panel open/closed
preference.

## Running locally

Requirements: Node.js 18 or newer. (Only needed for development — the
built app is static HTML/CSS/JS.)

```
npm install
npm run dev
```

Then open <http://127.0.0.1:5173>. The dev server rebuilds and serves
`dist/app.js` on every save.

Other scripts:

- `npm run build` — type-check and produce a production bundle in
  `dist/app.js`.
- `npm run typecheck` — TypeScript check only, no emit.
- `npm run test` — run the parser/compute/format/library/recents/compress
  harness in `src/harness.ts`.
- `npm run lint` — ESLint.

## Deploying

The app is a static site: `index.html`, `styles.css`, and `dist/app.js`.
Any static host will serve it. There is no backend.

Pushing to `master` publishes the app and everything in `tutorials/` to
GitHub Pages, usually within a few minutes
(`.github/workflows/pages.yml`). The workflow builds but doesn't run the
tests, so run `npm test` first. Work that isn't ready belongs on another
branch.

## Project layout

```
src/
  app.ts         — entry point: DOM wiring, persistence, flip/copy/star/
                   share/recents UI, undo, mobile menu toggle
  card-editor.ts — on-card editing: the floating fraction inputs, focus
                   and keyboard handling
  card-ops.ts    — the pure half of card editing: opening, committing,
                   adding and deleting cards as changes to source lines
  render.ts      — DOM renderer (pure function of source string)
  parser.ts      — parseBlock, parseDocument, parseLine,
                   parseUnitExpression, flipLine
  docs-copy.ts   — the cards as HTML tables and as text, for Google Docs
  compute.ts     — slot-based cancellation with pair IDs
  format.ts      — formatResultValue, superscript, prettyPrintExpression,
                   serializeResultAsFactorLine
  diagnostics.ts — parse-failure explanations and suggested fixes
  normalize.ts   — repairs typographic characters in pasted text
  corpus.ts      — regression fixture: every documented example, plus
                   intended-change and guard cases
  corpus-snapshot.ts — GENERATED pin of current behaviour
  expression.ts  — recursive-descent evaluator for arithmetic in values
  library.ts     — pure in-memory library store (add, remove, has,
                   import/export, URL encode/decode)
  palette.ts     — DOM renderer for the library side panel
  recents.ts     — localStorage-backed recent-URLs list with labels and
                   relative-time formatting
  compress.ts    — deflate + base64url encoding for URL state
  harness.ts     — test harness
scripts/
  run-harness.mjs — bundles src/harness.ts and runs it under node
tutorials/       — student tutorials, the templates for new ones, and a
                   guide to writing and publishing them
index.html       — app shell: header, cards pane, optional text pane,
                   library panel, mobile menu styles
styles.css       — card rendering, library palette, recents dropdown;
                   self-contained CSS custom properties with dark-mode
                   override via prefers-color-scheme
esbuild.config.mjs — dev server + production bundler
```

`parser.ts`, `compute.ts`, `format.ts`, `expression.ts`, `library.ts`,
`recents.ts`, `card-ops.ts`, and `compress.ts` have zero DOM or browser
dependencies and can be run in Node directly. `render.ts`, `palette.ts`,
`card-editor.ts`, and `app.ts` are the files that touch the DOM.

## Author

Mark Betnel, Seattle Academy. Originally built as an Obsidian plugin for
classroom use; the web app exists so students can access it without
installing anything.

## License

0-BSD. See `LICENSE`.
