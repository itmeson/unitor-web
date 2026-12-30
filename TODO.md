# Unitor web app — roadmap and deferred issues

## Roadmap

### Done
- TypeScript + esbuild scaffold with dev server, production build,
  typecheck, lint, and test scripts
- Pure-logic core ported from the Obsidian plugin: parser, compute,
  format, expression evaluator (no Obsidian imports, runs under node)
- Test harness (`src/harness.ts`) runnable via `npm run test`
- DOM renderer (`src/render.ts`) rewritten as a standalone function,
  replacing Obsidian's `createDiv`/`createSpan`/`createEl` helpers
- Self-contained CSS with `--unitor-*` custom properties and a
  `prefers-color-scheme: dark` override
- Two-pane layout: source textarea on the left, live preview on the
  right, re-rendering on every keystroke
- URL hash + localStorage persistence with priority ordering
  (hash → localStorage → default block), and a hashchange listener so
  address-bar edits and paste-into-private-window both work
- "Copy share link" header button with clipboard-API fallback messaging
- Card flipping: each factor card has a ⇅ button that rewrites its
  source line via `flipLine`, updates the textarea, and runs the full
  persist + re-render pipeline
- Multi-block document model: `---` lines or 2+ consecutive blank
  lines split the textarea into independent blocks, rendered with a
  thin horizontal separator. Flip buttons continue to work across
  blocks thanks to absolute source-line indices. Harness covers the
  split rules.
- Copy-card affordance: each factor card and the result card carries a
  ⧉ button that inserts the card's source at the textarea cursor, on
  its own line, preserving any `#label` line. Result cards synthesize
  a factor line from the rounded value + residual units, using a
  parseable scientific form (`3*10^8 m/s`) so the inserted text
  round-trips through `parseBlock`.
- Repo cleanup: deleted `src/_legacy/` and the Obsidian release
  artifacts (`manifest.json`, `version-bump.mjs`, `versions.json`);
  dropped their entries from `tsconfig.json` and `eslint.config.mts`
- Stored conversion factors: `src/library.ts` stores a versioned
  `{ label, source }` list in localStorage; `src/palette.ts` renders
  a toggleable right-hand side panel with an Add form, Import/Export
  buttons, and click-to-insert entries. Factor cards gained a ☆/★
  star button that toggles library membership (prompting for a label
  on unlabeled cards). Export downloads the current library as a JSON
  file so teachers can share curated sets; Import merges an uploaded
  file, skipping duplicates by (label, source). Harness covers the
  store's add/remove/hasEntry/round-trip/import-merge behavior.
- Teacher-shareable URLs with embedded state: `?lib=` carries the
  library JSON alongside `#source`, so a single URL captures both the
  source and the factor palette. The share-link button always copies
  the current URL so "send this to a student" and "bookmark this for
  later" are the same action. Harness covers `encodeLibraryForUrl`
  compactness and `encode → decode` round-trip plus malformed-input
  fallbacks.
- URL-as-sole-state persistence: localStorage no longer holds
  document content. Every edit updates the URL in place via
  `history.replaceState`; an empty calculator is marked with a
  `?doc` sentinel so a shared blank state round-trips. This
  eliminates the accumulation pattern (the student's prior state
  can't leak into a teacher-shared link) and makes the tool behave
  the same in normal, private, and incognito tabs.
- Compressed URL encoding (`src/compress.ts`): source and library
  are concatenated with a NUL separator, deflated via pako (raw
  deflate, no headers), and base64url-encoded into a single `?d=`
  query parameter. Typically 3–4× shorter than the legacy
  `?lib=` + `#source` percent-encoded format, bringing a 20-line
  source + 20-factor library well under the ~2 KB LMS/email URL
  limit. Legacy URLs (`?lib=`/`#source`) are still decoded on boot
  so previously-shared links work forever. Harness covers
  encode/decode round-trips, empty-state handling, garbage-input
  rejection, and a size-improvement assertion.
- Recents list for crash recovery: localStorage keeps a small
  (`MAX_RECENTS = 20`) list of URLs the user has edited under
  `unitor:recents`. Writes are throttled to once every two minutes
  during active editing plus a `beforeunload` flush, so closing a
  tab without bookmarking still leaves a recoverable snapshot. The
  header's "Recent" button opens a dropdown that labels each entry
  by its first `#label` line (falling back to first non-empty source
  line, then a library-size hint, then "(empty calculator)") and its
  save time relative to now. Harness covers dedup, cap, label
  priority, empty-URL refusal, and relative-time thresholds.
- Source ↔ preview linking: clicking a card in the preview selects
  and scrolls to its source line in the textarea; moving the cursor
  in the textarea highlights the corresponding card with a subtle
  ring. Uses `data-source-line` attributes on card wrappers and
  event delegation — no callbacks needed in the renderer.
- Configurable significant figures: a header-bar spinner (1–10,
  default 3) controls how many sig figs result cards display. The
  value is encoded in the compressed URL state so shared links
  preserve the teacher's choice. Changing the input re-renders all
  result tiles immediately. Backward compatible: URLs without the
  options segment default to 3. Harness covers format, serialize,
  and compress round-trip with non-default values.

- **Syntax revision for the new term (Sept 2026).** Five steps from
  `STUDENT-FEEDBACK-PLAN.md`, which analyses student feedback after the
  first term of classroom use and finds that four of the six reported
  issues — spaces, explicit `1`s, backticks, and leading decimal points
  like `.2 m/s` — are one problem with one fix.

  - *Corpus regression fixture* (`src/corpus.ts`, `src/corpus-snapshot.ts`,
    `npm run test:update-corpus`). 57 entries: every source example in
    the README, CONTEXT and tutorials, document-structure cases, the
    inputs the grammar change was meant to start accepting, and guards
    that must keep failing. `describeDocument` reduces each to a
    deterministic description including **cancellation pair IDs**, so a
    change in *which* unit cancels against which is caught, not just the
    final value. The harness labels a moved entry "EXPECTED CHANGE"
    (tagged in `corpus.ts`) or "UNEXPECTED — a regression"; regeneration
    is a separate command from `npm test` on purpose, because a fixture
    that auto-heals on failure is worthless.

  - *Explained errors with one-click fixes* (`src/diagnostics.ts`). 14
    named diagnostic codes replacing three generic messages, each with a
    student-facing explanation, a column, and usually a corrected line
    that `RenderCallbacks.onFix` applies through the same splice path as
    ⇅. `parseLine` returns a `Diagnostic` rather than a string — use the
    exported `isFactor` to discriminate.

    The parser hands the diagnostic layer a `canParse` oracle, so **a
    suggestion is never offered unless it parses**. That is structural,
    not incidental: a sweep of 21 malformed inputs found 8 whose fix
    produced a second, unrelated error, and the hand-written test table
    had missed every one. One bounded level of chaining turns doubly
    broken input into a single click (`2·5 m` → `` `2*5` m ``).

  - *The unified grammar change*. `QUANTITY_RE` is gone. Its replacement,
    `splitValueAndUnit`, takes the longest prefix that evaluates as
    arithmetic *and* leaves a valid unit expression — one rule
    subsuming every case the old regex special-cased plus several it
    rejected. `splitOnLineLevelDivision` decides fraction-vs-compound by
    whether a *value* follows the `/`, not by whitespace.

    Verified as a pure widening: all documented examples, structure
    cases and guards unchanged; only entries tagged `expectedToChange`
    moved; nothing reported UNEXPECTED.

  - *Paste normalisation* (`src/normalize.ts`). Repairs pasted
    typography — U+2212, `×`, `·`, `÷`, superscript runs, NBSP, vulgar
    fractions — on the textarea's `paste` event. Paste `3 × 10⁸ m/s`
    from a textbook and the card renders `3 × 10⁸` back.

  - *Tidy and syntax help.* `tidyLine`/`tidyDocument` canonicalise
    spacing textually; a header popover carries the one-sentence rule
    and ten examples.

  Four decisions taken during the work are worth not relitigating:

  1. **Bare unit lines stay errors.** `mile` does *not* become a 1-mile
     card. The students' complaint was the `1` in `1609 meters / 1 mile`,
     which the slash rule removes on its own; letting any bare word
     parse would turn a stray note ("answer", "speed") into a silent
     card. Implicit 1 survives only for an omitted numerator (`/ 5 km`).
  2. **A line-leading `+`, or `-` followed by a space, is reserved.**
     The one place whitespace still carries meaning, and it earns the
     exception: otherwise `- 10 mi/hr` silently multiplies by a negative
     instead of reporting that addition isn't supported. A silent wrong
     answer is the worst outcome for a teaching tool. `-5 m` without the
     space is still an ordinary negative quantity.
  3. **Normalisation runs on paste, never on input.** The preview
     re-parses every keystroke and `.2` is a prefix of `.25`, so a
     normaliser running while typing would corrupt input mid-word. It is
     also silent, unlike every other repair in the app, because nobody
     *chose* U+2212 — a PDF did. There is no convention to teach.
  4. **Tidy is textual, not parse-and-reserialize.** The obvious
     implementation would rewrite `3*10^8 m/s` as `300000000 m/s`,
     destroying the notation students are learning.

  Unplanned bonuses: values may contain spaces when unambiguous
  (`4 * pi * 6.4^2 m^2`), and unit expressions tolerate spaces around
  their operators (`mi / hr`) while still rejecting a space *inside* a
  term (`kg m` stays an error, not the unit `kgm`).

- **Line numbers and error placeholders.** A scroll-synced gutter beside
  the textarea, with the cursor's line marked. Soft wrap is off
  (`wrap="off"` plus `white-space: pre`) so one logical line is always
  one visual row — without that the numbers drift. Lines that fail to
  parse now render a dashed placeholder card *in position*, labelled
  with their line number, so the card sequence always matches the source
  sequence; previously a broken line vanished and every later card
  shifted left.

- **On-card editing (Dec 2026).** Cards are typed on directly, into the
  top and bottom of the fraction, replacing the always-visible text pane.
  Adds + / New row buttons, undo, and an "Edit as text" toggle for the
  old pane. A row with a broken card shows "?" instead of a result.
  Supersedes `card-editing-proposal.docx`. A one-line variant was built
  first and dropped as more confusing than the two panes. Clicking a card
  now edits it rather than selecting its source line. See "Editing model"
  in `CONTEXT.md`.

- **Tutorial rewrite.** `starter_work.html` now teaches on-card editing
  and no longer says spaces are required.

- **Copy-and-place, and delete buttons (Dec 2026).** ⧉ used to insert at
  the textarea cursor, which means nothing with the text hidden. Copying
  a card, a result or a library factor now asks where it goes. Factors
  are mostly copied to build a *new* calculation, so putting the copy
  beside the original was considered and rejected. ✕ deletes a card.
  Moving is copy, place, delete; dragging waits for evidence that
  students need it.

- **Term-start pass (Dec 2026).** Tutorial templates preview as working
  pages with every edit spot marked `EDIT`; `tutorials/README.md` covers
  making, checking and publishing one. The header collapses into the ⋮
  menu below 1060px (860 before Print and Copy for Docs), since it overlapped beside tutorial instructions.

- **Click-to-edit labels (Dec 2026).** Factors and results can be
  labelled in place, and a new `## label` line labels a whole row. A
  labelled row survives losing its last card. Long labels wrap instead of
  being cut off. The star button uses a label that is still being typed.

- **Rows between rows (Dec 2026).** "+ Row here" on the line between two
  rows, also a destination for a copied card. A new row can be labelled
  before it has a card. Clicking a label while a card is open now works;
  the label box used to close as soon as it opened.

- **Print view (Dec 2026).** A Print button and print styles, which also
  cover Save as PDF. Before this, printing lost everything past the first
  page, and fraction bars (drawn as backgrounds) didn't print at all.
  Checked in Chrome only.

- **Copy for Docs (Dec 2026).** One editable table per row, chosen over
  formatted text and a picture after pasting all three into Google Docs.
  Copies plain text alongside. Not tried in Word or Safari.

### In progress / next

- **Nothing in flight.** The syntax revision, on-card editing and labels
  are done. The next move is classroom use: the harness can only prove
  that behaviour didn't regress, not that students find it easier.

- **Card editing follow-ups.** Reordering cards and rows.
  The open card's own units lose their cancellation colours while it is
  being typed in. Not yet tried with a screen reader.

- **Issue 1 — "calculations on cards is not intuitive" — still
  undiagnosed.** The one piece of student feedback not yet acted on,
  because it isn't clear what they meant. `STUDENT-FEEDBACK-PLAN.md` §1
  ranks five readings against the code and gives three 20-minute probes
  to tell them apart. Do the observation before building anything.

  The likeliest reading is that the *arithmetic* is invisible: the cards
  show unit bookkeeping beautifully and numeric bookkeeping not at all.
  If so the fix is small — `compute()` already walks the factors in
  order doing exactly that multiplication, so returning the ordered
  `(value, side)` list lets the result card show `5 × 1609 ÷ 60 ÷ 60 =
  1.34`. Roughly half a day, and worth building even if that is not what
  they meant.

- **A blank line at the very end drops the result label.** In Edit as
  text, `5 km`, `# answer`, then Enter: the label disappears. Labelling
  by clicking tidies this away. The parser could forgive it.

### Under consideration

- **Learning mode.** Cancellation currently appears the instant the
  source parses, which does the pedagogically valuable part *for* the
  student. Full brief in `STUDENT-FEEDBACK-PLAN.md` §5, including why
  this is a render-layer change rather than a model one: `compute()`
  already holds every cancellation as a `pairId`, so learning mode needs
  only to withhold the answer and validate a claim against it. Four
  mechanisms sketched, click-to-pair the strongest, ~2–4 days.

- **Card addition and subtraction with unit-compatibility errors.** The
  syntax is already carved out — a line-leading `+` or `- ` is reserved
  and currently reports "chains multiply; addition isn't supported yet".
  The pedagogically valuable part is the error, not the arithmetic:
  "cannot add mi/hr to km" shows a student *why* it's wrong.

- **Named physical constants** (c, g, h, k_B, …); today only `pi`, `π`,
  `e`. Decide the spelling before building: a bare `g` is ambiguous with
  grams, so these need an explicit marker (`@c`, `$c`) or they become
  backticks-by-another-name — a syntax nobody can guess from examples.

- **Parentheses in unit expressions.** Now has a conflict to resolve
  first: `/(` is reserved for "denominator starting with a parenthesised
  value", since a value may start with `(`. Unit grouping would need a
  different spelling.

- **Retiring the unreachable diagnostics.** Six codes no longer fire
  because their inputs simply parse. They are harmless and act as
  regression sentinels; revisit after a term of use.

- **Backticks.** Deprecated but still accepted, and kept that way
  indefinitely so every URL and tutorial written before the change keeps
  working. There is no reason to remove them.

- **Typed (not pasted) Unicode.** Normalisation only runs on paste, so
  `×` and `²` typed directly, or arriving inside a shared URL, are still
  errors — with a diagnostic that names them. Decide whether the parser
  should accept them natively rather than widening normalisation to
  input, which the `.2`/`.25` prefix problem rules out.

- **Gutter and long lines.** Soft wrap is off so the numbers stay
  aligned, which means a long line scrolls horizontally. Factor lines
  are short so this should be rare; watch for it on Chromebooks.

- **Error message placement.** Placeholder cards carry the line number
  and the full message as a tooltip, with the message itself still
  listed below the preview. If students don't connect the two, consider
  moving the message into the card.

### Later

- **Clear-all button.** Wipe the textarea and library in one click
  (navigating to a bare `?doc` URL). Needs a confirm prompt since it's
  destructive. Recents will still contain the prior state so recovery
  remains one click away.
- **Tutorial / walkthrough links.** The bare URL is a blank calculator;
  there is no built-in demo. An onboarding path would ship as a distinct
  URL whose state seeds a worked example, linked from the header.
- Fractional unit exponents
- Minimum sig figs derived from inputs (the configurable sig-fig count
  is a ceiling; add a floor)
- Strict-teaching sig-figs mode (display exactly the min sig figs of
  the inputs)
- Preloaded starter libraries per discipline
- Inline rendering inside the textarea (would require swapping the
  plain `<textarea>` for a code-editor component; lower value now that
  the side preview is already live)

---

## Details

### Multiple blocks — status
Implemented via a document-level parser: the textarea is split on
either a `---` line (trimmed, all dashes, 3+) or on runs of 2+
consecutive blank lines. Each block is parsed independently with its
own cancellation, errors, labels, and `resultLabel`. The preview pane
renders blocks in order with a thin `<hr>` separator between them.
Block `startLine` offsets keep `sourceLine` indices absolute across
the full document, so the existing flip handler works without any
changes. URL sharing encodes the entire document in the hash as
before, which is fine for the current block sizes.

Follow-ups that did not feel worth building immediately:
- Collapsible regions (row labels now serve as headers)
- A "jump to block" TOC if documents grow long
- Tab UI if a single scrolling preview gets unwieldy

### Export
Students need to paste worked problems into lab reports. Possible
outputs:

- **Plain text** — already works via the textarea. Could add a "Copy
  source" button alongside "Copy share link".
- **Markdown / unicode** — copy a pretty text representation of the
  whole chain (`5 km · 1 hr / 3600 s = 0.00139 km/s`). Handy for
  pasting into Google Docs.
- **Image (PNG / SVG)** — render the preview to an image and download.
  Works well for visual cancellation but can't be edited downstream.
- **PDF** — done, by way of printing. See the print section at the end
  of `styles.css`.

Copy for Docs (`src/docs-copy.ts`) covers the common "paste into doc"
flow, with formatting and as plain text.

### Expression cards — status

Arithmetic in the value needs no wrapper: `4*pi*6.4^2 m^2` parses, and
the factor card shows the pretty-printed `4·π·6.4²`. Backticks still
work and are kept indefinitely for old URLs and tutorials, but nothing
requires them.

Values may contain spaces where unambiguous (`4 * pi * 6.4^2 m^2`) and
parentheses group freely (`(4/3)*pi*6.4^3 m^3`).

The one remaining restriction: a value may not *start* with a constant's
name, because a leading letter reads as a unit. `pi m^2` is an error
that suggests `(pi) m^2`. This is also why named physical constants need
an explicit marker before they ship — see "Under consideration".

### Number notation in parser — status

Handled: scientific notation (`3*10^8`, displayed `3 × 10⁸`), leading
decimal points (`.2`), trailing ones (`2.`), signs, `1e5`, and any
arithmetic the evaluator accepts. There is now exactly one definition of
a number, in `expression.ts`; the parser's duplicate is gone, which is
what made `.2 m/s` fail while `` `.2` m/s `` worked.

Still open:

- A literal `×` or a Unicode superscript is repaired on *paste* but is
  still an error if typed directly or if it arrives inside a shared URL.
  Widening the normaliser to run on input is ruled out (it would corrupt
  text mid-keystroke), so the choice is whether the parser accepts them
  natively.
- Thousands separators stay an error by design: `1,609` means
  one-and-a-bit in much of the world, so Unitor asks rather than
  guessing, via a one-click "did you mean 1609?" fix.

### Compound units — remaining follow-ups

Compound unit expressions (`kg*m/s^2`, `m^2`) work, and whitespace
around their operators is now insignificant (`mi / hr` is the same as
`mi/hr`). Whitespace *inside* a term is still an error: `5 kg m` has no
operator joining the units and must not silently become `kgm`.

Not yet addressed:

- **Parentheses in unit expressions.** Blocked on a naming conflict: a
  `/` followed by `(` already means "denominator starting with a
  parenthesised value", since values may start with `(`. Unit grouping
  needs a different spelling, and the decision should be made before
  anyone relies on either reading.
- Fractional exponents (only integers today).

### Stored conversion factors — status
Implemented via a side palette. `src/library.ts` is a pure store
(localStorage-backed) of `{ label, source }` entries keyed by a
`version: 1` envelope so future schema changes can migrate forward.
`src/palette.ts` renders the panel statelessly — header with
Import/Export buttons, an Add-new form, and a scrollable list of
rows. The panel lives as a third grid column in the workspace and is
shown/hidden by a "Show library / Hide library" button in the header;
its open/closed state persists in localStorage. Factor cards render
a ☆/★ button that toggles library membership; unlabeled cards prompt
for a label before saving. Clicking a palette row inserts the
`#label \n source` snippet at the textarea cursor (same pipeline as
the card copy button). Export downloads the current library as a
pretty-printed JSON file; Import reads a file via a hidden file input
and merges by (label, source) exact match, skipping duplicates so
re-imports are idempotent.

Follow-ups deferred:
- Preloaded starter sets per discipline (chemistry, mechanics, etc.).
  We start empty so teachers can build and export their own.
- In-page label editing (today you'd delete and re-add).
- A `/search` or autocomplete affordance inside the textarea for
  discoverability when the library grows large.
- Cross-device sync / shared class libraries.

### URL-as-sole-state persistence — status
The URL is the single source of truth for document content. Source
and library are deflate-compressed and base64url-encoded into a
single `?d=` query parameter (`src/compress.ts`). A `?doc` sentinel
marks the intentionally-empty-calculator case so a shared blank link
round-trips instead of reverting to the bare-URL default. Every edit
(typing, flip, star, palette add/delete/import/export) writes the
new state to the URL in place via `history.replaceState`.
localStorage never holds content.

On boot, priority is: `?d=` (new compressed) → `?lib=` + `#source`
(legacy uncompressed, for backward compat) → bare URL (empty
calculator). Legacy URLs work forever; newly generated URLs always
use `?d=`. The `hashchange` listener re-syncs the textarea on
external address-bar edits (relevant for legacy URLs) but does not
re-read `?lib=`.

The compressed format concatenates source and library JSON with a
NUL separator, runs raw deflate via pako, and base64url-encodes the
result. Typical compression ratio is 3–4× vs. the legacy format; a
20-line source + 20-factor library comes in around 800 bytes instead
of 3 KB. `exportLibrary` stays pretty-printed for JSON file
downloads. Malformed `?d=` or `?lib=` values fall back to an empty
state rather than crashing the page.

The trade-off for URL-as-sole-state — close a tab without
bookmarking and your work is gone — is softened by the recents list
described below.

### Recents list — status
Because content lives only in the URL, closing a tab without
bookmarking would otherwise lose work. `src/recents.ts` backs a
small `unitor:recents` localStorage entry with the last
`MAX_RECENTS = 20` URLs the user has edited, versioned the same way
as the library so future schema changes stay additive.

The app records to recents only after the user's first edit in the
session (so a student opening a teacher link and not touching it
doesn't pollute their recents), throttled to once every two minutes
while editing plus one final `beforeunload` flush so closing the
tab right after typing still captures the final state. Dedup is by
exact URL — repeated edits to the same document refresh one row
rather than filling the list with intermediate versions.

The "Recent" header button opens a floating dropdown of these URLs.
Each row labels the entry by the document's first `#label` line,
falling back to the first non-empty source line, then a library-
size hint like "3 factors", then "(empty calculator)". Relative
save times ("3 minutes ago", "yesterday") are fixed-threshold and
locale-formatted beyond a week. Clicking a row navigates the tab,
which triggers a fresh boot with the stored URL's state.

A dev handle is exposed on `window.unitor` for console inspection:
`library`, `source`, `recents`, and `hasEdited` are live getters,
`urlHasState()` is callable, and `MAX_RECENTS` is a constant.
Harmless and useful for triaging reports about surprising state.

Follow-ups deferred:
- URL length mitigation beyond compression (short-link service) if
  real-world libraries exceed even the compressed URL's headroom.
  Current deflate + base64url encoding is probably enough for
  classroom-sized libraries (~40 factors + 30 lines stays under 2 KB).
- Full-document export/import (source + library in one `.json` or
  `.unitor` file) as an escape valve for very large factor sets that
  don't fit in a URL. Teachers would distribute a file instead of a
  link.
- A "pin" affordance for recents entries the student wants to keep
  around even as older work pushes newer items off the list.
- Cross-device sync for recents (e.g., behind a login). Probably
  out of scope for a classroom tool; bookmarks and share-links cover
  the cross-device story.

### Card addition and subtraction

Today every line is a multiplicative factor. The syntax for this feature
is already reserved: a line beginning with `+`, or with `-` followed by a
space, does not parse and reports "Unitor chains multiply — adding and
subtracting cards isn't supported yet".

That reservation exists for a specific reason. Once values could carry a
sign, `- 10 mi/hr` would otherwise parse as *negative ten*, so a student
who meant subtraction would silently get a multiplication by a negative
rather than an error. Both sides are pinned in the corpus
(`guard-leading-minus-reserved`, `guard-negative-value-still-parses`).

Possible syntax:

```
60 mi / hr
+ 10 mi / hr
```

**Unit compatibility is the pedagogically valuable part**: show an error
("cannot add mi/hr to km — incompatible units") when dimensions don't
match, so students *see* why it's wrong rather than getting a nonsense
number.

Design questions:
- Can multiplicative chains and additive operations mix in one block?
  Probably needs grouping syntax or blank-line separation.
- Auto-convert when units are compatible but not identical (mi/hr +
  km/hr)? Probably not initially — make students do the conversion
  explicitly.

### Significant figures — follow-ups
Results are rounded to at most 3 sig figs for display, and
large/small magnitudes switch to scientific notation. Still open:

- **Minimum sig figs based on inputs.** Track the sig figs of each
  input quantity and ensure the displayed result has at least as many
  as the most precise input requires (capped at the max). The current
  3 is a ceiling; add a floor derived from the inputs.
- A stricter teaching mode that displays exactly the min sig figs of
  the inputs (the textbook rule for mult/div).

### Card labels — status
Card annotations via a `# label` line above a factor are implemented,
as are the trailing `# label` for the result card and `## label` on a
row's first line for the whole row. All three are edited in place.
A card that can't be read shows its number instead of its label until it
is fixed.

### Card copying — status
Implemented: each factor card and the result card carries a ⧉ button
at the bottom-left corner (the flip button ⇅ sits at the bottom-right).
Clicking inserts the card's source at the textarea cursor, on its own
line — the handler in `app.ts` auto-adds leading/trailing newlines
when the cursor is mid-line so the snippet never glues onto an
adjacent line, then runs the same persist + re-render pipeline as
typing.

Snippet shape:
- Factor card: the original source line, preceded by a `#label` line
  if one was present above it.
- Result card: a synthesized factor line `value units`, preceded by
  the block's `resultLabel` if set. The value is rounded to 3 sig
  figs and rendered as a plain decimal in the comfortable range, as
  `mantissa*10^exp` (not the Unicode `× 10ⁿ` display form) outside
  it, and negatives-only unit expressions fall back to signed
  exponents (`60 s^-1`) because a bare leading `/` is not a valid
  unit expression.

Serializers live in `src/format.ts` (`serializeResultValue`,
`serializeUnits`, `serializeResultAsFactorLine`). Harness covers
rounding, the three magnitude ranges, each unit-exponent shape, and
end-to-end round-trip through `parseBlock` for three representative
result shapes.

### Card flipping — status
Implemented: each factor card carries a ⇅ button that calls `flipLine`
on the corresponding source line, writes the new value into the
textarea, and runs the same persist + re-render pipeline as typing. A
flip on a card already in a cancellation pair recomputes cancellation
against its new neighbors correctly (cancellation is purely a function
of the post-flip source). The flip preserves expression-card syntax —
backtick expressions move between numerator and denominator positions
intact.
