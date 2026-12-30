/**
 * The cards as HTML that survives being pasted into Google Docs, and as
 * plain text for anywhere that takes no formatting.
 *
 * Docs keeps little of what it is given. It ignores classes and flexbox,
 * and sizes columns from `<col width>`. So each row of cards is a table
 * with every style inline: labels on top, then numerators, then
 * denominators, with the fraction bar as the border between those two.
 * Paste into a real Doc after changing the markup; no test here can say
 * what Docs will make of it.
 */

import { compute, AnnotatedQuantity } from './compute';
import { UnitPiece, formatResultValue, superscript, unitPieces } from './format';
import { DocumentBlock, UnitTerm, parseDocument } from './parser';

/** Matches `.dimensional-cancelled-N` in styles.css. */
const CANCEL_COLORS = [
	'#c0504d', '#4a7cbf', '#5aa45a', '#c98a3a',
	'#8a5cbf', '#3aa6a0', '#bf5a9a', '#6d6d6d',
];

/** Text width of a Letter page with one-inch margins, less a little. */
const PAGE_WIDTH = 620;
const OP_WIDTH = 24;
const CELL_PADDING = 14;
/** Pixels allowed per character: roomy, and as tight as is readable. */
const WIDE = 9.5;
const TIGHT = 7.2;

interface Item {
	top: UnitPiece[];
	bottom?: UnitPiece[] | undefined;
	label?: string | undefined;
	/** What joins it to the item before. */
	op: '×' | '=';
}

const plain = (text: string): UnitPiece => ({ text });

function quantityPieces(q: AnnotatedQuantity): UnitPiece[] {
	const value = plain(q.displayValue ?? String(q.value));
	return q.units.length > 0 ? [value, plain(' '), ...unitPieces(q.units)] : [value];
}

function residualPieces(units: UnitTerm[]): UnitPiece[] {
	return units.flatMap((u, i) => {
		const n = Math.abs(u.exponent);
		const unit: UnitPiece = { text: n === 1 ? u.symbol : u.symbol + superscript(n), isUnit: true };
		return i > 0 ? [plain('·'), unit] : [unit];
	});
}

/** The row's cards in order, broken ones included, then its result. */
function itemsOf(block: DocumentBlock, sigFigs: number): Item[] {
	const { annotated, value, residualUnits } = compute(block.factors);
	const cards = [
		...annotated.map((f) => ({
			line: f.sourceLine,
			item: {
				top: quantityPieces(f.numerator),
				bottom: f.denominator && quantityPieces(f.denominator),
				label: f.label,
				op: '×',
			} as Item,
		})),
		...block.errors.map((e) => ({
			line: e.line - 1,
			item: { top: [plain(e.raw.trim())], op: '×' } as Item,
		})),
	].sort((a, b) => a.line - b.line);
	const items = cards.map((c) => c.item);
	if (annotated.length === 0) return items;

	const over = residualUnits.filter((u) => u.exponent > 0);
	const under = residualUnits.filter((u) => u.exponent < 0);
	// As on screen, no answer while a card can't be read.
	items.push(
		block.errors.length > 0
			? { top: [plain('?')], label: block.resultLabel, op: '=' }
			: {
					top: [
						plain(formatResultValue(value, sigFigs)),
						...(over.length > 0 ? [plain(' '), ...residualPieces(over)] : []),
					],
					bottom: under.length > 0 ? residualPieces(under) : undefined,
					label: block.resultLabel,
					op: '=',
				}
	);
	return items;
}

const textOf = (pieces: UnitPiece[]): string => pieces.map((p) => p.text).join('');

// ---------- HTML ----------

function escapeHtml(text: string): string {
	return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function span(text: string, extra = '', color = '#000000', size = 11): string {
	return `<span style="font-family:Arial,sans-serif;font-size:${size}pt;color:${color};${extra}">${escapeHtml(text)}</span>`;
}

function spans(pieces: UnitPiece[]): string {
	return pieces
		.map(({ text, isUnit, pairId }) => {
			if (!isUnit) return span(text);
			if (pairId === undefined) return span(text, 'font-style:italic;');
			const color = CANCEL_COLORS[pairId % CANCEL_COLORS.length];
			return span(text, 'font-style:italic;text-decoration:line-through;', color);
		})
		.join('');
}

function cell(content: string, css: string, attrs = ''): string {
	const p = content && `<p style="margin:0;text-align:center;">${content}</p>`;
	return `<td${attrs} style="padding:2pt 4pt;border:none;${css}">${p}</td>`;
}

/** Characters across, counting a label's smaller letters as less. */
function charsOf(item: Item): number {
	return Math.max(
		textOf(item.top).length,
		textOf(item.bottom ?? []).length,
		(item.label?.length ?? 0) * 0.72,
		6
	);
}

/** Split a row too long for the page, as the screen would wrap it. */
function wrap(items: Item[]): Item[][] {
	const lines: Item[][] = [];
	let line: Item[] = [];
	let used = 0;
	for (const item of items) {
		const op = line.length > 0 ? OP_WIDTH : 0;
		const width = charsOf(item) * TIGHT + CELL_PADDING + op;
		if (line.length > 0 && used + width > PAGE_WIDTH) {
			lines.push(line);
			line = [];
			used = 0;
		}
		line.push(item);
		used += width;
	}
	if (line.length > 0) lines.push(line);
	return lines;
}

/** `next` is the operator to end on, when the row carries on below. */
function table(line: Item[], next?: string): string {
	const ops = line.length - 1 + (next ? 1 : 0);
	const chars = line.reduce((sum, item) => sum + charsOf(item), 0);
	const room = PAGE_WIDTH - OP_WIDTH * ops - CELL_PADDING * line.length;
	const perChar = Math.min(WIDE, room / chars);

	let cols = '';
	let labels = '';
	let tops = '';
	let bottoms = '';
	let total = 0;
	const addOp = (op: string): void => {
		total += OP_WIDTH;
		cols += `<col width="${OP_WIDTH}">`;
		labels += cell('', '');
		tops += cell(span(op), 'vertical-align:middle;', ' rowspan="2"');
	};
	line.forEach((item, i) => {
		if (i > 0) addOp(item.op);
		const width = Math.round(charsOf(item) * perChar + CELL_PADDING);
		total += width;
		cols += `<col width="${width}">`;
		labels += cell(item.label ? span(item.label, '', '#444444', 8) : '', 'vertical-align:bottom;');
		if (item.bottom) {
			tops += cell(spans(item.top), 'border-bottom:solid #000000 1pt;vertical-align:bottom;');
			bottoms += cell(spans(item.bottom), 'border-top:solid #000000 1pt;vertical-align:top;');
		} else {
			tops += cell(spans(item.top), 'vertical-align:middle;', ' rowspan="2"');
		}
	});
	if (next) addOp(next);
	return (
		`<table style="border:none;border-collapse:collapse;table-layout:fixed;width:${total}px;">` +
		`<colgroup>${cols}</colgroup><tbody><tr>${labels}</tr><tr>${tops}</tr><tr>${bottoms}</tr></tbody></table>`
	);
}

/** Docs drops an empty paragraph, but keeps one holding a space. */
const BLANK_LINE = `<p style="margin:0;"><span style="font-family:Arial,sans-serif;font-size:11pt;">&nbsp;</span></p>`;

export function documentAsHtml(source: string, sigFigs = 3): string {
	return parseDocument(source)
		.map((block) => {
			const heading = block.rowLabel
				? `<p style="margin:12pt 0 4pt 0;">${span(block.rowLabel, 'font-weight:700;')}</p>`
				: '';
			const lines = wrap(itemsOf(block, sigFigs));
			// A label with no cards is a question: leave room to answer.
			if (lines.length === 0) return heading + BLANK_LINE.repeat(4);
			return (
				heading +
				lines.map((line, i) => table(line, lines[i + 1]?.[0]?.op) + BLANK_LINE).join('')
			);
		})
		.join('');
}

// ---------- plain text ----------

export function documentAsText(source: string, sigFigs = 3): string {
	return parseDocument(source)
		.map((block) => {
			const chain = itemsOf(block, sigFigs)
				.map((item, i) => {
					const top = textOf(item.top);
					const whole = item.bottom ? `${top} / ${textOf(item.bottom)}` : top;
					const text = item.bottom && item.op === '×' ? `(${whole})` : whole;
					return i > 0 ? ` ${item.op} ${text}` : text;
				})
				.join('');
			return [block.rowLabel, chain].filter(Boolean).join('\n');
		})
		.filter(Boolean)
		.join('\n\n');
}
