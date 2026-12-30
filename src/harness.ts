/**
 * Sanity harness for the ported logic modules.
 *
 * Runs a handful of representative parseBlock+compute cases plus a few
 * flipLine and formatResultValue checks. Not a full test suite — just
 * enough to confirm the port didn't regress anything while we rewire
 * the UI. Prints a pass/fail summary and exits with a non-zero code
 * on any failure so `npm test` surfaces regressions.
 *
 * Run via `npm test` (which builds this file to dist/harness.cjs and
 * executes it with node). See scripts/run-harness.mjs.
 */

import { parseBlock, parseDocument, flipLine, tidyLine, tidyDocument, UnitTerm } from './parser';
import { compute } from './compute';
import {
	formatResultValue,
	prettyPrintExpression,
	serializeResultAsFactorLine,
	serializeResultValue,
	serializeUnits,
} from './format';
import { evaluateExpression } from './expression';
import {
	addEntry,
	decodeLibraryFromUrl,
	emptyLibrary,
	encodeLibraryForUrl,
	exportLibrary,
	hasEntry,
	importLibrary,
	removeEntry,
	removeMatching,
	LibraryData,
} from './library';
import {
	MAX_RECENTS,
	RecentsData,
	addRecent,
	emptyRecents,
	labelForUrl,
	relativeTime,
} from './recents';
import {
	encodeState,
	decodeState,
	toBase64url,
	fromBase64url,
	DEFAULT_SIG_FIGS,
} from './compress';
import { CORPUS, CORPUS_GROUPS, CorpusEntry, describeDocument } from './corpus';
import { documentAsHtml, documentAsText } from './docs-copy';
import { normalizeSource, describeNormalization } from './normalize';
import { DiagnosticCode } from './diagnostics';
import {
	appendIndex,
	cardLines,
	commitDraft,
	deleteCard,
	draftPreview,
	draftSource,
	getLabel,
	insertRow,
	isWholeRow,
	joinFields,
	locateLabel,
	newChainDraft,
	newDraft,
	newRowDraft,
	openDraft,
	setLabel,
	splitFields,
	startChain,
} from './card-ops';
import { CORPUS_SNAPSHOT } from './corpus-snapshot';

interface Case {
	name: string;
	run: () => void;
}

const cases: Case[] = [];
let failures = 0;
let current = '';

function test(name: string, run: () => void): void {
	cases.push({ name, run });
}

function fail(message: string): void {
	failures++;
	console.error(`  FAIL [${current}] ${message}`);
}

function assertEq<T>(actual: T, expected: T, label = ''): void {
	const a = JSON.stringify(actual);
	const e = JSON.stringify(expected);
	if (a !== e) {
		fail(`${label || 'assertEq'}\n    expected: ${e}\n    actual:   ${a}`);
	}
}

function assertClose(actual: number, expected: number, tol = 1e-9, label = ''): void {
	if (!Number.isFinite(actual) || Math.abs(actual - expected) > tol) {
		fail(`${label || 'assertClose'} — expected ${expected}, got ${actual}`);
	}
}

// Helper: sort UnitTerm[] by symbol for order-independent comparison when needed.
function byUnits(units: UnitTerm[]): UnitTerm[] {
	return [...units].sort((a, b) => a.symbol.localeCompare(b.symbol));
}

// ---------- parser / compute ----------

test('basic quantity: "5 km"', () => {
	const { factors, errors } = parseBlock('5 km');
	assertEq(errors, []);
	assertEq(factors.length, 1);
	const f = factors[0]!;
	assertEq(f.numerator.value, 5);
	assertEq(f.numerator.units, [{ symbol: 'km', exponent: 1 }]);
	assertEq(f.denominator, undefined);

	const { value, residualUnits } = compute(factors);
	assertEq(value, 5);
	assertEq(residualUnits, [{ symbol: 'km', exponent: 1 }]);
});

test('compound units: "9.8 m/s^2"', () => {
	const { factors, errors } = parseBlock('9.8 m/s^2');
	assertEq(errors, []);
	const f = factors[0]!;
	assertEq(f.numerator.value, 9.8);
	assertEq(f.numerator.units, [
		{ symbol: 'm', exponent: 1 },
		{ symbol: 's', exponent: -2 },
	]);
});

test('scientific notation: "3*10^8 m/s"', () => {
	const { factors, errors } = parseBlock('3*10^8 m/s');
	assertEq(errors, []);
	const f = factors[0]!;
	assertClose(f.numerator.value, 3e8);
	assertEq(f.numerator.units, [
		{ symbol: 'm', exponent: 1 },
		{ symbol: 's', exponent: -1 },
	]);
	assertEq(f.numerator.displayValue, '3 × 10⁸');
});

test('line-level fraction: "1.609 km / 1 mi"', () => {
	const { factors, errors } = parseBlock('1.609 km / 1 mi');
	assertEq(errors, []);
	const f = factors[0]!;
	assertEq(f.numerator.units, [{ symbol: 'km', exponent: 1 }]);
	assertEq(f.numerator.value, 1.609);
	assertEq(f.denominator?.units, [{ symbol: 'mi', exponent: 1 }]);
	assertEq(f.denominator?.value, 1);
});

test('bare dimensionless numerator: "1 / 5 km"', () => {
	const { factors, errors } = parseBlock('1 / 5 km');
	assertEq(errors, []);
	const f = factors[0]!;
	assertEq(f.numerator.units, []);
	assertEq(f.numerator.value, 1);
	assertEq(f.denominator?.units, [{ symbol: 'km', exponent: 1 }]);
	assertEq(f.denominator?.value, 5);
});

test('expression card: "`4*pi*6.4^2` m^2"', () => {
	const { factors, errors } = parseBlock('`4*pi*6.4^2` m^2');
	assertEq(errors, []);
	const f = factors[0]!;
	assertClose(f.numerator.value, 4 * Math.PI * 6.4 * 6.4);
	assertEq(f.numerator.units, [{ symbol: 'm', exponent: 2 }]);
	// Pretty-print: * → ·, pi → π, ^2 → ², with parens preserved only if present.
	assertEq(f.numerator.displayValue, '4·π·6.4²');
});

test('label before factor, result label after', () => {
	const src = [
		'# surface area',
		'`4*pi*6.4^2` m^2',
		'# speed of light',
		'3*10^8 m/s',
		'# final',
	].join('\n');
	const { factors, errors, resultLabel } = parseBlock(src);
	assertEq(errors, []);
	assertEq(factors.length, 2);
	assertEq(factors[0]!.label, 'surface area');
	assertEq(factors[1]!.label, 'speed of light');
	assertEq(resultLabel, 'final');
});

test('full chain km → km/s with cancellation annotations', () => {
	const src = ['5 km', '1 hr / 3600 s'].join('\n');
	const { factors, errors } = parseBlock(src);
	assertEq(errors, []);

	const result = compute(factors);
	// 5 * (1/3600) = 0.00138888...
	assertClose(result.value, 5 / 3600);
	// Residual should be km^1 and s^-1; hr cancels nothing (there's no hr^-1).
	// Order-independent check.
	assertEq(byUnits(result.residualUnits), byUnits([
		{ symbol: 'km', exponent: 1 },
		{ symbol: 'hr', exponent: 1 },
		{ symbol: 's', exponent: -1 },
	]));
});

test('cancellation: m^2 / m leaves m^1 with pair annotations', () => {
	const src = ['5 m^2', '1 / 2 m'].join('\n');
	const { factors } = parseBlock(src);
	const { annotated, value, residualUnits } = compute(factors);

	assertClose(value, 2.5);
	assertEq(residualUnits, [{ symbol: 'm', exponent: 1 }]);

	// factor 0 numerator m^2: 2 slots total, 1 cancelled, 1 pair id.
	const f0m = annotated[0]!.numerator.units[0]!;
	assertEq(f0m.symbol, 'm');
	assertEq(f0m.exponent, 2);
	assertEq(f0m.cancelledSlots, 1);
	assertEq(f0m.cancelledPairIds.length, 1);

	// factor 1 denominator m^1: 1 slot total, 1 cancelled, matching pair id.
	const f1m = annotated[1]!.denominator!.units[0]!;
	assertEq(f1m.symbol, 'm');
	assertEq(f1m.exponent, 1);
	assertEq(f1m.cancelledSlots, 1);
	assertEq(f1m.cancelledPairIds, f0m.cancelledPairIds);
});

test('parse error: non-sense input is reported, not thrown', () => {
	const { factors, errors } = parseBlock('not a quantity');
	assertEq(factors.length, 0);
	assertEq(errors.length, 1);
	assertEq(errors[0]!.line, 1);
});

// ---------- parseDocument ----------

test('parseDocument: single block with no separator', () => {
	const blocks = parseDocument('5 km\n1 hr / 3600 s');
	assertEq(blocks.length, 1);
	assertEq(blocks[0]!.startLine, 0);
	assertEq(blocks[0]!.factors.length, 2);
	assertEq(blocks[0]!.factors[0]!.sourceLine, 0);
	assertEq(blocks[0]!.factors[1]!.sourceLine, 1);
});

test('parseDocument: split on --- separator line', () => {
	const src = ['5 km', '---', '9.8 m/s^2'].join('\n');
	const blocks = parseDocument(src);
	assertEq(blocks.length, 2);
	assertEq(blocks[0]!.startLine, 0);
	assertEq(blocks[0]!.factors.length, 1);
	assertEq(blocks[0]!.factors[0]!.sourceLine, 0);
	assertEq(blocks[1]!.startLine, 2);
	assertEq(blocks[1]!.factors.length, 1);
	// sourceLine is absolute — line 2 of the full doc (0-based).
	assertEq(blocks[1]!.factors[0]!.sourceLine, 2);
});

test('parseDocument: split on 2+ blank lines', () => {
	const src = ['5 km', '', '', '9.8 m/s^2'].join('\n');
	const blocks = parseDocument(src);
	assertEq(blocks.length, 2);
	assertEq(blocks[0]!.factors[0]!.sourceLine, 0);
	assertEq(blocks[1]!.startLine, 3);
	assertEq(blocks[1]!.factors[0]!.sourceLine, 3);
});

test('parseDocument: single blank line does NOT split', () => {
	const src = ['5 km', '', '9.8 m/s^2'].join('\n');
	const blocks = parseDocument(src);
	assertEq(blocks.length, 1);
	assertEq(blocks[0]!.factors.length, 2);
});

test('parseDocument: empty blocks between separators are skipped', () => {
	const src = ['---', '5 km', '---', '---', '9.8 m/s^2', '---'].join('\n');
	const blocks = parseDocument(src);
	assertEq(blocks.length, 2);
	assertEq(blocks[0]!.factors[0]!.sourceLine, 1);
	assertEq(blocks[1]!.factors[0]!.sourceLine, 4);
});

test('parseDocument: "----abc" is NOT a separator', () => {
	// Trimmed line must be all dashes to count as a separator. "----abc" isn't.
	const src = ['5 km', '----abc', '9.8 m/s^2'].join('\n');
	const blocks = parseDocument(src);
	// The stray text produces a parse error, but the block is not split.
	assertEq(blocks.length, 1);
	assertEq(blocks[0]!.factors.length, 2);
	assertEq(blocks[0]!.errors.length, 1);
	assertEq(blocks[0]!.errors[0]!.line, 2);
});

test('parseDocument: exactly three dashes counts, two does not', () => {
	const srcThree = ['5 km', '---', '9.8 m/s^2'].join('\n');
	const srcTwo = ['5 km', '--', '9.8 m/s^2'].join('\n');
	assertEq(parseDocument(srcThree).length, 2);
	// "--" is a parse error, but not a separator.
	const blocks = parseDocument(srcTwo);
	assertEq(blocks.length, 1);
	assertEq(blocks[0]!.errors.length, 1);
});

test('parseDocument: labels and resultLabel stay per-block', () => {
	const src = [
		'# surface area',
		'`4*pi*6.4^2` m^2',
		'# final',
		'---',
		'# speed of light',
		'3*10^8 m/s',
	].join('\n');
	const blocks = parseDocument(src);
	assertEq(blocks.length, 2);
	assertEq(blocks[0]!.factors[0]!.label, 'surface area');
	assertEq(blocks[0]!.resultLabel, 'final');
	assertEq(blocks[1]!.factors[0]!.label, 'speed of light');
	assertEq(blocks[1]!.resultLabel, undefined);
});

// ---------- flipLine ----------

test('flipLine: bare quantity → fraction with 1 numerator', () => {
	assertEq(flipLine('5 km'), '1 / 5 km');
});

test('flipLine: bare-1 fraction collapses', () => {
	assertEq(flipLine('1 / 5 km'), '5 km');
});

test('flipLine: fraction swaps numerator and denominator', () => {
	assertEq(flipLine('1.609 km / 1 mi'), '1 mi / 1.609 km');
});

// ---------- format ----------

test('formatResultValue: comfortable range stays decimal', () => {
	assertEq(formatResultValue(0.001389), '0.00139');
	assertEq(formatResultValue(9.8), '9.8');
	assertEq(formatResultValue(1234), '1230'); // rounded to 3 sig figs
});

test('formatResultValue: large magnitude → scientific', () => {
	assertEq(formatResultValue(3e8), '3 × 10⁸');
	assertEq(formatResultValue(6.022e23), '6.02 × 10²³');
});

test('formatResultValue: small magnitude → scientific', () => {
	assertEq(formatResultValue(9.11e-31), '9.11 × 10⁻³¹');
});

test('prettyPrintExpression: pi, exponents, multiplication', () => {
	assertEq(prettyPrintExpression('4*pi*6.4^2'), '4·π·6.4²');
	assertEq(prettyPrintExpression('(3*10^8)^2'), '(3 × 10⁸)²');
});

// ---------- copy-card serializers ----------

test('serializeResultValue: comfortable range → plain decimal', () => {
	assertEq(serializeResultValue(0.001389), '0.00139');
	assertEq(serializeResultValue(13.4083), '13.4');
	assertEq(serializeResultValue(9.8), '9.8');
});

test('serializeResultValue: large/small → parseable scientific', () => {
	// Uses `*10^` instead of Unicode superscript so the emitted text
	// round-trips through parseBlock.
	assertEq(serializeResultValue(3e8), '3*10^8');
	assertEq(serializeResultValue(6.022e23), '6.02*10^23');
	assertEq(serializeResultValue(9.11e-31), '9.11*10^-31');
});

test('serializeResultValue: 0 and NaN', () => {
	assertEq(serializeResultValue(0), '0');
	assertEq(serializeResultValue(NaN), 'NaN');
});

test('serializeUnits: positives only', () => {
	assertEq(serializeUnits([{ symbol: 'kg', exponent: 1 }]), 'kg');
	assertEq(
		serializeUnits([
			{ symbol: 'kg', exponent: 1 },
			{ symbol: 'm', exponent: 2 },
		]),
		'kg*m^2'
	);
});

test('serializeUnits: mixed positives and negatives → top/bottom form', () => {
	assertEq(
		serializeUnits([
			{ symbol: 'kg', exponent: 1 },
			{ symbol: 'm', exponent: 1 },
			{ symbol: 's', exponent: -2 },
		]),
		'kg*m/s^2'
	);
	assertEq(
		serializeUnits([
			{ symbol: 'm', exponent: 1 },
			{ symbol: 's', exponent: -1 },
		]),
		'm/s'
	);
});

test('serializeUnits: negatives only → signed exponents', () => {
	// A bare leading `/` is not a valid unit expression, so fall back
	// to signed exponents in this case.
	assertEq(serializeUnits([{ symbol: 's', exponent: -1 }]), 's^-1');
	assertEq(
		serializeUnits([
			{ symbol: 'Hz', exponent: -2 },
		]),
		'Hz^-2'
	);
});

test('serializeUnits: dimensionless → empty string', () => {
	assertEq(serializeUnits([]), '');
});

test('serializeResultAsFactorLine: value + units composed with a space', () => {
	assertEq(
		serializeResultAsFactorLine(13.4083, [
			{ symbol: 'm', exponent: 1 },
			{ symbol: 's', exponent: -1 },
		]),
		'13.4 m/s'
	);
	// Dimensionless result: no unit portion.
	assertEq(serializeResultAsFactorLine(0.5, []), '0.5');
});

test('copy snippet round-trips through parseBlock', () => {
	// Build a realistic snippet the copy button would insert, then parse
	// it to confirm the factor's value and residual units match the
	// original result. This is the end-to-end guarantee that copying a
	// result card and pasting it in as a factor behaves correctly.
	const snippet = serializeResultAsFactorLine(13.4083, [
		{ symbol: 'm', exponent: 1 },
		{ symbol: 's', exponent: -1 },
	]);
	const parsed = parseBlock(snippet);
	assertEq(parsed.errors.length, 0);
	assertEq(parsed.factors.length, 1);
	const f = parsed.factors[0]!;
	assertClose(f.numerator.value, 13.4);
	assertEq(f.numerator.units as UnitTerm[], [
		{ symbol: 'm', exponent: 1 },
		{ symbol: 's', exponent: -1 },
	]);
});

test('copy snippet round-trip: scientific-notation result', () => {
	const snippet = serializeResultAsFactorLine(3e8, [
		{ symbol: 'm', exponent: 1 },
		{ symbol: 's', exponent: -1 },
	]);
	// "3*10^8 m/s" — the `*10^` form is what the parser expects.
	assertEq(snippet, '3*10^8 m/s');
	const parsed = parseBlock(snippet);
	assertEq(parsed.errors.length, 0);
	assertEq(parsed.factors.length, 1);
	assertClose(parsed.factors[0]!.numerator.value, 3e8);
});

test('copy snippet round-trip: negatives-only result', () => {
	// 60 Hz as 1/s → factor line "60 s^-1"
	const snippet = serializeResultAsFactorLine(60, [
		{ symbol: 's', exponent: -1 },
	]);
	assertEq(snippet, '60 s^-1');
	const parsed = parseBlock(snippet);
	assertEq(parsed.errors.length, 0);
	assertEq(parsed.factors.length, 1);
	const f = parsed.factors[0]!;
	assertClose(f.numerator.value, 60);
	assertEq(f.numerator.units as UnitTerm[], [
		{ symbol: 's', exponent: -1 },
	]);
});

// ---------- library ----------

test('library: addEntry prepends, duplicates allowed', () => {
	let lib: LibraryData = emptyLibrary();
	lib = addEntry(lib, { label: 'mile to meter', source: '1609 m / 1 mi' });
	lib = addEntry(lib, { label: 'hr to sec', source: '3600 s / 1 hr' });
	assertEq(lib.entries.length, 2);
	assertEq(lib.entries[0]!.label, 'hr to sec');
	assertEq(lib.entries[1]!.label, 'mile to meter');

	// Add the same entry again — current policy is to keep the duplicate
	// (user deletes what they don't want; silent deduping hides clicks).
	lib = addEntry(lib, { label: 'hr to sec', source: '3600 s / 1 hr' });
	assertEq(lib.entries.length, 3);
});

test('library: addEntry trims label and source', () => {
	let lib: LibraryData = emptyLibrary();
	lib = addEntry(lib, { label: '  mi to m  ', source: '  1609 m / 1 mi  ' });
	assertEq(lib.entries[0]!.label, 'mi to m');
	assertEq(lib.entries[0]!.source, '1609 m / 1 mi');
});

test('library: hasEntry matches exact (label, source) after trim', () => {
	let lib: LibraryData = emptyLibrary();
	lib = addEntry(lib, { label: 'mi to m', source: '1609 m / 1 mi' });
	assertEq(hasEntry(lib, 'mi to m', '1609 m / 1 mi'), true);
	// Trims input as well.
	assertEq(hasEntry(lib, '  mi to m  ', '1609 m / 1 mi'), true);
	// Wrong source → no match, even with matching label.
	assertEq(hasEntry(lib, 'mi to m', '1.609 km / 1 mi'), false);
	// Wrong label → no match.
	assertEq(hasEntry(lib, 'miles to meters', '1609 m / 1 mi'), false);
});

test('library: removeEntry deletes by index, ignores out-of-range', () => {
	let lib: LibraryData = emptyLibrary();
	lib = addEntry(lib, { label: 'a', source: '1' });
	lib = addEntry(lib, { label: 'b', source: '2' });
	lib = addEntry(lib, { label: 'c', source: '3' });
	// Most-recent-first, so entries = [c, b, a]
	lib = removeEntry(lib, 1);
	assertEq(lib.entries.map((e) => e.label), ['c', 'a']);
	// Out-of-range is a no-op.
	lib = removeEntry(lib, 42);
	assertEq(lib.entries.length, 2);
	lib = removeEntry(lib, -1);
	assertEq(lib.entries.length, 2);
});

test('library: removeMatching removes first (label, source) match', () => {
	let lib: LibraryData = emptyLibrary();
	lib = addEntry(lib, { label: 'x', source: 'a' });
	lib = addEntry(lib, { label: 'x', source: 'b' });
	lib = addEntry(lib, { label: 'x', source: 'a' });
	// entries = [x/a, x/b, x/a]
	lib = removeMatching(lib, 'x', 'a');
	// First match removed → [x/b, x/a]
	assertEq(lib.entries.map((e) => e.source), ['b', 'a']);
	// No match → library unchanged.
	lib = removeMatching(lib, 'y', 'z');
	assertEq(lib.entries.length, 2);
});

test('library: exportLibrary/importLibrary round-trips', () => {
	let lib: LibraryData = emptyLibrary();
	lib = addEntry(lib, { label: 'mi to m', source: '1609 m / 1 mi' });
	lib = addEntry(lib, { label: 'hr to s', source: '3600 s / 1 hr' });

	const json = exportLibrary(lib);
	// Importing into an empty library should reproduce the original.
	const { library: restored, added, skipped } = importLibrary(
		emptyLibrary(),
		json
	);
	assertEq(added, 2);
	assertEq(skipped, 0);
	assertEq(restored.entries, lib.entries);
});

test('library: importLibrary merges, skipping duplicates by (label, source)', () => {
	let existing: LibraryData = emptyLibrary();
	existing = addEntry(existing, { label: 'mi to m', source: '1609 m / 1 mi' });
	existing = addEntry(existing, { label: 'hr to s', source: '3600 s / 1 hr' });

	// Incoming file has one duplicate of the existing library plus two new
	// entries.
	const incoming: LibraryData = {
		version: 1,
		entries: [
			{ label: 'kg to g', source: '1000 g / 1 kg' },
			{ label: 'hr to s', source: '3600 s / 1 hr' }, // duplicate
			{ label: 'L to m^3', source: '0.001 m^3 / 1 L' },
		],
	};
	const json = exportLibrary(incoming);

	const { library: merged, added, skipped } = importLibrary(existing, json);
	assertEq(added, 2);
	assertEq(skipped, 1);
	// New entries sit on top, in their incoming order, then the existing
	// entries preserve their order beneath.
	assertEq(merged.entries.map((e) => e.label), [
		'kg to g',
		'L to m^3',
		'hr to s',
		'mi to m',
	]);
});

test('library: importLibrary throws on bad JSON', () => {
	let threw = false;
	try {
		importLibrary(emptyLibrary(), '{ not valid json');
	} catch {
		threw = true;
	}
	assertEq(threw, true);
});

test('library: importLibrary throws on wrong schema', () => {
	// Missing version.
	let threw = false;
	try {
		importLibrary(emptyLibrary(), '{"entries":[]}');
	} catch {
		threw = true;
	}
	assertEq(threw, true);

	// Unknown version.
	threw = false;
	try {
		importLibrary(emptyLibrary(), '{"version":99,"entries":[]}');
	} catch {
		threw = true;
	}
	assertEq(threw, true);

	// Entry missing required fields.
	threw = false;
	try {
		importLibrary(emptyLibrary(), '{"version":1,"entries":[{"label":"x"}]}');
	} catch {
		threw = true;
	}
	assertEq(threw, true);
});

test('library: encodeLibraryForUrl is compact (no indentation)', () => {
	const lib: LibraryData = addEntry(emptyLibrary(), {
		label: 'mile to meter',
		source: '1609 meters / 1 mile',
	});
	const encoded = encodeLibraryForUrl(lib);
	// Compact means no newlines and no runs of 2+ spaces from indentation.
	assertEq(encoded.includes('\n'), false, 'should have no newlines');
	assertEq(encoded.includes('  '), false, 'should have no double spaces');
	// It's still valid JSON describing the same library.
	const parsed: unknown = JSON.parse(encoded);
	assertEq(parsed, lib);
});

test('library: encode → decode round-trips a non-trivial library', () => {
	const lib = addEntry(
		addEntry(emptyLibrary(), { label: 'second to hour', source: '1 hr / 3600 s' }),
		{ label: 'mile to meter', source: '1609 meters / 1 mile' }
	);
	const encoded = encodeLibraryForUrl(lib);
	const decoded = decodeLibraryFromUrl(encoded);
	assertEq(decoded, lib);
});

test('library: decodeLibraryFromUrl returns null on malformed JSON', () => {
	assertEq(decodeLibraryFromUrl('{not json'), null);
	// Valid JSON but wrong shape.
	assertEq(decodeLibraryFromUrl('[1,2,3]'), null);
	// Missing version.
	assertEq(decodeLibraryFromUrl('{"entries":[]}'), null);
	// Unknown version.
	assertEq(decodeLibraryFromUrl('{"version":99,"entries":[]}'), null);
	// Empty string — JSON.parse throws, caller gets null.
	assertEq(decodeLibraryFromUrl(''), null);
});

test('library: decodeLibraryFromUrl accepts an empty library', () => {
	const empty = emptyLibrary();
	const encoded = encodeLibraryForUrl(empty);
	const decoded = decodeLibraryFromUrl(encoded);
	assertEq(decoded, empty);
});

// ---------- recents ----------

test('recents: addRecent prepends new URLs newest-first', () => {
	let r: RecentsData = emptyRecents();
	r = addRecent(r, '/?doc#a', 100);
	r = addRecent(r, '/?doc#b', 200);
	r = addRecent(r, '/?doc#c', 300);
	assertEq(r.entries.map((e) => e.url), ['/?doc#c', '/?doc#b', '/?doc#a']);
	assertEq(r.entries.map((e) => e.savedAt), [300, 200, 100]);
});

test('recents: addRecent dedups by exact URL and refreshes timestamp', () => {
	let r: RecentsData = emptyRecents();
	r = addRecent(r, '/?doc#a', 100);
	r = addRecent(r, '/?doc#b', 200);
	// Revisit A at a later time — A should move to the top with the new
	// timestamp and there should still be only two entries.
	r = addRecent(r, '/?doc#a', 300);
	assertEq(r.entries.length, 2);
	assertEq(r.entries.map((e) => e.url), ['/?doc#a', '/?doc#b']);
	assertEq(r.entries[0]!.savedAt, 300);
});

test('recents: addRecent enforces MAX_RECENTS cap, oldest evicted', () => {
	let r: RecentsData = emptyRecents();
	for (let i = 0; i < MAX_RECENTS + 5; i++) {
		r = addRecent(r, `/?doc#${i}`, i);
	}
	assertEq(r.entries.length, MAX_RECENTS);
	// Newest-first: the last push (#24) is on top; the #0..#4 batch was evicted.
	assertEq(r.entries[0]!.url, `/?doc#${MAX_RECENTS + 4}`);
	assertEq(
		r.entries[r.entries.length - 1]!.url,
		`/?doc#${MAX_RECENTS + 5 - MAX_RECENTS}` // i.e. the oldest surviving
	);
});

test('recents: addRecent ignores empty URLs', () => {
	let r: RecentsData = emptyRecents();
	r = addRecent(r, '', 100);
	r = addRecent(r, '   ', 200);
	assertEq(r.entries.length, 0);
});

test('recents: labelForUrl uses the first "# label" line from the source', () => {
	// Hash carries the source; first # line wins even if non-label text appears above.
	const src = encodeURIComponent('# mile-to-meter conversion\n30 mile/hr');
	assertEq(labelForUrl(`/#${src}`), 'mile-to-meter conversion');
});

test('recents: labelForUrl falls back to the first non-empty source line', () => {
	const src = encodeURIComponent('\n\n30 mile/hr\n1609 m / 1 mi');
	assertEq(labelForUrl(`/#${src}`), '30 mile/hr');
});

test('recents: labelForUrl skips bare `#` with no text', () => {
	const src = encodeURIComponent('#\n30 mile/hr');
	assertEq(labelForUrl(`/#${src}`), '30 mile/hr');
});

test('recents: labelForUrl falls back to library-size hint when source is empty', () => {
	const lib: LibraryData = addEntry(
		addEntry(emptyLibrary(), { label: 'hr to s', source: '3600 s / 1 hr' }),
		{ label: 'mi to m', source: '1609 m / 1 mi' }
	);
	const libEncoded = encodeURIComponent(encodeLibraryForUrl(lib));
	assertEq(labelForUrl(`/?lib=${libEncoded}`), '2 factors');

	const oneLib: LibraryData = addEntry(emptyLibrary(), {
		label: 'hr to s',
		source: '3600 s / 1 hr',
	});
	const oneEncoded = encodeURIComponent(encodeLibraryForUrl(oneLib));
	assertEq(labelForUrl(`/?lib=${oneEncoded}`), '1 factor');
});

test('recents: labelForUrl handles the empty-calculator sentinel', () => {
	assertEq(labelForUrl('/?doc'), '(empty calculator)');
	assertEq(labelForUrl('/'), '(empty calculator)');
});

test('recents: labelForUrl returns "(invalid URL)" on malformed input', () => {
	// `new URL` with the fake base rejects truly broken inputs.
	assertEq(labelForUrl('http://['), '(invalid URL)');
});

test('recents: labelForUrl truncates very long labels', () => {
	const long = 'a'.repeat(120);
	const src = encodeURIComponent(`# ${long}`);
	const out = labelForUrl(`/#${src}`);
	// Truncate helper caps at 50 chars including the ellipsis.
	assertEq(out.length <= 50, true, `expected <=50 chars, got ${out.length}`);
	assertEq(out.endsWith('…'), true);
});

test('recents: relativeTime thresholds', () => {
	const now = 1_700_000_000_000;
	assertEq(relativeTime(now - 3_000, now), 'just now');
	assertEq(relativeTime(now - 30_000, now), '30 seconds ago');
	assertEq(relativeTime(now - 60_000, now), '1 minute ago');
	assertEq(relativeTime(now - 5 * 60_000, now), '5 minutes ago');
	assertEq(relativeTime(now - 60 * 60_000, now), '1 hour ago');
	assertEq(relativeTime(now - 3 * 60 * 60_000, now), '3 hours ago');
	assertEq(relativeTime(now - 24 * 60 * 60_000, now), 'yesterday');
	assertEq(relativeTime(now - 3 * 24 * 60 * 60_000, now), '3 days ago');
	// Future timestamps clamp to "just now" (never goes negative).
	assertEq(relativeTime(now + 10_000, now), 'just now');
});

// ---------- compress ----------

test('compress: base64url round-trips arbitrary bytes', () => {
	const input = new Uint8Array([0, 1, 127, 128, 254, 255, 42]);
	const encoded = toBase64url(input);
	// base64url uses only [-_A-Za-z0-9], no + or / or =
	assertEq(/^[A-Za-z0-9_-]+$/.test(encoded), true, 'should be url-safe chars');
	const decoded = fromBase64url(encoded);
	assertEq(decoded !== null, true, 'should decode');
	assertEq(Array.from(decoded!), Array.from(input));
});

test('compress: fromBase64url returns null on invalid chars', () => {
	assertEq(fromBase64url('!!!'), null);
});

test('compress: encodeState/decodeState round-trips source-only', () => {
	const source = '30 mile/hr\n1609 m / 1 mi';
	const lib = emptyLibrary();
	const encoded = encodeState(source, lib);
	assertEq(encoded !== null, true, 'should encode');
	const decoded = decodeState(encoded!);
	assertEq(decoded !== null, true, 'should decode');
	assertEq(decoded!.source, source);
	assertEq(decoded!.library.entries.length, 0);
});

test('compress: encodeState/decodeState round-trips library-only', () => {
	const source = '';
	const lib = addEntry(
		addEntry(emptyLibrary(), { label: 'hr to s', source: '3600 s / 1 hr' }),
		{ label: 'mi to m', source: '1609 m / 1 mi' }
	);
	const encoded = encodeState(source, lib);
	assertEq(encoded !== null, true);
	const decoded = decodeState(encoded!);
	assertEq(decoded !== null, true);
	assertEq(decoded!.source, '');
	assertEq(decoded!.library.entries.length, 2);
	assertEq(decoded!.library.entries[0]!.label, 'mi to m');
});

test('compress: encodeState/decodeState round-trips source + library', () => {
	const source = '# speed\n30 mile/hr\n1609 m / 1 mi\n1 hr / 3600 s';
	const lib = addEntry(
		addEntry(emptyLibrary(), { label: 'hr to s', source: '3600 s / 1 hr' }),
		{ label: 'mi to m', source: '1609 m / 1 mi' }
	);
	const encoded = encodeState(source, lib);
	assertEq(encoded !== null, true);
	const decoded = decodeState(encoded!);
	assertEq(decoded !== null, true);
	assertEq(decoded!.source, source);
	assertEq(decoded!.library.entries.length, 2);
});

test('compress: encodeState returns null for empty state', () => {
	assertEq(encodeState('', emptyLibrary()), null);
});

test('compress: decodeState returns null on garbage input', () => {
	assertEq(decodeState('not-valid-compressed-data'), null);
	assertEq(decodeState(''), null);
});

test('compress: compressed URL is shorter than legacy format', () => {
	// Build a realistic payload and compare compressed vs legacy sizes.
	const source = Array.from({ length: 15 }, (_, i) =>
		`# factor ${i}\n${1000 + i} meters / 1 mile`
	).join('\n');
	const lib: LibraryData = {
		version: 1,
		entries: Array.from({ length: 10 }, (_, i) => ({
			label: `conversion ${i}`,
			source: `${1000 + i} meters / 1 mile`,
		})),
	};

	const compressed = encodeState(source, lib);
	assertEq(compressed !== null, true);

	// Legacy format size: ?lib= + percent-encoded JSON + # + percent-encoded source
	const legacyLib = '?lib=' + encodeURIComponent(encodeLibraryForUrl(lib));
	const legacyHash = '#' + encodeURIComponent(source);
	const legacyLen = legacyLib.length + legacyHash.length;

	const compressedLen = ('?d=' + compressed!).length;

	// Compressed should be meaningfully shorter. We expect roughly 3-4x
	// improvement; assert at least 2x to avoid test brittleness.
	assertEq(
		compressedLen < legacyLen / 2,
		true,
		`compressed ${compressedLen} should be <50% of legacy ${legacyLen}`
	);
});

test('compress: labelForUrl works on compressed ?d= URLs', () => {
	const source = '# kinematics homework\n30 mile/hr';
	const lib = emptyLibrary();
	const encoded = encodeState(source, lib);
	const url = `/?d=${encoded}`;
	assertEq(labelForUrl(url), 'kinematics homework');
});

test('compress: labelForUrl still works on legacy ?lib=/#source URLs', () => {
	// Ensure old recents entries still label correctly.
	const src = encodeURIComponent('# old format test\n5 km');
	assertEq(labelForUrl(`/#${src}`), 'old format test');
});

// ---------- sigFigs ----------

test('formatResultValue: custom sigFigs rounds correctly', () => {
	assertEq(formatResultValue(1234, 1), '1000');
	assertEq(formatResultValue(1234, 2), '1200');
	assertEq(formatResultValue(1234, 4), '1234');
	assertEq(formatResultValue(1234, 5), '1234');
	assertEq(formatResultValue(0.001389, 2), '0.0014');
});

test('formatResultValue: sigFigs in scientific notation', () => {
	assertEq(formatResultValue(6.022e23, 4), '6.022 × 10²³');
	assertEq(formatResultValue(6.022e23, 2), '6 × 10²³');
});

test('serializeResultValue: custom sigFigs', () => {
	assertEq(serializeResultValue(6.022e23, 4), '6.022*10^23');
	assertEq(serializeResultValue(1234, 2), '1200');
});

test('compress: encodeState/decodeState round-trips sigFigs', () => {
	const source = '5 km';
	const lib = emptyLibrary();
	const encoded = encodeState(source, lib, 5);
	assertEq(encoded !== null, true);
	const decoded = decodeState(encoded!);
	assertEq(decoded !== null, true);
	assertEq(decoded!.source, source);
	assertEq(decoded!.sigFigs, 5);
});

test('compress: default sigFigs omitted from payload (backward compat)', () => {
	const source = '5 km';
	const lib = emptyLibrary();
	// Default sigFigs should produce same encoding as before.
	const withDefault = encodeState(source, lib, DEFAULT_SIG_FIGS);
	const withoutArg = encodeState(source, lib);
	assertEq(withDefault, withoutArg);
});

test('compress: old URLs without options segment get default sigFigs', () => {
	// Encode without sigFigs option (simulates pre-sigFigs URL)
	const source = '10 m/s';
	const lib = emptyLibrary();
	const encoded = encodeState(source, lib);
	const decoded = decodeState(encoded!);
	assertEq(decoded!.sigFigs, DEFAULT_SIG_FIGS);
});

// ---------- expression evaluator ----------

test('evaluateExpression: arithmetic precedence', () => {
	assertClose(evaluateExpression('2 + 3 * 4')!, 14);
	assertClose(evaluateExpression('2^3^2')!, 512); // right-associative
	assertClose(evaluateExpression('-(2+3)')!, -5);
	assertClose(evaluateExpression('pi')!, Math.PI);
});

test('evaluateExpression: malformed returns null', () => {
	assertEq(evaluateExpression('2 +'), null);
	assertEq(evaluateExpression('unknown_ident'), null);
	assertEq(evaluateExpression(''), null);
});

// ---------- diagnostics ----------

/**
 * Exact student-facing text for each diagnostic.
 *
 * The corpus fixture deliberately pins only the stable `code`, so that
 * rewording a message doesn't move 50 snapshot entries and train
 * everyone to rubber-stamp the diff. That leaves the prose untested —
 * which is the point of this table. Wording is the deliverable here, so
 * it gets written out and reviewed on purpose.
 */
interface DiagnosticCase {
	source: string;
	code: DiagnosticCode;
	/** Substrings the message must contain, in no particular order. */
	says: string[];
	/** Expected one-click fix, or null when none should be offered. */
	fix: string | null;
}

const DIAGNOSTIC_CASES: DiagnosticCase[] = [
	// Most of what this table used to cover now simply parses — that was
	// the point of the grammar change. What remains is the set of things
	// that are still, deliberately, errors.
	{
		source: '1,609 meters',
		code: 'comma-in-number',
		says: ['thousands separators', '"1609"', 'never guesses'],
		fix: '1609 meters',
	},
	{
		// Bare units stay errors on purpose: otherwise a stray note
		// ("answer", "speed") becomes a silent 1-of-that-unit card.
		source: 'mile',
		code: 'missing-value',
		says: ['unit with no number', '"1 mile"'],
		fix: '1 mile',
	},
	{
		source: 'answer',
		code: 'missing-value',
		says: ['"1 answer"'],
		fix: '1 answer',
	},
	{
		// No operator joining them, so this must not become unit "kgm".
		source: '5 kg m',
		code: 'bad-unit-expression',
		says: ["isn't a unit Unitor can read"],
		fix: null,
	},
	{
		// A value may not *start* with a constant name, since a leading
		// letter reads as a unit. Parentheses are the fix now that
		// backticks are deprecated.
		source: 'pi m^2',
		code: 'value-needs-grouping',
		says: ['parentheses', '"(pi) m^2"'],
		fix: '(pi) m^2',
	},
	{
		source: '\u22120.2 m/s',
		code: 'non-ascii-character',
		says: ['U+2212', 'typographic minus', 'pasting'],
		fix: '-0.2 m/s',
	},
	{
		source: '5 m\u00b2',
		code: 'non-ascii-character',
		says: ['U+00B2', 'superscript 2'],
		fix: '5 m^2',
	},
	{
		source: '\u00bd m',
		code: 'non-ascii-character',
		says: ['U+00BD', 'one-half'],
		fix: '0.5 m',
	},
	{
		// The middle dot becomes "*", and "2*5 m" now parses on its own —
		// before the grammar change this needed backticks as well.
		source: '2\u00b75 m',
		code: 'non-ascii-character',
		says: ['U+00B7', 'middle dot'],
		fix: '2*5 m',
	},
	{
		source: '\u0661\u0662 m',
		code: 'non-ascii-character',
		says: ['U+0661'],
		fix: null,
	},
	{
		source: '+ 10 mi / hr',
		code: 'addition-not-supported',
		says: ['chains multiply', "isn't supported yet"],
		fix: null,
	},
	{
		// Reserved so subtraction can't silently become multiplication
		// by a negative. "-5 m" with no space is still a value.
		source: '- 10 mi/hr',
		code: 'addition-not-supported',
		says: ['chains multiply'],
		fix: null,
	},
	{
		source: '5 m / 2 s / 3 kg',
		code: 'too-many-divisions',
		says: ['separate cards'],
		fix: null,
	},
	{
		source: '`4*pi m^2',
		code: 'unclosed-backtick',
		says: ['no closing'],
		fix: null,
	},
	{
		source: '5 m^',
		code: 'bad-unit-expression',
		says: ["isn't a unit Unitor can read"],
		fix: null,
	},
	{
		source: 'hello world',
		code: 'not-a-quantity',
		says: ["isn't a quantity", '"5 km"'],
		fix: null,
	},
];

test(`diagnostics: code, wording and suggested fix (${DIAGNOSTIC_CASES.length} cases)`, () => {
	for (const c of DIAGNOSTIC_CASES) {
		const errors = parseBlock(c.source).errors;
		if (errors.length !== 1) {
			fail(`${JSON.stringify(c.source)}: expected 1 error, got ${errors.length}`);
			continue;
		}
		const err = errors[0]!;
		if (err.code !== c.code) {
			fail(`${JSON.stringify(c.source)}: code ${err.code}, expected ${c.code}\n      message: ${err.message}`);
			continue;
		}
		for (const fragment of c.says) {
			if (!err.message.includes(fragment)) {
				fail(`${JSON.stringify(c.source)}: message missing ${JSON.stringify(fragment)}\n      message: ${err.message}`);
			}
		}
		const actualFix = err.suggestion ?? null;
		if (actualFix !== c.fix) {
			fail(`${JSON.stringify(c.source)}: fix ${JSON.stringify(actualFix)}, expected ${JSON.stringify(c.fix)}`);
		}
	}
});

test('diagnostics: every suggested fix actually parses', () => {
	// A suggestion that doesn't parse is worse than no suggestion — the
	// student clicks it, the error stays, and they learn the tool is
	// unreliable. This is the invariant that matters most here.
	for (const c of DIAGNOSTIC_CASES) {
		if (c.fix === null) continue;
		const parsed = parseBlock(c.fix);
		if (parsed.errors.length > 0) {
			fail(`fix for ${JSON.stringify(c.source)} does not parse: ${JSON.stringify(c.fix)} -> ${parsed.errors[0]!.message}`);
		}
		if (parsed.factors.length !== 1) {
			fail(`fix for ${JSON.stringify(c.source)} produced ${parsed.factors.length} factors, expected 1`);
		}
	}
});

/**
 * Malformed inputs beyond the hand-written cases above.
 *
 * The invariant these enforce is the one that actually matters to a
 * student: *applying a suggested fix must resolve the error*. The
 * hand-picked table missed a whole class of inputs where the fix
 * produced a second, unrelated error — every "X/ unit" shape — so this
 * sweep exists to catch by construction what case-by-case review
 * didn't.
 */
const FIX_SWEEP: string[] = [
	// stray space on one side of a unit-level slash
	'10 m/ s', '10 m /s', '100 km/ hr', '5 kg*m/ s^2', '3*10^8 m/ s',
	'9.8 m/ s^2', '0.5 kg*m^2/ s^2', 'm/ s', '10/ s', '1 J/ 1 kg',
	// missing space on one side of a line-level slash
	'1 hr /60 min', '1 hr/ 60 min', '1609 meters /1 mile', '5 km/ 2 s',
	// number shapes
	'5km', '.2 m/s', '-.5 m', '2. m', '1,609 meters', '12,000 km',
	'.5e2 m', '0.5km', '60s',
	// missing values
	'mile', '/ 5 km', '60 mi / hr', 'km / hr', '5 m / s',
	// pasted characters
	'\u22120.2 m/s', '5 m\u00b2', '\u00bd m', '2\u00b75 m', '3\u00d710 m',
	'5\u00a0km', '9.8 m/s\u00b2',
	// arithmetic without backticks
	'4*pi*6.4^2 m^2', '(4/3)*pi*6.4^3 m^3', '2^3 m', '1/2 m',
];

test(`diagnostics: every offered fix resolves the error (${FIX_SWEEP.length} inputs)`, () => {
	for (const source of FIX_SWEEP) {
		const errors = parseBlock(source).errors;
		if (errors.length === 0) continue; // already valid — fine
		const suggestion = errors[0]!.suggestion;
		if (suggestion === undefined) continue; // no fix offered — also fine
		const after = parseBlock(suggestion);
		if (after.errors.length > 0) {
			fail(
				`${JSON.stringify(source)} -> ${JSON.stringify(suggestion)} still fails:\n      ${after.errors[0]!.message}`
			);
		} else if (after.factors.length !== 1) {
			fail(
				`${JSON.stringify(source)} -> ${JSON.stringify(suggestion)} gave ${after.factors.length} factors, expected 1`
			);
		}
	}
});

test('diagnostics: a suggestion is never offered unless it parses', () => {
	// The structural guarantee behind the sweep above: parseLine hands
	// the diagnostic layer a canParse oracle, and any suggestion failing
	// it is dropped rather than shown as a button that does nothing.
	for (const source of [...FIX_SWEEP, ...DIAGNOSTIC_CASES.map((c) => c.source)]) {
		for (const err of parseBlock(source).errors) {
			if (err.suggestion === undefined) continue;
			if (parseBlock(err.suggestion).errors.length > 0) {
				fail(`${JSON.stringify(source)}: offered an unparseable fix ${JSON.stringify(err.suggestion)}`);
			}
		}
	}
});

test('diagnostics: valid lines produce no errors', () => {
	// Guard against an over-eager diagnostic firing on good input.
	const valid = [
		'5 km', '9.8 m/s^2', '3*10^8 m/s', '0.5 kg*m^2/s^2', '1.609 km / 1 mi',
		'30 mile/hr', '1609 meters / 1 mile', '1 / 5 km', '`4*pi*6.4^2` m^2',
		'`(3*10^8)^2` m^2/s^2', '-5 m', '1e5 m', '60 s^-1',
		// Accepted since the grammar change — these must never regress
		// back into errors.
		'5km', '60 mi / hr', '1 hr /60 min', '1 hr/ 60 min', '.2 m/s', '-.5 m',
		'.5e2 m', '2. m', '4*pi*6.4^2 m^2', '(4/3)*pi*6.4^3 m^3',
		'4 * pi * 6.4^2 m^2', '1/2 m', '/ 5 km', '100km/hr', '9.8m/s^2',
		'3 * 10 ^ 8 m/s', '10 m/ s',
	];
	for (const source of valid) {
		const parsed = parseBlock(source);
		if (parsed.errors.length > 0) {
			fail(`${JSON.stringify(source)} should parse, got: ${parsed.errors[0]!.message}`);
		}
	}
});

test('diagnostics: error carries position for the editor to use', () => {
	const err = parseBlock('\u00bd m').errors[0]!;
	assertEq(err.line, 1, 'line is 1-based');
	assertEq(err.raw, '\u00bd m', 'raw line preserved');
	assertEq(err.column, 0, 'column points at the offending character');
});

// ---------- paste normalisation ----------

test('normalize: pasted typography becomes parseable ASCII', () => {
	const cases: [string, string][] = [
		['\u22120.2 m/s', '-0.2 m/s'],
		['5 m\u00b2', '5 m^2'],
		['9.8 m/s\u00b2', '9.8 m/s^2'],
		['2\u00b75 m', '2*5 m'],
		['\u00bd m', '0.5 m'],
		['5\u00a0km', '5 km'],
		['3 \u00d7 10\u2078 m/s', '3 * 10^8 m/s'],
		['kg\u00b7m/s\u00b2', 'kg*m/s^2'],
	];
	for (const [input, expected] of cases) {
		assertEq(normalizeSource(input).text, expected, JSON.stringify(input));
	}
});

test('normalize: superscript runs convert as a unit, not per character', () => {
	// "m⁻²" must become "m^-2", never "m^-^2".
	assertEq(normalizeSource('m\u207b\u00b2').text, 'm^-2');
	assertEq(normalizeSource('10\u00b9\u2070').text, '10^10');
});

test('normalize: never leaves the student stuck', () => {
	// The invariant is not "everything parses" — a pasted *unit* like
	// "kg·m/s²" normalises to "kg*m/s^2", which is still correctly an
	// error because bare units aren't quantities. What must hold is that
	// the result either parses or comes with a fix that works. A
	// normalisation whose output is a dead end has done nothing.
	const pasted = [
		'\u22120.2 m/s', '5 m\u00b2', '9.8 m/s\u00b2', '2\u00b75 m', '\u00bd m',
		'5\u00a0km', '3 \u00d7 10\u2078 m/s', 'kg\u00b7m/s\u00b2', '1 hr \u00f7 60 min',
		'\u22125 \u00d7 10\u00b3 J', '1 min \u2044 60 sec',
	];
	for (const input of pasted) {
		const out = normalizeSource(input).text;
		const parsed = parseBlock(out);
		if (parsed.errors.length === 0) continue;
		const suggestion = parsed.errors[0]!.suggestion;
		if (suggestion === undefined) {
			fail(
				`${JSON.stringify(input)} -> ${JSON.stringify(out)} fails with no fix offered: ${parsed.errors[0]!.message}`
			);
		} else if (parseBlock(suggestion).errors.length > 0) {
			fail(`${JSON.stringify(input)} -> ${JSON.stringify(out)} -> fix ${JSON.stringify(suggestion)} still fails`);
		}
	}
});

test('normalize: the textbook round-trip', () => {
	// Paste "3 × 10⁸ m/s" out of a textbook and the card should show
	// "3 × 10⁸" back — normalised on the way in, pretty-printed on the
	// way out.
	const out = normalizeSource('3 \u00d7 10\u2078 m/s').text;
	const factor = parseBlock(out).factors[0]!;
	assertClose(factor.numerator.value, 3e8);
	assertEq(factor.numerator.displayValue, '3 \u00d7 10\u2078');
});

test('normalize: leaves clean input untouched', () => {
	for (const clean of ['5 km', '9.8 m/s^2', '3*10^8 m/s', '`4*pi*6.4^2` m^2', '1 / 5 km']) {
		const result = normalizeSource(clean);
		assertEq(result.text, clean, clean);
		assertEq(result.replaced.length, 0, `${clean} reported changes`);
	}
});

test('normalize: unknown non-ASCII is left for the diagnostics to name', () => {
	// A partial repair that still fails is worse than none — the cause
	// is no longer visible in the student's own text.
	const result = normalizeSource('\u0661\u0662 m');
	assertEq(result.text, '\u0661\u0662 m');
	assertEq(result.replaced.length, 0);
});

test('normalize: describes what it changed', () => {
	assertEq(describeNormalization(normalizeSource('5 km')), null);
	const one = describeNormalization(normalizeSource('\u22120.2 m'));
	assertEq(one, 'Replaced a pasted minus sign.');
});

// ---------- tidy ----------

test('tidy: canonical spacing', () => {
	const cases: [string, string][] = [
		['5km', '5 km'],
		['1 hr/60 min', '1 hr / 60 min'],
		['1 hr /60 min', '1 hr / 60 min'],
		['60 mi / hr', '60 mi/hr'],
		['9.8   m/s^2', '9.8 m/s^2'],
		['/ 5 km', '1 / 5 km'],
		['4 * pi * 6.4^2 m^2', '4*pi*6.4^2 m^2'],
		['3 * 10 ^ 8 m/s', '3*10^8 m/s'],
		['1609meters / 1mile', '1609 meters / 1 mile'],
	];
	for (const [input, expected] of cases) {
		assertEq(tidyLine(input), expected, JSON.stringify(input));
	}
});

test('tidy: never changes what a line means', () => {
	// The reason this is textual rather than parse-and-reserialize: the
	// obvious implementation would turn 3*10^8 into 300000000.
	const lines = [
		'5km', '1 hr/60 min', '60 mi / hr', '3*10^8 m/s', '4*pi*6.4^2 m^2',
		'/ 5 km', '1609meters / 1mile', '`4*pi*6.4^2` m^2', '9.8m/s^2', '1/2 m',
	];
	for (const line of lines) {
		const before = parseBlock(line).factors[0];
		const after = parseBlock(tidyLine(line)).factors[0];
		if (!before || !after) {
			fail(`${JSON.stringify(line)} did not parse before/after tidy`);
			continue;
		}
		assertClose(after.numerator.value, before.numerator.value, 1e-9, `value of ${line}`);
		assertEq(after.numerator.units, before.numerator.units, `units of ${line}`);
		assertEq(
			after.numerator.displayValue,
			before.numerator.displayValue,
			`display form of ${line} must survive tidying`
		);
	}
});

test('tidy: is idempotent', () => {
	for (const line of ['5km', '1 hr/60 min', '60 mi / hr', '/ 5 km', '4 * pi * 6.4^2 m^2']) {
		const once = tidyLine(line);
		assertEq(tidyLine(once), once, `tidy(tidy(${JSON.stringify(line)}))`);
	}
});

test('tidy: leaves broken lines, labels and structure alone', () => {
	// Rewriting a line the student is still fixing would move the error
	// around under them.
	for (const line of ['hello world', 'mile', '# a label', '---', '', '   ', '5 kg m']) {
		assertEq(tidyLine(line), line, JSON.stringify(line));
	}
});

test('tidy: whole document keeps its structure', () => {
	const source = ['#speed', '30 mile/hr', '1609meters / 1mile', '', '---', '5km'].join('\n');
	const expected = ['#speed', '30 mile/hr', '1609 meters / 1 mile', '', '---', '5 km'].join('\n');
	assertEq(tidyDocument(source), expected);
	// Block splitting must survive.
	assertEq(parseDocument(tidyDocument(source)).length, 2);
});

// ---------- corpus regression fixture ----------

/**
 * Report the first place two descriptions diverge. Showing one line
 * rather than the whole description keeps a failure readable when a
 * grammar change moves many entries at once.
 */
function firstDifference(expected: string[], actual: string[]): string {
	const n = Math.max(expected.length, actual.length);
	for (let i = 0; i < n; i++) {
		const e = expected[i];
		const a = actual[i];
		if (e !== a) {
			const show = (v: string | undefined) => (v === undefined ? '(end of output)' : v);
			return `line ${i}:\n        expected: ${show(e)}\n        actual:   ${show(a)}`;
		}
	}
	return '(descriptions are equal — length mismatch only)';
}

function checkCorpusEntry(entry: CorpusEntry): void {
	const expected = CORPUS_SNAPSHOT[entry.id];
	if (expected === undefined) {
		fail(`${entry.id}: no snapshot entry. Run \`npm run test:update-corpus\`.`);
		return;
	}
	const actual = describeDocument(entry.source);
	if (JSON.stringify(expected) === JSON.stringify(actual)) return;

	// A tagged entry moving is the plan working; an untagged one moving
	// is an input whose meaning changed, which the plan says must not
	// happen. Say which, because the two need opposite responses.
	const verdict =
		entry.expectedToChange !== undefined
			? `EXPECTED CHANGE — ${entry.expectedToChange}\n      If this is the intended new behaviour, run \`npm run test:update-corpus\`.`
			: 'UNEXPECTED — this input changed meaning. Not a snapshot to refresh; a regression to fix.';

	fail(
		`${entry.id}\n      source: ${JSON.stringify(entry.source)}\n      from:   ${entry.from}\n      ${verdict}\n      ${firstDifference(expected, actual)}`
	);
}

for (const group of CORPUS_GROUPS) {
	test(`corpus: ${group.label} (${group.entries.length})`, () => {
		for (const entry of group.entries) checkCorpusEntry(entry);
	});
}

test('corpus: ids are unique and snapshot has no orphans', () => {
	const seen = new Set<string>();
	for (const entry of CORPUS) {
		if (seen.has(entry.id)) fail(`duplicate corpus id: ${entry.id}`);
		seen.add(entry.id);
	}
	for (const id of Object.keys(CORPUS_SNAPSHOT)) {
		if (!seen.has(id)) {
			fail(`snapshot has "${id}" but corpus.ts does not. Run \`npm run test:update-corpus\`.`);
		}
	}
});

// ---------- on-card editing ----------

/** Open `line`, type `text`, commit. */
function editCard(source: string, line: number, text: string) {
	const draft = openDraft(source, line);
	if (!draft) throw new Error(`no line ${line}`);
	return commitDraft({ ...draft, text });
}

test('cards: every corpus line survives open-and-commit', () => {
	for (const { source } of CORPUS) {
		for (const line of cardLines(source)) {
			const lines = source.split('\n');
			const typed = (lines[line] ?? '').trim();
			lines[line] = typed;
			assertEq(editCard(source, line, typed).source, lines.join('\n'), source);
		}
	}
});

test('cards: an open card is always drawn, whatever is typed', () => {
	for (const text of ['', ' ', '#', '# note', '---', '5', '5 km /']) {
		const draft = { ...newDraft('5 km\n\n# answer', 1), text };
		assertEq(cardLines(draftPreview(draft)).includes(1), true, text);
	}
});

test('cards: emptying a card never leaves a blank line in the source', () => {
	const draft = openDraft('1 a\n2 b\n3 c', 1);
	assertEq(draft && draftSource({ ...draft, text: '' }), '1 a\n3 c');
});

test('cards: deleting takes the label and keeps the chain whole', () => {
	const labelled = editCard('1 a\n# x\n2 b\n3 c', 2, '');
	assertEq(labelled.source, '1 a\n3 c');
	assertEq(labelled.map(3), 1);
	const spaced = editCard('1 a\n\n2 b\n\n3 c', 2, '');
	assertEq(spaced.source, '1 a\n\n3 c');
	assertEq(spaced.map(4), 2);
});

test('cards: abandoning a new card changes nothing', () => {
	const done = commitDraft(newDraft('# x\n1 a\n2 b', 1));
	assertEq(done.source, '# x\n1 a\n2 b');
	assertEq(done.map(2), 1);
});

test('cards: new cards go before the result label, in the right chain', () => {
	const source = '1 a\n# first\n---\n2 b\n# second';
	assertEq(appendIndex(source), 4);
	assertEq(appendIndex(source, 0), 1);
	assertEq(appendIndex(''), 0);
});

test('cards: a first card and a carried result', () => {
	assertEq(commitDraft({ ...newDraft('', 0), text: '5 km' }).source, '5 km');
	assertEq(startChain('1 a\n', '2 b'), '1 a\n---\n2 b');
});

test('fraction: splitting and rejoining a card keeps its meaning', () => {
	for (const { source } of CORPUS) {
		for (const line of cardLines(source)) {
			const text = source.split('\n')[line] ?? '';
			const { factors } = parseBlock(text);
			const again = parseBlock(joinFields(splitFields(text))).factors;
			assertEq(again.length, factors.length, text);
			assertEq(again[0]?.numerator, factors[0]?.numerator, text);
			assertEq(again[0]?.denominator, factors[0]?.denominator, text);
		}
	}
});

test('fraction: a unit alone underneath means one of it', () => {
	assertEq(joinFields({ top: '1609 meters', bottom: 'mile' }), '1609 meters / 1 mile');
	assertEq(joinFields({ top: '', bottom: '5 km' }), '1 / 5 km');
	assertEq(joinFields({ top: '30 mile/hr', bottom: '' }), '30 mile/hr');
});

test('fraction: a slash before a unit stays on top', () => {
	assertEq(splitFields('30 mile/hr'), { top: '30 mile/hr', bottom: '' });
	assertEq(splitFields('1609 meters / 1'), { top: '1609 meters', bottom: '1' });
	assertEq(splitFields('30 mile/hr / 2 s'), { top: '30 mile/hr', bottom: '2 s' });
});

test('cards: a new row is its own chain, and leaves no trace if abandoned', () => {
	for (const source of ['1 a\n# x', '1 a\n# x\n', '1 a\n# x\n---\n\n---']) {
		const draft = newChainDraft(source);
		assertEq(cardLines(draftPreview(draft)).includes(draft.line), true, source);
		assertEq(commitDraft({ ...draft, text: '2 b' }).source, '1 a\n# x\n---\n2 b');
		assertEq(draftSource(draft), source);
		assertEq(commitDraft(draft).source, source);
	}
	assertEq(commitDraft({ ...newChainDraft(''), text: '2 b' }).source, '2 b');
});

test('cards: deleting a row\'s only card removes the row', () => {
	const doc = '1 a\n---\n# x\n2 b\n# result\n---\n3 c';
	const middle = deleteCard(doc, 3);
	assertEq(middle.source, '1 a\n---\n3 c');
	assertEq(middle.map(6), 2);
	assertEq(deleteCard(doc, 0).source, '# x\n2 b\n# result\n---\n3 c');
	assertEq(deleteCard(doc, 6).source, '1 a\n---\n# x\n2 b\n# result');
	assertEq(deleteCard('1 a\n\n\n2 b', 3).source, '1 a');
	assertEq(deleteCard('# x\n1 a\n# r', 1).source, '');
});

test('cards: deleting any corpus card removes that card and no other', () => {
	for (const { source } of CORPUS) {
		const before = cardLines(source).map((l) => source.split('\n')[l]);
		cardLines(source).forEach((line, i) => {
			const after = deleteCard(source, line).source;
			assertEq(
				cardLines(after).map((l) => after.split('\n')[l]),
				before.filter((_, j) => j !== i),
				source
			);
		});
	}
});

test('labels: set, change and remove, on cards, results and rows', () => {
	const doc = '5 km\n1 hr / 60 min';
	const put = (s: string, kind: 'factor' | 'result' | 'row', line: number, t: string) =>
		setLabel(s, { kind, line }, t);
	assertEq(put(doc, 'factor', 1, ' time ').source, '5 km\n# time\n1 hr / 60 min');
	assertEq(put(doc, 'factor', 1, 'time').map(1), 2);
	assertEq(put(doc, 'result', 1, 'ans').source, `${doc}\n# ans`);
	assertEq(put(doc, 'row', 1, 'Trip').source, `## Trip\n${doc}`);
	assertEq(put(doc, 'row', 1, 'Trip').map(1), 2);
	assertEq(put('#old\n5 km', 'factor', 1, 'new').source, '# new\n5 km');
	assertEq(put('#old\n5 km', 'factor', 1, '').source, '5 km');
	assertEq(put('#old\n5 km', 'factor', 1, '').map(1), 0);
	assertEq(put('5 km\n#r', 'result', 0, '').source, '5 km');
	assertEq(put('##T\n5 km', 'row', 1, '').source, '5 km');
});

test('labels: the row and its first card are labelled separately', () => {
	const both = setLabel('## Trip\n5 km', { kind: 'factor', line: 1 }, 'far').source;
	assertEq(both, '## Trip\n# far\n5 km');
	assertEq(setLabel(both, { kind: 'factor', line: 2 }, '').source, '## Trip\n5 km');
	assertEq(deleteCard('## Trip\n5 km\n1 / 2 s', 1).source, '## Trip\n1 / 2 s');
});

test('labels: a result label works despite blank lines after the row', () => {
	const done = setLabel('5 km\n\n---\n2 s', { kind: 'result', line: 0 }, 'x');
	assertEq(done.source, '5 km\n# x\n---\n2 s');
	assertEq(done.map(3), 3);
	assertEq(getLabel(done.source, { kind: 'result', line: 0 }), 'x');
	assertEq(setLabel('5 km\n', { kind: 'result', line: 0 }, 'x').source, '5 km\n# x');
});

test('labels: a labelled row outlives its last card, but not its label', () => {
	const empty = deleteCard('1 a\n---\n## Trip\n# x\n5 km\n# r\n---\n2 b', 4);
	assertEq(empty.source, '1 a\n---\n## Trip\n---\n2 b');
	assertEq(empty.map(4), 3);
	assertEq(appendIndex(empty.source, 2), 3);
	assertEq(setLabel(empty.source, { kind: 'row', line: 2 }, '').source, '1 a\n---\n2 b');
});

test('labels: labelling anything in the corpus changes nothing else', () => {
	const cardsOf = (s: string) => cardLines(s).map((l) => s.split('\n')[l]);
	for (const { source } of CORPUS) {
		for (const { factors, startLine } of parseDocument(source)) {
			for (const kind of ['factor', 'result', 'row'] as const) {
				const lines = factors.map((f) => f.sourceLine);
				for (const line of kind === 'factor' ? lines : lines.length > 0 ? [startLine] : []) {
					// "#1" must not turn a card's label into the row's.
					for (const text of ['#1 thing', '---', '5 km', '']) {
						const done = setLabel(source, { kind, line }, text);
						const at = { kind, line: done.map(line) };
						assertEq(cardsOf(done.source), cardsOf(source), source);
						assertEq(parseDocument(done.source).length, parseDocument(source).length, source);
						assertEq(getLabel(done.source, at), text, `${kind} ${line} in ${source}`);
						if (kind === 'factor') {
							assertEq(done.source.split('\n')[at.line], source.split('\n')[line], source);
						}
					}
				}
			}
		}
	}
});

test('labels: a row label names the entry in Recent', () => {
	const d = encodeState('## Trip\n# x\n5 km', emptyLibrary());
	assertEq(labelForUrl(`/?d=${d}`), 'Trip');
});

test('rows: a row can go above any other, and leaves no trace if abandoned', () => {
	for (const { source } of CORPUS) {
		const rows = (s: string) => describeDocument(s).filter((l) => !/^block/.test(l)).map((l) => l.replace(/L\d+/, 'L'));
		for (const { startLine } of parseDocument(source)) {
			const draft = newRowDraft(source, startLine);
			assertEq(isWholeRow(draft), true, source);
			assertEq(commitDraft(draft).source, source);
			// The row beneath keeps its place in line numbers, too.
			const shown = draftPreview(draft).split('\n').length - source.split('\n').length;
			assertEq(commitDraft(draft).map(startLine + shown), startLine, source);
			const done = commitDraft({ ...draft, text: '7 zz' }).source;
			assertEq(parseDocument(done).length, parseDocument(source).length + 1, source);
			const at = rows(done).findIndex((l) => l.includes('7 zz'));
			const left = rows(done);
			left.splice(at, 2);
			assertEq(left, rows(source), source);
		}
	}
});

test('rows: a copied card can become a row between two others', () => {
	assertEq(insertRow('1 a\n---\n2 b', 2, '# x\n3 c'), {
		source: '1 a\n---\n# x\n3 c\n---\n2 b',
		line: 3,
	});
});

test('labels: found again from any line of the row', () => {
	const doc = '1 a\n---\n## T\n2 b\n3 c';
	assertEq(locateLabel(doc, { kind: 'row', line: 4 }), { kind: 'row', line: 3 });
	assertEq(locateLabel(doc, { kind: 'result', line: 2 }), { kind: 'result', line: 4 });
	assertEq(locateLabel('## T', { kind: 'row', line: 0 }), { kind: 'row', line: 0 });
	assertEq(locateLabel('', { kind: 'row', line: 0 }), null);
});

// ---------- copying for Google Docs ----------

test('docs: plain text reads as the calculation', () => {
	assertEq(
		documentAsText('## Trip\n# speed\n30 mile/hr\n1609 meters / 1 mile\n# answer\n---\n3*10^8 m/s'),
		'Trip\n30 mile/hr × (1609 meters / 1 mile) = 48300 meters / hr\n\n3 × 10⁸ m/s = 3 × 10⁸ m / s'.replace('48300', '4.83 × 10⁴')
	);
	assertEq(documentAsText('5 kg m\n2 s'), '5 kg m × 2 s = ?');
	assertEq(documentAsText('## Only a question'), 'Only a question');
	assertEq(documentAsText('') + documentAsHtml(''), '');
});

test('docs: every card in the corpus is in the copy, and it is safe HTML', () => {
	for (const { source } of CORPUS) {
		const html = documentAsHtml(source);
		const rows = parseDocument(source).filter((b) => b.factors.length > 0);
		const equals = (html.match(/>=<\/span>/g) ?? []).length;
		assertEq(equals, rows.length, source);
		assertEq((html.match(/<table/g) ?? []).length >= rows.length, true, source);
	}
	const nasty = documentAsHtml('## <img src=x>\n# a & b\n5 <b>\n2 s');
	assertEq(nasty.includes('<img'), false);
	assertEq(nasty.includes('5 &lt;b&gt;'), true);
	assertEq(nasty.includes('a &amp; b'), false, 'a broken card shows no label');
});

test('docs: no table is wider than the page, however long the row', () => {
	const cards = Array.from({ length: 12 }, (_, i) => `6.022*10^23 molecules${'x'.repeat(i)} / 1 mol`);
	for (let n = 1; n <= cards.length; n++) {
		const html = documentAsHtml(cards.slice(0, n).join('\n'));
		const widths = [...html.matchAll(/width:(\d+)px/g)].map((m) => Number(m[1]));
		assertEq(widths.every((w) => w <= 640), true, `${n} cards: ${widths.join(', ')}`);
		assertEq((html.match(/>×<\/span>/g) ?? []).length, n - 1, `${n} cards`);
	}
});

test('docs: a partly canceled unit is split, as on screen', () => {
	const html = documentAsHtml('6 m^2\n1 / 2 m');
	assertEq((html.match(/line-through/g) ?? []).length, 2);
	assertEq(documentAsText('6 m^2\n1 / 2 m'), '6 m·m × (1 / 2 m) = 3 m');
});

// ---------- runner ----------

function main(): void {
	let passed = 0;
	for (const c of cases) {
		current = c.name;
		const before = failures;
		try {
			c.run();
		} catch (err) {
			fail(`threw: ${(err as Error).message}`);
		}
		if (failures === before) {
			passed++;
			console.log(`  OK   ${c.name}`);
		}
	}
	console.log('');
	console.log(`${passed}/${cases.length} passed, ${failures} failure(s)`);
	if (failures > 0) process.exit(1);
}

main();
