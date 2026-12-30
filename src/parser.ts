import { superscript, prettyPrintExpression } from './format';
import { evaluateExpression } from './expression';
import { Diagnostic, ParserOracle, diagnoseLine } from './diagnostics';

export interface UnitTerm {
	symbol: string;
	/** Signed integer exponent. `m` → 1, `s^2` → 2, `s^-2` → -2. */
	exponent: number;
}

export interface Quantity {
	value: number;
	/**
	 * Unit expression as a list of (symbol, exponent) terms. Terms with
	 * repeated symbols are combined during parsing; zero-exponent terms
	 * are dropped. A dimensionless quantity has `units: []`.
	 */
	units: UnitTerm[];
	/**
	 * Optional pretty form of the value, preserved from source. Set when
	 * the user wrote the number as `<mantissa>*10^<exponent>` so the
	 * renderer can show it as `mantissa × 10ⁿ` instead of a plain float.
	 */
	displayValue?: string;
}

export interface Factor {
	numerator: Quantity;
	denominator?: Quantity;
	raw: string;
	/** 0-based line index within the block source. */
	sourceLine: number;
	/** Optional label from a preceding `# label` line. */
	label?: string;
}

/**
 * A parse failure, located in the document and — where the cause could
 * be guessed — carrying a corrected line the UI can apply in one click.
 * Extends `Diagnostic` (see `diagnostics.ts`) with its position.
 */
export interface ParseError extends Diagnostic {
	/** 1-based line number within the full document. */
	line: number;
	raw: string;
}

export interface ParseResult {
	factors: Factor[];
	errors: ParseError[];
	/** Label from a trailing `# label` line (no factor after it). */
	resultLabel?: string;
	/** Label for the whole row, from a `## label` on its first line. */
	rowLabel?: string;
	/** 0-based line of that `##`, even if there is no text after it. */
	rowLabelLine?: number;
}

// A single unit term: `symbol` or `symbol^integer` (integer may be signed).
const UNIT_TERM_RE = /^([A-Za-z][A-Za-z_-]*)(?:\^(-?\d+))?$/;

function parseUnitTerm(text: string): UnitTerm | null {
	const m = text.match(UNIT_TERM_RE);
	if (!m || !m[1]) return null;
	const exponent = m[2] !== undefined ? Number(m[2]) : 1;
	if (!Number.isFinite(exponent) || !Number.isInteger(exponent)) return null;
	return { symbol: m[1], exponent };
}

/**
 * Parse a unit expression like `kg*m/s^2` or `m^2`. Operators `*` and
 * `/` are evaluated strictly left-to-right: each operator applies to
 * the single term that follows it. Repeated symbols are combined by
 * summing exponents; zero-net terms are dropped.
 *
 * Returns `null` on a malformed expression. An empty string is a valid
 * dimensionless expression and returns `[]`.
 */
export function parseUnitExpression(text: string): UnitTerm[] | null {
	if (!text) return [];

	// Split while capturing operators so we can tell `*` and `/` apart.
	// "kg*m/s^2" -> ["kg", "*", "m", "/", "s^2"]
	const parts = text.split(/([*/])/);
	if (parts.length === 0 || parts.length % 2 === 0) return null;

	const collected: UnitTerm[] = [];
	let sign = 1;
	for (let i = 0; i < parts.length; i++) {
		if (i % 2 === 1) {
			// Operator position.
			const op = parts[i];
			if (op === '*') sign = 1;
			else if (op === '/') sign = -1;
			else return null;
			continue;
		}
		const termText = (parts[i] ?? '').trim();
		if (!termText) return null;
		// Whitespace around the operators is insignificant ("mi / hr"),
		// but whitespace *inside* a term is not: "kg m" has no operator
		// joining it and must stay an error rather than silently
		// becoming a unit called "kgm".
		if (/\s/.test(termText)) return null;
		const term = parseUnitTerm(termText);
		if (!term) return null;
		collected.push({ symbol: term.symbol, exponent: term.exponent * sign });
	}

	// Combine repeated symbols; preserve first-seen order.
	const order: string[] = [];
	const map = new Map<string, number>();
	for (const t of collected) {
		if (!map.has(t.symbol)) order.push(t.symbol);
		map.set(t.symbol, (map.get(t.symbol) ?? 0) + t.exponent);
	}
	const out: UnitTerm[] = [];
	for (const sym of order) {
		const exp = map.get(sym) ?? 0;
		if (exp !== 0) out.push({ symbol: sym, exponent: exp });
	}
	return out;
}

/**
 * Does this text begin a value (as opposed to a unit)?
 *
 * The single fact the whole grammar rests on: a value starts with a
 * digit, a decimal point, a sign, or an opening parenthesis; a unit
 * starts with a letter. Nothing else has to be disambiguated by
 * whitespace.
 */
function startsValue(text: string): boolean {
	const t = text.trimStart();
	const ch = t[0];
	if (ch === undefined) return false;
	return /[0-9.\-+(]/.test(ch) || ch === '`';
}

/** Scientific notation written the long way, preserved for display. */
const SCI_NOTATION_RE = /^(-?\d+(?:\.\d+)?)\s*\*\s*10\s*\^\s*(-?\d+)$/;

/** A number needing no pretty-printing. */
const PLAIN_NUMBER_RE = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;

/**
 * Work out how a quantity's text divides into a value and a unit.
 *
 * Rather than matching one fixed number shape, this takes the longest
 * prefix that evaluates as arithmetic *and* leaves a valid unit
 * expression behind. That one rule subsumes every case the old
 * `QUANTITY_RE` handled specially, and several it rejected:
 *
 *   5 km          -> 5          | km
 *   5km           -> 5          | km      (no space needed)
 *   .2 m/s        -> 0.2        | m/s     (leading decimal point)
 *   3*10^8 m/s    -> 300000000  | m/s     (was a special case)
 *   4*pi*6.4^2 m^2-> 514.7...   | m^2     (needed backticks before)
 *   (4/3)*pi r^3  -> 4.18...    | r^3
 *
 * Longest-first matters: for `1e5 m` the value is `1e5`, not `1`.
 *
 * A unit can only ever be swallowed into the value when it collides
 * with one of the evaluator's three constants (`pi`, `π`, `e`) *and*
 * sits where an operand is expected — `5*e` is arithmetic, `5 e` is
 * five of a unit called "e". That is the entire ambiguity surface.
 */
function splitValueAndUnit(text: string): { value: number; raw: string; unitText: string } | null {
	for (let end = text.length; end > 0; end--) {
		const candidate = text.slice(0, end);
		// Cheap rejects before the evaluator: a prefix ending mid-number
		// or mid-operator can't be a complete value.
		const last = candidate[end - 1];
		if (last !== undefined && /[*^+\-/(]/.test(last)) continue;
		const value = evaluateExpression(candidate);
		if (value === null) continue;
		const unitText = text.slice(end).trim();
		const units = parseUnitExpression(unitText);
		if (units === null) continue;
		return { value, raw: candidate.trim(), unitText };
	}
	return null;
}

function parseQuantity(text: string): Quantity | null {
	const trimmed = text.trim();
	if (!trimmed) return null;

	// Backtick-delimited expression form: `<expr>`[ <unit>]. Kept as an
	// alias for plain parentheses so every URL and tutorial written
	// before the grammar change still parses. Deprecated, not removed.
	if (trimmed.startsWith('`')) {
		const closeIdx = trimmed.indexOf('`', 1);
		if (closeIdx === -1) return null;
		const exprText = trimmed.slice(1, closeIdx);
		const value = evaluateExpression(exprText);
		if (value === null) return null;
		const rest = trimmed.slice(closeIdx + 1).trim();
		const units = parseUnitExpression(rest);
		if (units === null) return null;
		return { value, units, displayValue: prettyPrintExpression(exprText) };
	}

	// A unit with no value is not a quantity. Allowing it would mean any
	// stray word ("answer", "speed") silently became a 1-of-that-unit
	// card instead of an error; the diagnostic layer offers "1 mile" as
	// a one-click fix instead.
	if (!startsValue(trimmed)) return null;

	const split = splitValueAndUnit(trimmed);
	if (split === null) return null;
	const units = parseUnitExpression(split.unitText);
	if (units === null) return null;

	return {
		value: split.value,
		units,
		displayValue: displayFor(split.raw),
	};
}

/**
 * How the value should read on the card. Plain numbers show as
 * themselves; `3*10^8` keeps its familiar `3 × 10⁸` form; anything else
 * is pretty-printed as the formula the student typed (`4·π·6.4²`) —
 * which used to require backticks to reach.
 */
function displayFor(rawValue: string): string | undefined {
	const sci = rawValue.match(SCI_NOTATION_RE);
	if (sci) return `${sci[1]} × 10${superscript(Number(sci[2]))}`;
	if (PLAIN_NUMBER_RE.test(rawValue)) return undefined;
	return prettyPrintExpression(rawValue);
}

/**
 * Split a line on its line-level division operator (whitespace-slash-
 * whitespace), ignoring any slashes that appear inside backtick-
 * delimited expression quotes. Returns the trimmed parts.
 */
function splitOnLineLevelDivision(line: string): string[] {
	const parts: string[] = [];
	let start = 0;
	let inBacktick = false;
	let depth = 0;
	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (ch === '`') {
			inBacktick = !inBacktick;
			continue;
		}
		if (inBacktick) continue;
		if (ch === '(') {
			depth++;
			continue;
		}
		if (ch === ')') {
			depth = Math.max(0, depth - 1);
			continue;
		}
		if (ch !== '/' || depth > 0) continue;
		// The rule: a "/" begins a denominator exactly when a *value*
		// follows it, because only a quantity can go there. A letter
		// after it means a unit, so the "/" belongs to a compound unit
		// expression instead. Whitespace plays no part — which is the
		// whole point of the change (STUDENT-FEEDBACK-PLAN.md §2).
		if (startsValue(line.slice(i + 1))) {
			parts.push(line.slice(start, i).trim());
			start = i + 1;
		}
	}
	parts.push(line.slice(start).trim());
	return parts;
}

/**
 * Parse one line into a factor, or explain why it isn't one.
 *
 * Returns a `Diagnostic` rather than a bare message string so callers
 * can offer the suggested fix. Use `isFactor` to discriminate.
 */
/** The dimensionless 1 an omitted numerator stands for. */
function implicitOne(): Quantity {
	return { value: 1, units: [] };
}

function tryParseFactor(line: string, sourceLine: number): Factor | null {
	const trimmed = line.trim();
	if (!trimmed) return null;

	// A leading "+", or "-" followed by a space, is reserved for a future
	// card-arithmetic syntax and must not be read as a value's sign.
	//
	// This is the one place a space still carries meaning, and it earns
	// the exception: without it a student writing
	//     60 mi/hr
	//     - 10 mi/hr
	// meaning subtraction would silently get 60 × -10 = -600 mi^2/hr^2
	// rather than an error saying addition isn't supported. A silent
	// wrong answer is the worst outcome for a teaching tool. "-5 m" with
	// no space is still an ordinary negative quantity.
	if (trimmed.startsWith('+') || /^-\s/.test(trimmed)) return null;

	// Line-level division requires whitespace on both sides of the `/`.
	// This distinguishes it from unit-level division like `m/s^2`, and
	// we skip any `/` inside backtick-delimited expressions.
	const parts = splitOnLineLevelDivision(trimmed);
	if (parts.length === 1) {
		const q = parseQuantity(parts[0] ?? '');
		if (q) return { numerator: q, raw: line, sourceLine };
	} else if (parts.length === 2) {
		// An omitted numerator means 1: "/ 5 km" is "1 / 5 km". The
		// denominator always starts with a value by construction — the
		// splitter only treats "/" as line-level when one follows — so
		// there is no matching case on that side.
		const numText = parts[0] ?? '';
		const num = numText === '' ? implicitOne() : parseQuantity(numText);
		const den = parseQuantity(parts[1] ?? '');
		if (num && den) return { numerator: num, denominator: den, raw: line, sourceLine };
	}
	return null;
}

/**
 * What the diagnostic layer is allowed to know about the parser.
 *
 * `canParse` routes through `tryParseFactor`, which never calls the
 * diagnostics — so using it to validate a suggested fix cannot recurse.
 */
const ORACLE: ParserOracle = {
	canParse: (candidate) => tryParseFactor(candidate, 0) !== null,
	split: (candidate) => splitOnLineLevelDivision(candidate.trim()),
};

export function parseLine(line: string, sourceLine: number): Factor | Diagnostic {
	const parsed = tryParseFactor(line, sourceLine);
	if (parsed) return parsed;
	// Anything that didn't parse goes to the diagnostic layer, which
	// gets the same `parts` the parser used so the two can't disagree
	// about where the line-level division was.
	return diagnoseLine(line, splitOnLineLevelDivision(line.trim()), ORACLE);
}

/**
 * Rewrite a line into canonical spacing, leaving its meaning alone.
 *
 * Deliberately textual. The obvious implementation — parse the line and
 * serialize the result — would silently turn `3*10^8 m/s` into
 * `300000000 m/s` and `4*pi*6.4^2 m^2` into a bare number, destroying
 * the very notation the student is learning to write. So this keeps the
 * value token exactly as typed and only adjusts the whitespace around
 * it.
 *
 * Canonical form:
 *   - one space between a value and its unit
 *   - no spaces inside a unit expression (`kg*m/s^2`)
 *   - spaces around a line-level `/` (`1 hr / 60 min`)
 *   - an omitted numerator written out as `1`
 *
 * A line that doesn't parse is returned untouched: tidying broken input
 * would move the error around while the student is still reading it.
 * Comment lines, separators and blank lines are likewise left alone.
 */
export function tidyLine(line: string): string {
	const trimmed = line.trim();
	if (!trimmed) return line;
	if (trimmed.startsWith('#') || /^-{3,}$/.test(trimmed)) return line;
	if (tryParseFactor(line, 0) === null) return line;

	const parts = splitOnLineLevelDivision(trimmed);
	const tidied: string[] = [];
	for (let i = 0; i < parts.length; i++) {
		const part = (parts[i] ?? '').trim();
		if (part === '') {
			// The implicit numerator, written out. Making it explicit is
			// the one place tidying adds something rather than removing it.
			tidied.push('1');
			continue;
		}
		tidied.push(tidyQuantity(part));
	}
	return tidied.join(' / ');
}

/** Canonical spacing for one side of a line-level division. */
function tidyQuantity(text: string): string {
	// Backtick expressions keep whatever the student wrote inside them;
	// the syntax is deprecated but rewriting it is not tidying's job.
	if (text.startsWith('`')) {
		const close = text.indexOf('`', 1);
		if (close === -1) return text;
		const unit = text.slice(close + 1).trim();
		const head = text.slice(0, close + 1);
		return unit ? `${head} ${tidyUnits(unit)}` : head;
	}
	const split = splitValueAndUnit(text);
	if (split === null) return text;
	const value = tidyValue(split.raw);
	return split.unitText ? `${value} ${tidyUnits(split.unitText)}` : value;
}

/** Strip whitespace around arithmetic operators in a value. */
function tidyValue(raw: string): string {
	return raw.replace(/\s*([*/^])\s*/g, '$1').trim();
}

/** Strip whitespace around `*` and `/` in a unit expression. */
function tidyUnits(units: string): string {
	return units.replace(/\s*([*/])\s*/g, '$1').trim();
}

/**
 * Tidy a whole document, line by line. Blank lines, labels and block
 * separators pass through untouched, so document structure survives.
 */
export function tidyDocument(source: string): string {
	return source.split('\n').map(tidyLine).join('\n');
}

/** Discriminate `parseLine`'s two return shapes. */
export function isFactor(result: Factor | Diagnostic): result is Factor {
	return (result as Factor).numerator !== undefined;
}

/** Split a line into its numerator and, if it has one, denominator. */
export function splitFactorLine(line: string): string[] {
	return splitOnLineLevelDivision(line.trim());
}

/**
 * Flip a factor line: swap numerator and denominator. The
 * transformation preserves the original text, just rearranges it.
 *
 * - `5 km`          → `1 / 5 km`
 * - `1 / 5 km`      → `5 km`        (bare-1 numerator collapses)
 * - `1.609 km / 1 mi` → `1 mi / 1.609 km`
 */
export function flipLine(line: string): string {
	const trimmed = line.trim();
	const parts = splitOnLineLevelDivision(trimmed);

	if (parts.length === 1) {
		// Bare quantity → fraction with 1 in the numerator.
		return `1 / ${trimmed}`;
	}

	if (parts.length === 2) {
		const numText = (parts[0] ?? '').trim();
		const denText = (parts[1] ?? '').trim();

		// If the new denominator (old numerator) is bare "1", collapse
		// to just the new numerator (old denominator) without a fraction.
		if (numText === '1') return denText;

		return `${denText} / ${numText}`;
	}

	// Shouldn't happen on a valid line; return unchanged.
	return trimmed;
}

/**
 * Parse a block of source into factors, errors, and an optional trailing
 * result label.
 *
 * `startLine` is the 0-based index of the first line of `source` within
 * its containing document (the full textarea). It defaults to 0 for a
 * single-block document; `parseDocument` passes the correct offset for
 * each chunk so `Factor.sourceLine` and `ParseError.line` stay
 * absolute — crucial so the app's flip handler can splice the correct
 * textarea line.
 */
export function parseBlock(source: string, startLine = 0): ParseResult {
	const factors: Factor[] = [];
	const errors: ParseError[] = [];
	const lines = source.split('\n');
	let pendingLabel: string | undefined;
	let rowLabel: string | undefined;
	let rowLabelLine: number | undefined;
	const firstLine = lines.findIndex((l) => l.trim() !== '');
	lines.forEach((line, i) => {
		const absLine = startLine + i;
		const trimmed = line.trim();
		// Only on the first line, so a card's own label is always the line
		// directly above it, with nothing in between.
		if (i === firstLine && /^##(?!#)/.test(trimmed)) {
			rowLabel = trimmed.slice(2).trim() || undefined;
			rowLabelLine = absLine;
			return;
		}
		if (!trimmed) {
			pendingLabel = undefined;
			return;
		}
		// Lines starting with `#` are labels for the next factor.
		if (trimmed.startsWith('#')) {
			pendingLabel = trimmed.slice(1).trim() || undefined;
			return;
		}
		const result = parseLine(line, absLine);
		if (!isFactor(result)) {
			errors.push({ ...result, line: absLine + 1, raw: line });
			pendingLabel = undefined;
		} else {
			if (pendingLabel) {
				result.label = pendingLabel;
				pendingLabel = undefined;
			}
			factors.push(result);
		}
	});
	return { factors, errors, resultLabel: pendingLabel, rowLabel, rowLabelLine };
}

/** One entry in a parsed multi-block document. */
export interface DocumentBlock extends ParseResult {
	/** 0-based textarea line index of this block's first line. */
	startLine: number;
	/** Raw source text for this block (used for re-rendering). */
	source: string;
}

/**
 * Test whether a line is a block separator. A separator is a trimmed
 * line consisting of three or more dashes and nothing else.
 */
function isSeparatorLine(line: string): boolean {
	const trimmed = line.trim();
	if (trimmed.length < 3) return false;
	return /^-{3,}$/.test(trimmed);
}

/**
 * Split the textarea contents into one or more blocks and parse each.
 *
 * Two kinds of separator end the current block:
 *   1. A line of three-or-more dashes (`---`, `----`, …). The separator
 *      line itself is consumed and does not belong to either block.
 *   2. Two or more consecutive blank lines. All of them are consumed.
 *
 * Blank blocks (no factors, no labels) are omitted from the
 * returned array so stray separators don't produce empty preview slots.
 * Line indices in each block's `factors` and `errors` are absolute (i.e.
 * they refer to positions in the full source) so downstream operations
 * like flipping a factor can splice the correct textarea line.
 */
export function parseDocument(source: string): DocumentBlock[] {
	const rawLines = source.split('\n');
	const blocks: DocumentBlock[] = [];

	let blockStart = 0;
	let i = 0;

	const flushBlock = (endExclusive: number) => {
		const blockLines = rawLines.slice(blockStart, endExclusive);
		const blockSource = blockLines.join('\n');
		const parsed = parseBlock(blockSource, blockStart);
		if (
			parsed.factors.length === 0 &&
			parsed.errors.length === 0 &&
			!parsed.resultLabel &&
			!parsed.rowLabel
		) {
			return;
		}
		blocks.push({ ...parsed, startLine: blockStart, source: blockSource });
	};

	while (i < rawLines.length) {
		const line = rawLines[i] ?? '';
		if (isSeparatorLine(line)) {
			flushBlock(i);
			blockStart = i + 1;
			i += 1;
			continue;
		}
		// Collapse runs of two or more blank lines into a separator.
		if (line.trim() === '') {
			let j = i;
			while (j < rawLines.length && (rawLines[j] ?? '').trim() === '') {
				j += 1;
			}
			const blankRun = j - i;
			if (blankRun >= 2) {
				flushBlock(i);
				blockStart = j;
				i = j;
				continue;
			}
		}
		i += 1;
	}

	flushBlock(rawLines.length);
	return blocks;
}
