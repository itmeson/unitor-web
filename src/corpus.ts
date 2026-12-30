/**
 * Corpus regression fixture.
 *
 * Every Unitor source example that appears in the repo's documentation
 * and tutorials, plus the cases the planned syntax revision is meant to
 * change and the ones it must *not* start accepting. Each entry is
 * parsed and computed, reduced to a deterministic line-by-line
 * description, and compared against a committed snapshot
 * (`corpus-snapshot.ts`).
 *
 * The point is to make the claim in STUDENT-FEEDBACK-PLAN.md — "no
 * currently-valid input changes meaning" — testable rather than
 * asserted. Before the grammar change, this file pins today's
 * behaviour. After it, the snapshot diff is the proof: entries tagged
 * `expectedToChange` should move, and nothing else should.
 *
 * Workflow when the parser changes:
 *   1. `npm test` — failures list exactly which entries moved.
 *   2. Read them. A moved entry with no `expectedToChange` tag is a
 *      regression, not a snapshot that needs updating.
 *   3. `npm run test:update-corpus` — rewrites the snapshot so the
 *      semantic change shows up as a reviewable git diff.
 *
 * The description deliberately includes cancellation pair IDs. Residual
 * units alone would miss a change in *which* unit cancels against
 * which — and that pairing is what the colours on the cards show, so
 * it is the app's most important invariant, not an implementation
 * detail.
 */

import { parseDocument, UnitTerm } from './parser';
import { compute, AnnotatedQuantity, AnnotatedUnitTerm } from './compute';

export interface CorpusEntry {
	/**
	 * Stable key into the snapshot. Never renumber or reuse an id — a
	 * changed id reads as "one entry deleted, one added" in the diff,
	 * which hides whether behaviour moved.
	 */
	id: string;
	/** Where this example came from, so a failure says what to go update. */
	from: string;
	source: string;
	/**
	 * Set when the planned syntax revision is expected to change this
	 * entry's result. Purely documentation — the snapshot still pins
	 * current behaviour either way — but it lets the harness tell
	 * "this was supposed to move" apart from "this is a regression".
	 */
	expectedToChange?: string;
}

// ---------------------------------------------------------------
// Description: parse + compute reduced to comparable text.
// ---------------------------------------------------------------

/** Deterministic number rendering, including the -0 and non-finite cases. */
function num(v: number): string {
	if (Number.isNaN(v)) return 'NaN';
	if (!Number.isFinite(v)) return v > 0 ? 'Infinity' : '-Infinity';
	if (Object.is(v, -0)) return '-0';
	return String(v);
}

function plainUnits(terms: UnitTerm[]): string {
	if (terms.length === 0) return '(dimensionless)';
	return terms
		.map((t) => (t.exponent === 1 ? t.symbol : `${t.symbol}^${t.exponent}`))
		.join('*');
}

/**
 * Units with cancellation annotation: `mile~0` means one slot cancelled
 * as pair 0, `m^2~0,1` means both slots cancelled, as pairs 0 and 1.
 */
function annotatedUnits(terms: AnnotatedUnitTerm[]): string {
	if (terms.length === 0) return '(dimensionless)';
	return terms
		.map((t) => {
			const base = t.exponent === 1 ? t.symbol : `${t.symbol}^${t.exponent}`;
			if (t.cancelledSlots === 0) return base;
			return `${base}~${t.cancelledPairIds.join(',')}`;
		})
		.join('*');
}

function quantity(q: AnnotatedQuantity): string {
	const display = q.displayValue !== undefined ? ` {${q.displayValue}}` : '';
	return `${num(q.value)}${display} ${annotatedUnits(q.units)}`;
}

/**
 * Reduce a whole document to a stable list of lines. Uses
 * `parseDocument` rather than `parseBlock` so block splitting, absolute
 * source-line indices, and per-block results are all covered.
 */
export function describeDocument(source: string): string[] {
	const out: string[] = [];
	const blocks = parseDocument(source);
	if (blocks.length === 0) {
		out.push('(no blocks)');
		return out;
	}
	blocks.forEach((block, i) => {
		const row = block.rowLabel !== undefined ? ` ##${block.rowLabel}` : '';
		out.push(`block ${i} @line ${block.startLine}${row}`);
		const result = compute(block.factors);
		for (const f of result.annotated) {
			const label = f.label !== undefined ? ` #${f.label}` : '';
			const den = f.denominator !== undefined ? ` / ${quantity(f.denominator)}` : '';
			out.push(`  L${f.sourceLine}${label}: ${quantity(f.numerator)}${den}`);
		}
		for (const e of block.errors) {
			// The stable `code`, not the prose `message`. Message wording is
			// expected to keep improving, and if every reword moved 50
			// entries the diffs would get rubber-stamped and the fixture
			// would stop meaning anything. Prose is pinned instead by the
			// explicit diagnostic tests in harness.ts, where the expected
			// text is written out and reviewed on purpose.
			out.push(`  error L${e.line}: [${e.code}]${e.suggestion !== undefined ? ' +fix' : ''}`);
		}
		if (block.resultLabel !== undefined) {
			out.push(`  resultLabel: ${block.resultLabel}`);
		}
		out.push(`  = ${num(result.value)} ${plainUnits(result.residualUnits)}`);
	});
	return out;
}

// ---------------------------------------------------------------
// Group A — documented examples. These must never change meaning.
// ---------------------------------------------------------------

const DOCUMENTED: CorpusEntry[] = [
	{
		id: 'readme-speed-block',
		from: 'README.md, tutorials/starter_tutorial.html, tutorials/template-tutorial.html',
		source: [
			'#speed in miles per hour',
			'30 mile/hr',
			'1609 meters / 1 mile',
			'1 hr / 60 min',
			'1 min / 60 sec',
			'#speed in meters per sec',
		].join('\n'),
	},
	{ id: 'context-basic-km', from: 'CONTEXT.md', source: '5 km' },
	{ id: 'context-accel', from: 'CONTEXT.md, README.md', source: '9.8 m/s^2' },
	{ id: 'context-sci-notation', from: 'CONTEXT.md, README.md', source: '3*10^8 m/s' },
	{ id: 'context-compound-units', from: 'CONTEXT.md, README.md', source: '0.5 kg*m^2/s^2' },
	{ id: 'context-fraction-km-mi', from: 'CONTEXT.md, README.md', source: '1.609 km / 1 mi' },
	{ id: 'context-fraction-joule', from: 'CONTEXT.md', source: '1 J / 1 kg*m^2*s^-2' },
	{ id: 'context-fraction-hr-s', from: 'CONTEXT.md', source: '1 hr / 3600 s' },
	{ id: 'context-bare-one-numerator', from: 'CONTEXT.md, README.md', source: '1 / 5 km' },
	{ id: 'context-expr-sphere', from: 'CONTEXT.md, README.md', source: '`4*pi*6.4^2` m^2' },
	{ id: 'context-expr-c-squared', from: 'CONTEXT.md', source: '`(3*10^8)^2` m^2/s^2' },
	{
		id: 'context-labelled-card',
		from: 'CONTEXT.md',
		source: ['# surface area of Earth', '`4*pi*6.4^2` m^2'].join('\n'),
	},
	{
		id: 'context-result-label',
		from: 'CONTEXT.md',
		source: ['5 km', '1 hr / 3600 s', '# speed in km/s'].join('\n'),
	},
	{ id: 'tutorial-inch-foot', from: 'tutorials/starter_work.html', source: '12 inch / 1 foot' },
	{ id: 'tutorial-miles-hour', from: 'tutorials/starter_work.html', source: '21 miles/hour' },
	{ id: 'tutorial-meter-sec', from: 'tutorials/starter_work.html', source: '9.39 meter/sec' },
	{ id: 'tutorial-m-per-s', from: 'tutorials/starter_work.html', source: '6 m/s' },
	{ id: 'tutorial-seconds', from: 'tutorials/starter_work.html', source: '30 s' },
	{
		id: 'tutorial-meters-sec',
		from: 'tutorials/template-workbench.html',
		source: '13.4 meters/sec',
	},
	{
		id: 'todo-negative-exponent-serialization',
		from: 'TODO.md (result-card round-trip form)',
		source: '60 s^-1',
	},
];

// ---------------------------------------------------------------
// Group B — document structure: block splitting, labels, cancellation,
// error recovery. Also must not change.
// ---------------------------------------------------------------

const STRUCTURE: CorpusEntry[] = [
	{
		id: 'doc-split-on-dashes',
		from: 'structural',
		source: ['5 km', '1 hr / 3600 s', '---', '30 mile/hr', '1609 meters / 1 mile'].join('\n'),
	},
	{
		id: 'doc-split-on-blank-lines',
		from: 'structural',
		source: ['5 km', '1 hr / 3600 s', '', '', '30 mile/hr', '1609 meters / 1 mile'].join('\n'),
	},
	{
		id: 'doc-single-blank-line-keeps-one-block',
		from: 'structural',
		source: ['5 km', '', '1 hr / 3600 s'].join('\n'),
	},
	{
		id: 'doc-partial-cancellation',
		from: 'structural (m^2 over m — only one slot cancels)',
		source: ['5 m^2', '1 / 2 m'].join('\n'),
	},
	{
		id: 'doc-repeated-symbol-cancellation',
		from: 'structural (multiple pair ids for one symbol)',
		source: ['5 m', '1 / 2 m', '3 m', '1 / 4 m'].join('\n'),
	},
	{
		id: 'doc-error-recovery',
		from: 'structural (one bad line must not break the block)',
		source: ['5 km', 'not a factor', '1 hr / 3600 s'].join('\n'),
	},
	{
		id: 'doc-label-cleared-by-blank-line',
		from: 'structural (pendingLabel must not leak across a blank line)',
		source: ['# stray label', '', '5 km'].join('\n'),
	},
	{ id: 'doc-empty', from: 'structural', source: '' },
	{ id: 'doc-only-a-label', from: 'structural', source: '# just a label' },
	{
		id: 'doc-row-label',
		from: 'structural (row labels, Dec 2026)',
		source: ['## Trip', '# speed', '30 mile/hr', '# answer', '---', '', '##Second', '5 km'].join('\n'),
	},
	{ id: 'doc-row-label-without-cards', from: 'structural', source: '## Trip\n---\n5 km' },
	{
		id: 'doc-double-hash-below-first-line',
		from: 'structural (only a first line can label the row)',
		source: ['5 km', '## not a row label', '1 hr / 60 min'].join('\n'),
	},
];

// ---------------------------------------------------------------
// Group C — cases the syntax revision is meant to change. All are
// errors today. The snapshot pins the error; after the grammar lands
// these should be the *only* entries whose description moves.
// ---------------------------------------------------------------

const INTENDED_CHANGES: CorpusEntry[] = [
	{
		id: 'change-no-space-before-unit',
		from: 'plan §2',
		source: '5km',
		expectedToChange: 'should parse as 5 km once whitespace is insignificant',
	},
	{
		id: 'change-implicit-one-denominator',
		from: 'plan §2/§3 (student wrote the natural thing)',
		source: '60 mi / hr',
		expectedToChange: 'should parse as the compound unit 60 mi/hr',
	},
	{
		id: 'change-space-left-of-slash-only',
		from: 'plan §2',
		source: '1 hr /60 min',
		expectedToChange: 'should parse as the fraction 1 hr / 60 min',
	},
	{
		id: 'change-space-right-of-slash-only',
		from: 'plan §2',
		source: '1 hr/ 60 min',
		expectedToChange: 'should parse as the fraction 1 hr / 60 min',
	},
	{
		id: 'change-leading-decimal-point',
		from: 'plan §6 (student report)',
		source: '.2 m/s',
		expectedToChange: 'should parse as 0.2 m/s, matching `.2` m/s which already works',
	},
	{
		id: 'change-leading-decimal-negative',
		from: 'plan §6',
		source: '-.5 m',
		expectedToChange: 'should parse as -0.5 m',
	},
	{
		id: 'change-leading-decimal-exponent',
		from: 'plan §6',
		source: '.5e2 m',
		expectedToChange: 'should parse as 50 m',
	},
	{
		id: 'change-bare-expression',
		from: 'plan §4',
		source: '4*pi*6.4^2 m^2',
		expectedToChange: 'should parse without backticks, same as `4*pi*6.4^2` m^2',
	},
	{
		id: 'change-parenthesised-expression',
		from: 'plan §4 (parens as the escape hatch backticks used to be)',
		source: '(4/3)*pi*6.4^3 m^3',
		expectedToChange: 'should parse as a volume expression card',
	},
	{
		id: 'change-value-level-division',
		from: 'plan §4 (the ambiguity that forces the paren rule)',
		source: '1/2 m',
		expectedToChange: 'should parse as the fraction 1 / (2 m); (1/2) m is the 0.5 m reading',
	},
	{
		id: 'change-empty-numerator',
		from: 'plan §3',
		source: '/ 5 km',
		expectedToChange: 'implicit 1 numerator — should parse as 1 / 5 km',
	},
	{
		// Decided against during step 4: letting any bare word parse as
		// "1 <word>" would turn a stray note ("answer", "speed") into a
		// silent 1-of-that-unit card. The students' actual complaint was
		// the "1" in "1609 meters / 1 mile", which the slash rule removes
		// on its own. Stays an error, with "1 mile" one click away.
		id: 'change-bare-unit-card',
		from: 'plan §3 — deliberately NOT changed; see comment',
		source: 'mile',
	},
	{
		id: 'change-unicode-minus',
		from: 'plan §6 / normalisation pass (pasted from Docs or a PDF)',
		source: '−0.2 m/s',
		expectedToChange: 'U+2212 should normalise to ASCII minus and parse as -0.2 m/s',
	},
	{
		id: 'change-trailing-decimal-point',
		from: 'plan §6',
		source: '2. m',
		expectedToChange: 'one-character NUMBER_RE fix; should parse as 2 m',
	},
	{
		id: 'change-comma-thousands-separator',
		from: 'plan §6',
		source: '1,609 meters',
		expectedToChange:
			'stays an error by design, but should gain a "did you mean 1609?" lint message',
	},
	{
		id: 'change-leading-plus-reserved',
		from: 'plan §4 reservation / §1 reading (d)',
		source: '+ 10 mi / hr',
		expectedToChange:
			'stays an error — reserved for card addition — but should say so instead of "could not parse quantity"',
	},
];

// ---------------------------------------------------------------
// Group D — guards. A widening this broad can overshoot; these pin the
// boundary. They are errors today and should still be errors after.
// ---------------------------------------------------------------

const GUARDS: CorpusEntry[] = [
	// Boundaries the grammar change created. A widening this broad can
	// overshoot silently, and each of these would be a *wrong answer*
	// rather than an error if it did.
	{
		// Would otherwise multiply by a negative and silently produce
		// -600 mi^2/hr^2 for a student who meant subtraction.
		id: 'guard-leading-minus-reserved',
		from: 'guard — card arithmetic is reserved syntax',
		source: '60 mi/hr\n- 10 mi/hr',
	},
	{
		// "-5 m" with no space is a legitimate negative quantity and must
		// keep working; only "- " at line start is reserved.
		id: 'guard-negative-value-still-parses',
		from: 'guard — the other side of the rule above',
		source: '-5 m',
	},
	{
		// No operator joining them: must not silently become unit "kgm".
		id: 'guard-space-inside-unit',
		from: 'guard — whitespace is insignificant around operators, not inside terms',
		source: '5 kg m',
	},
	{
		// A leading letter is a unit, so this cannot silently become pi.
		id: 'guard-leading-constant',
		from: 'guard — values start with a digit, unit names start with a letter',
		source: 'pi m^2',
	},
	{ id: 'guard-vulgar-fraction', from: 'guard', source: '½ m' },
	{ id: 'guard-middle-dot-multiplier', from: 'guard', source: '2·5 m' },
	{ id: 'guard-non-ascii-digits', from: 'guard', source: '١٢ m' },
	{ id: 'guard-two-line-level-divisions', from: 'guard', source: '5 m / 2 s / 3 kg' },
	{ id: 'guard-unclosed-backtick', from: 'guard', source: '`4*pi m^2' },
	{ id: 'guard-prose-line', from: 'guard', source: 'hello world' },
	{ id: 'guard-unit-only-garbage', from: 'guard', source: '5 **' },
	{ id: 'guard-empty-unit-exponent', from: 'guard', source: '5 m^' },
];

/**
 * Grouped so the harness can report failures by category — a moved
 * entry in DOCUMENTED means something very different from a moved
 * entry in INTENDED_CHANGES.
 */
export const CORPUS_GROUPS: { label: string; entries: CorpusEntry[] }[] = [
	{ label: 'documented examples', entries: DOCUMENTED },
	{ label: 'document structure', entries: STRUCTURE },
	{ label: 'intended changes', entries: INTENDED_CHANGES },
	{ label: 'guards', entries: GUARDS },
];

export const CORPUS: CorpusEntry[] = CORPUS_GROUPS.flatMap((g) => g.entries);
