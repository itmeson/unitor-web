/**
 * Turning parse failures into messages a student can act on.
 *
 * The parser's job is to decide whether a line is valid. This module's
 * job is to guess what the student *meant* when it wasn't, name the
 * problem in their vocabulary, and where possible hand back a corrected
 * line the UI can apply with one click.
 *
 * Why this is separate from `parser.ts`: every rule here is a heuristic
 * about human intent, not a fact about the grammar. Keeping the guesses
 * in one file means they can be read, argued with, and changed without
 * touching the thing that decides what Unitor actually accepts.
 *
 * Imports only `./expression` — never `./parser` — so there is no
 * import cycle. The line-splitting the parser already did is passed in
 * as `parts` rather than recomputed, so the two can't drift.
 *
 * A note on the suggestions: several of these (`.2` → `0.2`,
 * `5km` → `5 km`, backticking a bare expression) describe inputs the
 * planned syntax revision will simply accept — see
 * STUDENT-FEEDBACK-PLAN.md §2, §4 and §6. Until then a named error plus
 * a one-click fix is the interim answer, and it is arguably the better
 * teaching tool: the student sees the convention rather than never
 * learning it existed.
 */

import { evaluateExpression } from './expression';

export type DiagnosticCode =
	| 'empty-line'
	| 'addition-not-supported'
	| 'non-ascii-character'
	| 'unclosed-backtick'
	| 'too-many-divisions'
	| 'asymmetric-slash-spacing'
	| 'comma-in-number'
	| 'number-needs-leading-zero'
	| 'number-trailing-decimal'
	| 'missing-space-before-unit'
	| 'missing-value'
	| 'value-needs-grouping'
	| 'ambiguous-value-division'
	| 'bad-unit-expression'
	| 'not-a-quantity';

/**
 * The two parser facts this module needs, handed in by `parser.ts`.
 *
 * Passing them in rather than importing them keeps the dependency
 * one-way (parser -> diagnostics) and, more importantly, lets every
 * suggested fix be checked against the real parser before it is
 * offered. A fix that doesn't parse is worse than no fix: the student
 * clicks it, the error stays, and they learn the tool is unreliable.
 */
export interface ParserOracle {
	/** Would this line parse as a factor? Never calls back into here. */
	canParse: (line: string) => boolean;
	/** The parser's own line-level " / " split. */
	split: (line: string) => string[];
}

export interface Diagnostic {
	/**
	 * Stable machine-readable identity for this failure. Message wording
	 * is expected to improve over time; the code is what tests and the
	 * corpus fixture pin, so rewording a message is never a behaviour
	 * change.
	 */
	code: DiagnosticCode;
	/** Student-facing explanation. Names the cause, not the symptom. */
	message: string;
	/** 0-based column within the line where the problem starts, if known. */
	column?: number;
	/**
	 * The whole line, corrected — not just the fixed fragment, so the UI
	 * can apply it by replacing one textarea line (same pipeline as the
	 * flip button).
	 */
	suggestion?: string;
}

// ---------------------------------------------------------------
// Shape tests. These intentionally mirror `parser.ts` rather than
// calling into it; they answer "did the student write something that
// looks like X", which is a fuzzier question than "is this valid X".
// ---------------------------------------------------------------

/** The number shape `QUANTITY_RE` accepts today. */
const PLAIN_NUMBER_RE = /^-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/;

/** A single unit term: `m`, `s^-2`, `kg`. */
const UNIT_TERM = '[A-Za-z][A-Za-z_-]*(?:\\^-?\\d+)?';

/** A whole unit expression: `kg*m/s^2`. */
const UNIT_EXPR_RE = new RegExp(`^${UNIT_TERM}(?:[*/]${UNIT_TERM})*$`);

function looksLikeUnitExpression(text: string): boolean {
	return UNIT_EXPR_RE.test(text);
}

function looksLikeNumber(text: string): boolean {
	return PLAIN_NUMBER_RE.test(text);
}

/**
 * Is there a "/" outside every parenthesis in this value?
 *
 * Only a top-level slash is ambiguous. "1/2" could be one value or a
 * fraction card, but "(4/3)*pi" cannot — the parentheses already say
 * the division belongs to the value, which is exactly the role the
 * planned grammar gives them (STUDENT-FEEDBACK-PLAN.md §4).
 */
function hasTopLevelSlash(text: string): boolean {
	let depth = 0;
	for (const ch of text) {
		if (ch === '(') depth++;
		else if (ch === ')') depth = Math.max(0, depth - 1);
		else if (ch === '/' && depth === 0) return true;
	}
	return false;
}

// ---------------------------------------------------------------
// Characters that don't belong, and what they should have been.
// Mostly the result of pasting from Google Docs, a textbook PDF, or a
// search-result snippet — which is exactly why they're worth naming:
// the offending character is invisible to the student.
// ---------------------------------------------------------------

interface CharacterFix {
	ascii: string;
	name: string;
}

const CHARACTER_FIXES: Record<string, CharacterFix> = {
	'−': { ascii: '-', name: 'a typographic minus' },
	'–': { ascii: '-', name: 'an en dash' },
	'—': { ascii: '-', name: 'an em dash' },
	'×': { ascii: '*', name: 'a multiplication sign' },
	'·': { ascii: '*', name: 'a middle dot' },
	'⁄': { ascii: '/', name: 'a fraction slash' },
	' ': { ascii: ' ', name: 'a non-breaking space' },
	'½': { ascii: '0.5', name: 'the fraction one-half' },
	'¼': { ascii: '0.25', name: 'the fraction one-quarter' },
	'¾': { ascii: '0.75', name: 'the fraction three-quarters' },
	'¹': { ascii: '^1', name: 'a superscript 1' },
	'²': { ascii: '^2', name: 'a superscript 2' },
	'³': { ascii: '^3', name: 'a superscript 3' },
	'⁰': { ascii: '^0', name: 'a superscript 0' },
	'⁴': { ascii: '^4', name: 'a superscript 4' },
	'⁵': { ascii: '^5', name: 'a superscript 5' },
	'⁶': { ascii: '^6', name: 'a superscript 6' },
	'⁷': { ascii: '^7', name: 'a superscript 7' },
	'⁸': { ascii: '^8', name: 'a superscript 8' },
	'⁹': { ascii: '^9', name: 'a superscript 9' },
};

/**
 * Characters the parser can actually handle. `π` is here because the
 * expression evaluator accepts it as a constant.
 */
const DISALLOWED_RE = /[^A-Za-z0-9 \t.,\-+*/^`()_#π]/;

function codePoint(ch: string): string {
	const n = ch.codePointAt(0) ?? 0;
	return `U+${n.toString(16).toUpperCase().padStart(4, '0')}`;
}

function diagnoseCharacters(line: string): Diagnostic | null {
	const match = DISALLOWED_RE.exec(line);
	if (!match) return null;
	const ch = match[0];
	const column = match.index;
	const fix = CHARACTER_FIXES[ch];

	if (!fix) {
		return {
			code: 'non-ascii-character',
			message: `"${ch}" (${codePoint(ch)}) isn't a character Unitor understands.`,
			column,
		};
	}

	// Only offer a fix if every offending character has a replacement —
	// a partial repair that still fails is worse than none.
	let repaired = line;
	for (const [bad, replacement] of Object.entries(CHARACTER_FIXES)) {
		repaired = repaired.split(bad).join(replacement.ascii);
	}
	const suggestion = DISALLOWED_RE.test(repaired) ? undefined : repaired;

	return {
		code: 'non-ascii-character',
		message:
			`"${ch}" (${codePoint(ch)}) is ${fix.name}, not "${fix.ascii}". ` +
			'This usually comes from pasting out of a document.',
		column,
		suggestion,
	};
}

// ---------------------------------------------------------------
// Whole-line checks.
// ---------------------------------------------------------------

/**
 * Index of every `/` that sits outside a backtick-quoted expression.
 * Mirrors the parser's backtick skipping.
 */
function bareSlashPositions(line: string): number[] {
	const out: number[] = [];
	let inBacktick = false;
	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (ch === '`') {
			inBacktick = !inBacktick;
			continue;
		}
		if (!inBacktick && ch === '/') out.push(i);
	}
	return out;
}

/**
 * The highest-value message in the set: today the difference between
 * a fraction card and a compound unit is a space, and a student who
 * puts it on only one side gets an error that never mentions spacing.
 */
function diagnoseSlashSpacing(line: string, oracle: ParserOracle): Diagnostic | null {
	for (const i of bareSlashPositions(line)) {
		const prev = line[i - 1];
		const next = line[i + 1];
		const spaceBefore = prev !== undefined && /\s/.test(prev);
		const spaceAfter = next !== undefined && /\s/.test(next);
		if (spaceBefore === spaceAfter) continue;

		const left = line.slice(0, i).trim();
		const right = line.slice(i + 1).trim();
		if (!left || !right) continue;

		// Which reading did they mean? A value after the "/" means a
		// fraction card with a space missing. A *unit* after it means a
		// compound unit with a space too many — and suggesting the
		// fraction there produces "10 m / s", which fails for a second,
		// unrelated reason and sends the student round the loop again.
		const startsValue = /^[\d.\-+(]/.test(right);
		const candidates = startsValue
			? [`${left} / ${right}`, `${left}/${right}`]
			: [`${left}/${right}`, `${left} / 1 ${right}`, `1 ${left}/${right}`];
		const suggestion = candidates.find((c) => oracle.canParse(c));

		return {
			code: 'asymmetric-slash-spacing',
			message:
				'"/" needs a space on both sides to split a card into a fraction, ' +
				'or no spaces at all to build a compound unit.' +
				(suggestion !== undefined ? ` Did you mean "${suggestion}"?` : ''),
			column: i,
			suggestion,
		};
	}
	return null;
}

function diagnoseBackticks(line: string): Diagnostic | null {
	let count = 0;
	let last = -1;
	for (let i = 0; i < line.length; i++) {
		if (line[i] === '`') {
			count++;
			last = i;
		}
	}
	if (count % 2 === 0) return null;
	return {
		code: 'unclosed-backtick',
		message: 'This line has an opening ` with no closing ` after the expression.',
		column: last,
	};
}

function diagnoseAddition(line: string): Diagnostic | null {
	const trimmed = line.trim();
	// A leading "+" is reserved for a future card-addition syntax; a
	// leading "- " (dash then space) reads as subtraction, while "-5 m"
	// is an ordinary negative quantity.
	if (!/^\+/.test(trimmed) && !/^-\s/.test(trimmed)) return null;
	return {
		code: 'addition-not-supported',
		message:
			"Unitor chains multiply — adding and subtracting cards isn't supported yet. " +
			'Each line is a factor in one multiplication.',
		column: line.length - line.trimStart().length,
	};
}

// ---------------------------------------------------------------
// Per-part checks. A "part" is one side of a line-level " / ".
// ---------------------------------------------------------------

/** Rebuild the full line with one part replaced, in canonical spacing. */
function rebuild(parts: string[], index: number, replacement: string): string {
	return parts.map((p, i) => (i === index ? replacement : p.trim())).join(' / ');
}

function describePosition(index: number, total: number): string {
	if (total < 2) return 'this card';
	return index === 0 ? 'the top of this card' : 'the bottom of this card';
}

function diagnosePart(
	part: string,
	index: number,
	parts: string[],
	oracle: ParserOracle
): Diagnostic | null {
	const text = part.trim();
	const where = describePosition(index, parts.length);

	if (!text) {
		const other = (parts[index === 0 ? 1 : 0] ?? '').trim();
		const suggestion = index === 0 ? `1 / ${other}` : `${other} / 1`;
		return {
			code: 'missing-value',
			message: `${where} is empty. A bare "1" is valid here — "${suggestion}".`,
			suggestion,
		};
	}

	// Split into a leading token and whatever follows it.
	const spaceAt = text.search(/\s/);
	const head = spaceAt === -1 ? text : text.slice(0, spaceAt);
	const tail = spaceAt === -1 ? '' : text.slice(spaceAt + 1).trim();

	// "1,609 meters" — a thousands separator. Not silently accepted:
	// much of the world writes 1,609 for one-and-a-bit.
	if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(head)) {
		const fixed = head.split(',').join('');
		const replacement = tail ? `${fixed} ${tail}` : fixed;
		return {
			code: 'comma-in-number',
			message:
				`Numbers are written without thousands separators — did you mean "${fixed}"? ` +
				'(A comma means a decimal point in some countries, so Unitor never guesses.)',
			suggestion: rebuild(parts, index, replacement),
		};
	}

	// ".2 m/s" — the expression evaluator already accepts this form,
	// which is why `.2` m/s works today and .2 m/s doesn't. See §6.
	if (/^-?\.\d/.test(head)) {
		const fixed = head.replace(/^(-?)\./, '$10.');
		const replacement = tail ? `${fixed} ${tail}` : fixed;
		return {
			code: 'number-needs-leading-zero',
			message: `Write a 0 before the decimal point — "${fixed}" rather than "${head}".`,
			suggestion: rebuild(parts, index, replacement),
		};
	}

	// "2. m"
	if (/^-?\d+\.$/.test(head)) {
		const fixed = head.slice(0, -1);
		const replacement = tail ? `${fixed} ${tail}` : fixed;
		return {
			code: 'number-trailing-decimal',
			message: `"${head}" ends in a decimal point with no digits after it — did you mean "${fixed}"?`,
			suggestion: rebuild(parts, index, replacement),
		};
	}

	// "5km" — number and unit run together.
	const joined = /^(-?\d+(?:\.\d+)?)([A-Za-z].*)$/.exec(text);
	if (joined) {
		const value = joined[1] ?? '';
		const unit = joined[2] ?? '';
		if (looksLikeUnitExpression(unit)) {
			const replacement = `${value} ${unit}`;
			return {
				code: 'missing-space-before-unit',
				message: `Put a space between the number and the unit — "${replacement}".`,
				column: value.length,
				suggestion: rebuild(parts, index, replacement),
			};
		}
	}

	// "hr" on its own, where a quantity is expected. Today the "1" is
	// required by the grammar even though it means nothing — see §3.
	if (looksLikeUnitExpression(text)) {
		const replacement = `1 ${text}`;
		const joined = `${(parts[0] ?? '').trim()}/${text}`;
		const alternative =
			parts.length === 2 && index === 1 && oracle.canParse(joined)
				? ` Or join it to the unit above with no spaces: "${joined}".`
				: '';
		return {
			code: 'missing-value',
			message: `"${text}" is a unit with no number. Write "${replacement}".${alternative}`,
			suggestion: rebuild(parts, index, replacement),
		};
	}

	// "4*pi*6.4^2 m^2" — real arithmetic, just missing its backticks.
	if (tail && !looksLikeNumber(head) && evaluateExpression(head) !== null) {
		if (looksLikeUnitExpression(tail)) {
			// "1/2 m" is the one shape where guessing would be wrong.
			// `1/2` m means 0.5 m; 1 / 2 m means 1/(2 m) = 0.5 m^-1.
			// Different answers, so name both rather than pick one.
			if (hasTopLevelSlash(head)) {
				const spaced = head.split('/').join(' / ');
				return {
					code: 'ambiguous-value-division',
					message:
						`"${text}" could mean two different things. ` +
						`"${spaced} ${tail}" is a fraction card. ` +
						`"\`${head}\` ${tail}" works the division out first, then applies the unit. ` +
						'Write whichever you meant.',
					column: 0,
					suggestion: rebuild(parts, index, `${spaced} ${tail}`),
				};
			}
			// Since the grammar change, arithmetic needs no wrapper at all —
			// this now only fires for a value *starting* with a constant
			// name, where a leading letter would otherwise read as a unit.
			const replacement = `(${head}) ${tail}`;
			return {
				code: 'value-needs-grouping',
				message:
					`A value starting with "${head}" needs parentheses around it — "${replacement}" — ` +
					'because a bare word in that position reads as a unit.',
				column: 0,
				suggestion: rebuild(parts, index, replacement),
			};
		}
	}

	// This part is fine — the problem is elsewhere on the line. Without
	// this guard a valid "60 mi" gets blamed for its neighbour's fault.
	if (looksLikeNumber(head) && looksLikeUnitExpression(tail)) return null;

	// A good number, so the unit is what's wrong.
	if (looksLikeNumber(head) && tail) {
		return {
			code: 'bad-unit-expression',
			message:
				`"${tail}" isn't a unit Unitor can read. Units look like "m", "kg", "m/s^2" — ` +
				'letters, with * and / between them and ^ for exponents.',
			column: text.length - tail.length,
		};
	}

	return null;
}

// ---------------------------------------------------------------
// Entry point.
// ---------------------------------------------------------------

/**
 * Explain why `line` failed to parse.
 *
 * `parts` is the line already split on its line-level " / " by the
 * parser, passed in so the two never disagree about where the split
 * was. Always returns a diagnostic — the last resort is a generic one
 * that at least shows the shape of a valid card.
 */
function diagnoseRaw(line: string, parts: string[], oracle: ParserOracle): Diagnostic {
	if (!line.trim()) {
		return { code: 'empty-line', message: 'empty line' };
	}

	// Ordered most-specific first. Character problems come near the top
	// because everything downstream misreads a line containing them.
	const wholeLine =
		diagnoseAddition(line) ??
		diagnoseCharacters(line) ??
		diagnoseBackticks(line) ??
		diagnoseSlashSpacing(line, oracle);
	if (wholeLine) return wholeLine;

	// A leading "/" reads as an empty numerator, but the parser's split
	// rule needs whitespace on both sides, so it never becomes an empty
	// part — it has to be caught here.
	const leadingSlash = /^\s*\/\s*(\S.*)$/.exec(line);
	if (leadingSlash) {
		const rest = (leadingSlash[1] ?? '').trim();
		const suggestion = `1 / ${rest}`;
		return {
			code: 'missing-value',
			message: `The top of this card is empty. A bare "1" is valid there — "${suggestion}".`,
			column: line.length - line.trimStart().length,
			suggestion,
		};
	}

	if (parts.length > 2) {
		return {
			code: 'too-many-divisions',
			message:
				`A card can hold one " / ", but this line has ${parts.length - 1}. ` +
				'Split it into one factor per line.',
		};
	}

	for (let i = 0; i < parts.length; i++) {
		const found = diagnosePart(parts[i] ?? '', i, parts, oracle);
		if (found) return found;
	}

	return {
		code: 'not-a-quantity',
		message:
			`"${line.trim()}" isn't a quantity. A card is a number and a unit — ` +
			'"5 km", "9.8 m/s^2" — optionally over a second one: "1609 m / 1 mile".',
	};
}

/**
 * Explain why `line` failed to parse, guaranteeing that any suggested
 * fix actually works.
 *
 * `parts` is the line already split by the parser, passed in so the two
 * can't disagree about where the line-level division was.
 *
 * Two safety nets sit on top of the individual rules:
 *
 *  - **Validation.** A suggestion that doesn't parse is dropped, so the
 *    button never appears unless clicking it resolves the error.
 *  - **One level of chaining.** Some inputs are wrong twice over:
 *    `2·5 m` needs its middle dot replaced *and* the resulting `2*5`
 *    backticked. Re-diagnosing the repaired line once turns those into
 *    a single click instead of two rounds of errors. Bounded to one
 *    step — `chain: false` on the inner call — so this can't recurse.
 */
export function diagnoseLine(
	line: string,
	parts: string[],
	oracle: ParserOracle,
	chain = true
): Diagnostic {
	const found = diagnoseRaw(line, parts, oracle);
	const { suggestion } = found;
	if (suggestion === undefined || oracle.canParse(suggestion)) return found;

	if (chain) {
		const next = diagnoseLine(suggestion, oracle.split(suggestion), oracle, false);
		if (next.suggestion !== undefined) {
			return { ...found, suggestion: next.suggestion };
		}
	}
	// Keep the explanation, drop the broken button.
	return { ...found, suggestion: undefined };
}
