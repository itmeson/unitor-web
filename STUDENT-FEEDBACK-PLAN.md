# Unitor — student feedback response plan (Sept 2026)

Plans for six issues raised after the first term of classroom use. Five
are fixes to make before the new term; issue 5 (learning mode) is a
brief for a later version. **Nothing here is implemented yet.**

Issue 6 was raised after the first draft of this document. It is
numbered last but appears *before* issue 5 below, because it belongs
with the syntax cluster (2, 3, 4) rather than with the learning-mode
brief.

Scope decision: **parser and error-messaging only.** The two-pane
textarea + preview layout stays. The card-editing refactor in
`card-editing-proposal.docx` is not on the table for this term, though
issue 1 below bears on whether it should be later.

---

## The headline finding

Issues 2, 3, 4, and 6 are not four problems. They are one problem seen
from four angles, and one parser change fixes all of them.

The current grammar makes **whitespace load-bearing and invisible**, and
then works around the resulting ambiguity with a second invisible
mechanism (backticks). Students are right that it is inconsistent — the
table below is what they are actually experiencing. Every row was
verified by running the current `parseLine` (2026-09-20):

| Input | Today | Why |
|---|---|---|
| `5 km` | ✅ `5 km` | |
| `5km` | ❌ *could not parse quantity* | space between value and unit is mandatory |
| `30 mile/hr` | ✅ compound unit | `/` with no spaces = unit-level |
| `60 mi / hr` | ❌ *could not parse denominator: "hr"* | `/` with spaces = fraction; a denominator must start with a number |
| `1609 meters / 1 mile` | ✅ fraction card | |
| `1609 meters/mile` | ✅ same value, one card | |
| `1 hr /60 min` | ❌ *could not parse quantity* | spaces must be on **both** sides |
| `1 hr/ 60 min` | ❌ *could not parse quantity* | same |
| `3*10^8 m/s` | ✅ `3 × 10⁸ m/s` | scientific notation is special-cased |
| `4*pi*6.4^2 m^2` | ❌ *could not parse quantity* | arithmetic needs backticks… |
| `` `4*pi*6.4^2` m^2 `` | ✅ `4·π·6.4²` | …except the one case above, which doesn't |
| `0.2 m/s` | ✅ `0.2 m/s` | |
| `.2 m/s` | ❌ *could not parse quantity* | the **parser's** number grammar requires a leading digit… |
| `` `.2` m/s `` | ✅ `0.2 m/s` | …but the **expression** grammar doesn't. See below. |
| `1/2 m` | ❌ | |

Note rows 4/5/6: **`1609 meters / 1 mile` and `1609 meters/mile` produce
the same number.** The fraction-vs-compound distinction is *presentational*
except when the denominator carries an explicit value other than 1. So
the invisible space rule is defending a distinction that mostly doesn't
matter — while producing hard errors when students guess wrong.

Note the `3*10^8` / `4*pi*6.4^2` pair: these are the same shape, and one
needs backticks and one doesn't. That *is* inconsistent; the students
are describing the code accurately.

### There are two number grammars, and the wrong one is in front

The `.2` rows above are not a separate bug. The codebase defines a
number **twice**, in two places, and they disagree:

| | Pattern | `.2` | `+5` | `-.5` | `.5e2` | `2.` | `1,609` |
|---|---|---|---|---|---|---|---|
| `parser.ts` `QUANTITY_RE` | `-?\d+(\.\d+)?([eE][-+]?\d+)?` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `expression.ts` `NUMBER_RE` | `(\d+(\.\d+)?\|\.\d+)([eE][-+]?\d+)?` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |

The expression evaluator has the better grammar — it already handles
leading decimal points, signs, and `.5e2` — and students only reach it
by going through backticks. So the *harder* syntax is the one that
accepts the more natural numbers. That's the whole issue in one line.

**This is why issue 6 below is free.** The §4 fix routes the value slot
through `evaluateExpression`, which deletes `QUANTITY_RE`'s duplicate,
inferior number grammar. `.2 m/s` then works for the same reason
`` `.2` m/s `` already does.

### The replacement rule

One sentence, for students:

> A card is **`value unit`**, optionally **`value unit / value unit`**.
> The value can be arithmetic — wrap it in parentheses if it contains
> spaces or a division sign. The unit can be compound (`kg*m/s^2`).
> Leaving the value out means 1.

Three lexical facts make this unambiguous without any whitespace rule:

1. A **value** always starts with a digit, `.`, `-`, `+`, or `(`.
2. A **unit** always starts with a letter.
3. Therefore a `/` starts a new denominator **iff** the next non-space
   character starts a value. Otherwise it is part of the unit expression.

(The value-start set is deliberately identical to what
`expression.ts` already tokenises, so there is one definition of
"a value starts here," not two.)

Under this rule, whitespace becomes insignificant everywhere and
backticks become unnecessary. Critically, **no currently-valid input
changes meaning** — the change is purely a widening.

---

## 1. "Calculations on cards is not intuitive"

*(Mark: "I'm not sure what they mean.")*

This one needs diagnosis before design. Five readings, ranked by how
well they fit the code:

**(a) The arithmetic is invisible — most likely.** On paper, dimensional
analysis ends with an explicit step: multiply all the numerators,
divide by all the denominators. Unitor skips it. `compute()` runs the
multiplication silently and the result card shows only the answer. A
student who asks "where is the calculation?" is asking a fair question:
the cards show the *unit* bookkeeping beautifully and the *numeric*
bookkeeping not at all. "Calculations on cards" reads naturally as
"the cards don't show me the calculation."

**(b) No running subtotals.** Students coming from spreadsheets may
expect each card to carry a partial product, with only the last one
being final.

**(c) They mean the backtick expression cards.** Possible, but backticks
are listed separately, which argues against it.

**(d) They tried to add and couldn't.** Every line is a multiplicative
factor; `+` is in the backlog, not the app. A student who wrote
`+ 10 mi / hr` got a parse error with no hint that addition isn't a
feature.

**(e) Where the number goes.** Uncertainty about whether a value belongs
on top or bottom of a card — which the ⇅ flip button already addresses,
possibly without students knowing it exists.

### Plan

**Step 1 — find out (first week of term, ~20 min).** Don't guess. Give
2–3 students a conversion task and watch without helping. The stall
point identifies the reading. Three specific probes:

- Ask them to say the final answer's *derivation* out loud. If they
  can't reconstruct where the number came from → (a).
- Hand them a two-card chain and ask what the first card "equals" on its
  own. If they expect a number → (b).
- Ask them to combine two speeds. If they reach for `+` → (d).

**Step 2 — ship the arithmetic trail regardless.** (a) and (b) are both
answered by one small, low-risk feature, and it's worth building even if
neither is what they meant, because it makes the numeric side as visible
as the unit side:

- Under (or inside) the result card, show the chain that produced the
  number: `5 × 1609 ÷ 60 ÷ 60 = 1.34`.
- Implementation: `compute()` already walks factors in order doing
  exactly this multiplication. Return the ordered `(value, side)` list
  alongside `value`; `render.ts` formats it. No change to the
  cancellation model, no change to persistence, fully covered by the
  harness. Roughly half a day.
- Optional follow-on if (b) is confirmed: a small muted running
  subtotal under each card. Cheap once the ordered list exists, but it
  adds visual noise — decide after observing.

**Step 3 — if (d) is confirmed**, the fix is a *better error*, not the
addition feature: a line starting with `+` or `-` should say
"Unitor chains multiply; addition isn't supported yet" rather than
"could not parse quantity." Card addition stays in the backlog.

---

## 2. Spaces between numbers and units

**What students are experiencing.** Whitespace is doing three unrelated
jobs at once, and only one of them is visible:

1. **Mandatory separator** between value and unit (`5 km`) — carries no
   meaning, but omitting it is an error.
2. **Semantic discriminator** around `/` — ` / ` makes a fraction card,
   `/` makes a compound unit. Invisible, load-bearing, and asymmetric
   spacing (`/60`, `/ 60`) fails with an error that never mentions
   spaces.
3. **Ignored** inside scientific notation — `3 * 10 ^ 8` is accepted by
   the current regex.

So a student learns "spaces matter," then "spaces don't matter," then
hits an error message that mentions neither.

### Plan

Adopt the lexical rule above. Whitespace becomes insignificant
everywhere.

**Parser changes (`src/parser.ts`):**

- Replace `QUANTITY_RE` with a small scanner: read a value prefix, skip
  optional whitespace, treat the remainder as the unit expression.
  Accept `.5` and `-` leading values while here.
- Change `splitOnLineLevelDivision`'s predicate from *"whitespace on
  both sides"* to *"the next non-space character starts a value"*
  (digit, `.`, or `(`). Keep the existing backtick-skipping so legacy
  input still works.
- Keep the scientific-notation `displayValue` detection, but move it
  from a parse rule to a **formatting** rule matched against the source
  text — it stops being special-cased in the grammar.

**Behaviour changes, all widenings:**

| Input | Today | After |
|---|---|---|
| `5km` | error | `5 km` |
| `60 mi / hr` | error | `60 mi/hr` (compound, one card) |
| `1 hr /60 min` | error | fraction card |
| `.2 m/s` | error | `0.2 m/s` (issue 6) |
| everything currently valid | — | **unchanged** |

The one judgement call: `60 mi / hr` renders as a single card rather
than a fraction, because the denominator has no value. A student who
wants the fraction bar writes `60 mi / 1 hr`, or clicks ⇅. The value is
correct either way — which is the point. **Spacing can no longer
produce a wrong answer, only a differently-shaped card.**

**Supporting work:**

- **A "Tidy" header button** that rewrites the source to canonical
  spacing (`5km` → `5 km`, `1 hr/60 min` → `1 hr / 60 min`). Students
  write sloppily, press Tidy, and see the canonical form — which teaches
  the syntax by example instead of by tutorial. Half a day, and it
  reuses the existing textarea-rewrite pipeline from ⇅.

**Risk to watch:** parentheses in unit expressions are in the backlog.
If they are ever added, `/(` becomes ambiguous between "denominator
starts with a parenthesised value" and "unit group." Decide now:
reserve `(` after `/` for the value reading, and require unit grouping
to use a different spelling if it ever ships.

---

## 3. Explicit "1"s

**What students are experiencing.** The `1` in `1609 meters / 1 mile` is
required by the grammar (a denominator must match the number-first
pattern) but means nothing. Meanwhile `km/hr` needs no `1` at all. The
student's complaint — it's inconsistent when a bare unit needs a `1` —
is exactly right.

### Plan

Allow a **quantity with no value**, defaulting to 1, anywhere a quantity
is expected.

- `1609 meters / 1 mile` and `1609 meters / mile` — wait: under the rule
  in §2, the second is read as a *compound unit*, because `/` followed
  by a letter is unit-level. Same number, one card instead of two. That
  is the correct outcome and the two rules compose without conflict.
- Where implicit 1 genuinely buys something: a line beginning `/ 5 km`
  (empty numerator) now parses as `1 / 5 km`; a bare unit line `mile`
  parses as a 1-mile card.
- `flipLine` keeps emitting the explicit `1 / …` form — generated text
  should stay unambiguous. The Tidy button is where normalisation lives.

**The teachable version:** *"The 1 is optional. Writing it draws the
fraction bar."*

**New risk this introduces.** A bare word now parses instead of erroring
— a student typing a note like `answer` gets a card with a unit called
"answer" rather than an error. Mitigate with a **lint layer, not a parse
error**: warn (muted, non-blocking) on a bare-unit card whose symbol is
neither a known unit nor present in the library — "is `answer` a unit?".
Keeps the permissive grammar while catching the typo case.

---

## 4. Backticks — the important one

**Why they exist.** To tell the parser "this token is arithmetic, not
units," because `*` and `^` appear in both. **Why they feel arbitrary:**
the parser already special-cases exactly one arithmetic form without
them — `3*10^8` — so students meet two identically-shaped inputs with
opposite rules. There is no way to infer the rule from examples; it has
to be taught, which is precisely the objection.

### Plan

Make backticks **optional**, using the same lexical rule as §2.

The value token is the leading run of non-whitespace starting with a
digit / `.` / `-` / `(`. If it isn't a plain number, hand it to
`evaluateExpression`, which already supports `* / + - ^`, parentheses,
`pi`, `π`, `e`. Scientific notation stops being a special case — it's
just an expression that happens to have a prettier display form.

Result: `4*pi*6.4^2 m^2` works bare, and still renders as `4·π·6.4²` on
the card. **The pretty-printing becomes discoverable by accident** —
today it's behind a syntax nobody guesses.

**Two ambiguities and their resolutions:**

1. **Spaces inside an expression.** `4 * pi * 6.4^2 m^2` can't work —
   the value ends at the first space. **Resolution: parentheses.** If
   the value starts with `(`, it runs to the matching `)`:
   `(4 * pi * 6.4^2) m^2`. Parentheses are the general escape hatch, and
   unlike backticks students already know them from math class.

2. **A `/` inside the value.** `1/2 m` is ambiguous: value `0.5` with
   unit `m`, or the fraction `1 / (2 m)` = `0.5 m⁻¹`. Different answers,
   so this one matters. **Resolution: a bare value may not contain `/`.**
   `1/2 m` and `1 / 2 m` both mean the fraction; `(1/2) m` means
   `0.5 m`. This keeps whitespace insignificant — the alternative
   (greedy value scanning) would smuggle the space rule back in through
   the side door.

   So a **bare** value may contain digits, `.`, `*`, `^`, and a leading
   `-`. Anything richer — spaces, `/`, a leading constant — goes in
   parentheses. Both common cases (`3*10^8`, `4*pi*6.4^2`) stay bare.

3. **Leading constants.** `pi m^2` reads `pi` as a unit, since units
   start with letters. Write `(pi) m^2`. Worth deciding *now*: the
   backlog's "named physical constants (c, g, h, k_B…)" feature will
   need an explicit marker anyway — otherwise `g` is both gravity and
   grams. Pick a sigil at that point rather than letting bare constant
   names become backticks-by-another-name.

**A forward-compatibility reservation.** Accepting `+` as a value sign
collides with the backlog's card-addition syntax (`+ 10 mi / hr`). Settle
it now: `+` is a value sign only **after a `/`** or inside parentheses;
a `+` at the **start of a line** stays reserved for card addition. Until
that feature exists, a line starting with `+` should produce the
"chains multiply; addition isn't supported yet" message from §1,
not a value.

**Backward compatibility.** Backticks keep working, as an alias for
parentheses. Shared URLs, the tutorial HTML files, and anything students
bookmarked last term all continue to parse. Deprecate in the docs; don't
remove from the parser.

---

## 6. `.2 m/s` should work as well as `0.2 m/s`

**Yes — this is fixed by the §4 change, at no extra cost.** It is the
same bug as the backticks, not a neighbour of it.

The evidence is that **`` `.2` m/s `` already works today.**
`expression.ts` accepts a leading decimal point; `parser.ts` doesn't;
and the only difference between the two inputs is which of the two
number grammars the value happens to be routed through. Once the value
slot goes through `evaluateExpression` (§4), `QUANTITY_RE`'s inferior
copy is deleted and these come along with it:

| Input | Today | After §4 |
|---|---|---|
| `.2 m/s` | error | `0.2 m/s` |
| `-.5 m` | error | `-0.5 m` |
| `.5e2 m` | error | `50 m` |
| `+5 m` | error (see reservation above) | reserved at line start |

**No extra work, but do add the harness cases** — the fix is incidental
to §4, which means it is exactly the kind of thing a later refactor
silently breaks. Pin `.2`, `-.5`, `.5e2` explicitly.

### Three number spellings this does *not* fix

Both grammars reject these today, and they are worth deciding about
separately because students will hit all three:

- **`2.`** (trailing decimal point). Neither grammar takes it. A one-
  character fix to `NUMBER_RE` (add a `\d+\.` branch). Harmless; do it.
- **`1,609 meters`** (comma thousands separator). **Do not accept this
  silently.** Much of the world writes `1,609` for one-and-a-bit, and a
  comma is a plausible future list separator. Handle it as a **lint with
  a one-click fix** — *"did you mean 1609?"* — which teaches the
  convention instead of quietly guessing at it. This is the one I'd
  expect to bite most often.
- **`−0.2`** (Unicode minus, U+2212). Invisible to the student and a
  guaranteed error. Covered by the normalisation pass below.

## 5. Learning mode — brief for a later version

*(Mark's item. Not to be built now.)*

**The problem with the current design.** Cancellation appears the
instant the source parses. The app therefore does the pedagogically
valuable part *for* the student: deciding what cancels with what. A
student can produce a correct chain by trial and error, watching for the
strikethroughs to light up, without ever forming the judgement the
exercise is meant to build. The visualisation is excellent as a
*checking* tool and possibly counterproductive as a *learning* one.

**The structural advantage.** `compute()` already holds the ground
truth — every cancellation is a `pairId` linking two specific unit
slots. Learning mode doesn't need new math. It needs to *withhold* the
answer and *validate* a claim against it. That's a render-layer change,
not a model change.

### Four mechanisms, in rough order of value

**A. Student marks the cancellations (click-to-pair).** Cards render
with live units, nothing struck through. The student clicks a unit on
one card and then its partner on another. A correct pair strikes through
in its colour. A wrong pair gives a specific diagnosis rather than a
buzz — "`s` and `s` are the same unit, but both are on top; they can't
cancel" is the sentence a student needs to hear. The result card stays
blank until the units are resolved.

This is the strongest option: it converts a display into a task, and it
produces genuinely diagnostic data for free (which pairs students get
wrong tells you what they misunderstand). Implementation is a
"claimed pairs" state in `render.ts`, slot-level click targets — the
renderer already emits one DOM piece per cancellation run — and a
validator comparing claims to `cancelledPairIds`.

**B. Reveal on demand.** A "Check my work" button that shows everything.
Trivial (one boolean through `RenderCallbacks`, which already carries
`sigFigs`). On its own, low value — students will press it immediately.
Right as a *fallback inside* A: offered after a couple of wrong attempts.

**C. Predict the result.** The result card becomes a blank the student
fills in — units, or number, or both — and then checks. Complements A:
A is about the units, C is about the arithmetic. Note the connection to
issue 1 above: if the arithmetic trail ships, C has something to reveal.

**D. Teacher sets the mode in the link.** State already lives entirely
in the URL, and `sigFigs` is already encoded there, so a `learn` flag
rides along for free. The teacher authors the problem and its mode in
one shareable link — which fits the existing classroom workflow exactly,
with no new distribution mechanism. A student can edit the URL to
escape; that's acceptable for practice work.

### Open questions to settle before building

- **Is the student's attempt persisted?** If claimed pairs go in the
  URL, a student can share their attempt back — which makes this a
  homework submission mechanism almost for free. Tempting, and it
  changes the encoding format, so decide early.
- **Partial cancellation.** `m²` where only one slot cancels needs
  slot-level hit targets, not term-level. The renderer already splits
  these into pieces, but the click affordance has to be small and
  precise — check it on a Chromebook trackpad.
- **What does the result card show while units are unresolved?** Hidden,
  greyed, or number-only-without-units. Each teaches something
  different.
- **Does ⇅ stay enabled?** Probably yes — flipping a card *is* part of
  the reasoning, not a shortcut around it.
- **Does the library palette stay open?** A learning-mode link might
  hide it so students derive conversion factors rather than pulling them
  off a shelf. Probably a separate flag.
- **Feedback without scoring.** Resist attempt counters and scores; this
  should read as formative. The diagnostic value is in *which* wrong
  pairs get clicked, and that's for the teacher, not the student.

**Effort:** A + D, roughly 2–4 days. Not for this term.

---

## Cross-cutting work

### Error messages — do this first

Every complaint above surfaces to a student as a bad error message.
Today `1 hr /60 min` yields:

```
could not parse quantity: "1 hr /60 min"
```

— which names no cause and suggests no fix. Add `column` and
`suggestion` fields to `ParseError`, and render the suggestion as a
clickable fix that rewrites the line (same pipeline as ⇅ and ⧉).
Target messages:

- `expected a unit after "/" — units start with a letter (m, kg, s)`
- `Unitor chains multiply; addition isn't supported yet`
- `is "answer" a unit?` (soft warning, §3)

This is independent of the grammar change and worth shipping on its own
merits. Under the widened grammar most of these errors stop firing —
but the ones that remain will be the genuinely confusing cases, so the
messages matter more, not less.

### A paste-normalisation pass

Issue 6 surfaced a whole class of failure worth handling together:
characters that look right on screen and are not the ASCII the parser
expects. Students paste from Google Docs, textbook PDFs, and Chrome's
search results all term. Verified to fail today: `−0.2` (U+2212 minus),
`2·5`, `½`, non-ASCII digits. `×` is already in the backlog for the same
reason.

Normalise the source *before* parsing — U+2212 → `-`, `×`/`·` → `*`,
non-breaking space → space, Unicode superscripts (`²`) → `^2`, curly
quotes → straight. Roughly 15 lines, pure, harness-testable, and it
fixes a category of bug that is otherwise impossible for a student to
diagnose, because the failing character is invisible. Pair it with the
Tidy button (§2) so the normalised form is written back to the
textarea and the student can see what changed.

Leave `½` and non-ASCII digits as errors — but give them a real message
rather than "could not parse quantity."

### A corpus regression fixture — do this before touching the parser

The single most important safety step, and it's cheap. Collect every
example that exists today — `README.md`, `CONTEXT.md`,
`tutorials/*.html`, `card-editing-proposal.docx`, and any URLs shared
with students last term — into a fixture of (source, expected parse)
pairs. Assert the new parser reproduces all of them unchanged. The claim
"this change is a pure widening" is only trustworthy if it's tested.

### Docs and tutorials

`tutorials/starter_tutorial.html`, `starter_work.html`, and the two
templates all teach the old syntax. They stay *valid*, but they should
be rewritten around the one-sentence rule. Add a small **Syntax help
popover** in the header — the mobile-menu dropdown pattern in
`index.html` is the thing to copy. The one-sentence rule plus a
six-row example table is the whole of it.

---

## Suggested sequence

1. Corpus regression fixture *(half a day — gate on this)*
2. Error messages with suggestions *(1 day, independent)*
3. Paste normalisation *(half a day, independent — ships value on its own)*
4. **The unified grammar change — issues 2, 3, 4, and 6 as one edit**
   *(2–3 days including harness)*
5. Tidy button + syntax help popover *(1 day)*
6. Docs, README, tutorial rewrites *(1 day)*
7. Issue 1: observe students, then ship the arithmetic trail
   *(half a day of building, after observation)*
8. Learning mode — later version, per the brief above

Items 1–6 are the pre-term work, a little over a week. Item 7 wants real
students in front of it first, so it lands in week two.

---

*Plan written 2026-09-20; issue 6 added the same day. Parser behaviour in
the tables above was*
*verified by running the working tree at that date, not inferred.*
