/**
 * Repairing characters that look right but aren't.
 *
 * Students paste from Google Docs, textbook PDFs and search results all
 * term, and those sources are full of typography the parser can't read:
 * a typographic minus instead of a hyphen, a × instead of an asterisk,
 * a superscript ² instead of ^2. The offending character is invisible —
 * the line looks correct on screen — so the resulting error is close to
 * undiagnosable for a student.
 *
 * This runs **on paste, never on keystroke**. That distinction is not a
 * detail: the preview re-parses on every keystroke, and `.2` is a
 * prefix of `.25`, so anything that rewrote text while typing would
 * corrupt input mid-word. Pasting is a discrete event with a complete
 * payload, which makes it safe to fix silently.
 *
 * Silently is also the right register here. Elsewhere Unitor reports an
 * error and offers a fix, because the mistake is the student's and the
 * convention is worth learning. Nobody chose U+2212 — a PDF did. There
 * is nothing to teach, so there is no reason to interrupt.
 */

/** One offending character and what it should have been. */
interface Replacement {
	ascii: string;
	name: string;
}

const CHARACTERS: Record<string, Replacement> = {
	// Dashes and minus signs
	'−': { ascii: '-', name: 'minus sign' },
	'–': { ascii: '-', name: 'en dash' },
	'—': { ascii: '-', name: 'em dash' },
	'‐': { ascii: '-', name: 'hyphen' },
	'‑': { ascii: '-', name: 'non-breaking hyphen' },
	// Multiplication
	'×': { ascii: '*', name: 'multiplication sign' },
	'·': { ascii: '*', name: 'middle dot' },
	'∙': { ascii: '*', name: 'bullet operator' },
	'⋅': { ascii: '*', name: 'dot operator' },
	// Division
	'⁄': { ascii: '/', name: 'fraction slash' },
	'÷': { ascii: '/', name: 'division sign' },
	// Spaces
	' ': { ascii: ' ', name: 'non-breaking space' },
	' ': { ascii: ' ', name: 'figure space' },
	' ': { ascii: ' ', name: 'thin space' },
	' ': { ascii: ' ', name: 'narrow no-break space' },
	// Vulgar fractions
	'½': { ascii: '0.5', name: 'fraction one-half' },
	'¼': { ascii: '0.25', name: 'fraction one-quarter' },
	'¾': { ascii: '0.75', name: 'fraction three-quarters' },
	'⅓': { ascii: '(1/3)', name: 'fraction one-third' },
	'⅔': { ascii: '(2/3)', name: 'fraction two-thirds' },
	// Quotes, which sometimes ride along in a pasted line
	'‘': { ascii: "'", name: 'left single quote' },
	'’': { ascii: "'", name: 'right single quote' },
	'“': { ascii: '"', name: 'left double quote' },
	'”': { ascii: '"', name: 'right double quote' },
};

/** Superscript digits and sign, which become an `^` exponent. */
const SUPERSCRIPTS: Record<string, string> = {
	'⁰': '0',
	'¹': '1',
	'²': '2',
	'³': '3',
	'⁴': '4',
	'⁵': '5',
	'⁶': '6',
	'⁷': '7',
	'⁸': '8',
	'⁹': '9',
	'⁻': '-',
	'⁺': '+',
};

const SUPERSCRIPT_RUN_RE = new RegExp(
	`[${Object.keys(SUPERSCRIPTS).join('')}]+`,
	'gu'
);

/** What a normalisation pass changed, for reporting back to the user. */
export interface NormalizeResult {
	text: string;
	/** Human-readable names of the characters replaced, deduplicated. */
	replaced: string[];
}

/**
 * Rewrite pasted text into characters the parser understands.
 *
 * Superscripts are converted a run at a time rather than one character
 * at a time, so `m⁻²` becomes `m^-2` and not `m^-^2`.
 *
 * Unknown non-ASCII characters are deliberately left alone. A partial
 * repair that still fails to parse is worse than none: it leaves the
 * student with an error whose cause is no longer visible in their own
 * text. Those keep reaching the diagnostic layer, which names them.
 */
export function normalizeSource(text: string): NormalizeResult {
	const replaced: string[] = [];
	const note = (name: string) => {
		if (!replaced.includes(name)) replaced.push(name);
	};

	// Superscript runs first: `²` is also a single-character replacement
	// candidate, and the run-aware pass produces the better answer.
	let out = text.replace(SUPERSCRIPT_RUN_RE, (run) => {
		note('superscript');
		const digits = Array.from(run)
			.map((ch) => SUPERSCRIPTS[ch] ?? '')
			.join('');
		return `^${digits}`;
	});

	out = Array.from(out)
		.map((ch) => {
			const fix = CHARACTERS[ch];
			if (!fix) return ch;
			note(fix.name);
			return fix.ascii;
		})
		.join('');

	return { text: out, replaced };
}

/** Convenience for callers that only want the text. */
export function normalized(text: string): string {
	return normalizeSource(text).text;
}

/**
 * A short phrase naming what was cleaned up, for a transient notice.
 * Returns null when nothing changed.
 */
export function describeNormalization(result: NormalizeResult): string | null {
	if (result.replaced.length === 0) return null;
	const names = result.replaced;
	if (names.length === 1) return `Replaced a pasted ${names[0]}.`;
	if (names.length === 2) return `Replaced a pasted ${names[0]} and ${names[1]}.`;
	const last = names[names.length - 1];
	return `Replaced pasted ${names.slice(0, -1).join(', ')} and ${last}.`;
}
