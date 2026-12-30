/**
 * Pure source-text operations behind on-card editing.
 *
 * The document is still one newline-separated string, exactly as the
 * textarea and share links hold it. Editing a card means replacing one
 * line of that string, so the parser, URLs and corpus are untouched.
 *
 * A card being edited is a `Draft`: the document with that line lifted
 * out, plus the text typed so far. Keeping the line out of `base` is
 * what lets a card be momentarily empty. A blank line in the real source
 * could merge into a two-blank-line run and split the chain in half.
 */

import { parseDocument, splitFactorLine } from './parser';

/** Stands in for a card with nothing to show yet. Must never parse. */
export const PLACEHOLDER = '…';

export interface Draft {
	/** Document lines, without the card being edited. */
	base: string[];
	/** Index in `base` at which the card's line belongs. */
	line: number;
	text: string;
	/** The line as it was when editing began; null for a new card. */
	original: string | null;
	/** What the document reverts to if a new card is left empty. */
	ifEmpty?: string;
}

function toLines(source: string): string[] {
	return source.trim() === '' ? [] : source.split('\n');
}

export function openDraft(source: string, line: number): Draft | null {
	const base = toLines(source);
	const original = base[line];
	if (original === undefined) return null;
	base.splice(line, 1);
	return { base, line, text: original.trim(), original };
}

export function newDraft(source: string, line: number): Draft {
	const base = toLines(source);
	return { base, line: Math.min(line, base.length), text: '', original: null };
}

/** Drop blank lines and separators left dangling at the end. */
function trimEnd(source: string): string {
	const lines = toLines(source);
	while (lines.length > 0 && /^\s*(-{3,}\s*)?$/.test(lines[lines.length - 1] ?? '')) lines.pop();
	return lines.join('\n');
}

/** A new card that begins a chain of its own, below the others. */
export function newChainDraft(source: string): Draft {
	const body = trimEnd(source);
	const base = body === '' ? [] : [...body.split('\n'), '---'];
	return { base, line: base.length, text: '', original: null, ifEmpty: source };
}

/**
 * A new card that begins a row of its own, above the row containing
 * `before`. The separator goes in with it, so the row below is untouched.
 */
export function newRowDraft(source: string, before: number): Draft {
	const block = parseDocument(source).find((b) => b.startLine >= before);
	if (!block) return newChainDraft(source);
	const base = toLines(source);
	base.splice(block.startLine, 0, '---');
	return { base, line: block.startLine, text: '', original: null, ifEmpty: source };
}

/** The first row of an empty document, before it has anything in it. */
export function firstRowDraft(source: string): Draft {
	return { ...newDraft('', 0), ifEmpty: source };
}

/**
 * Whether an empty open card is all there is to its row, so that closing
 * it discards the row.
 */
export function isWholeRow(draft: Draft): boolean {
	if (draft.text.trim() !== '') return false;
	const source = draftPreview(draft);
	const block = blockAt(source, draft.line);
	return (
		block !== undefined &&
		block.rowLabel === undefined &&
		cardLines(source).filter((l) => l >= block.startLine && l < endOf(block)).length === 1
	);
}

function withLine(draft: Draft, text: string): string {
	const lines = [...draft.base];
	lines.splice(draft.line, 0, text);
	return lines.join('\n');
}

/** The real document as it stands mid-edit. */
export function draftSource(draft: Draft): string {
	return draft.text.trim() === ''
		? (draft.ifEmpty ?? draft.base.join('\n'))
		: withLine(draft, draft.text);
}

/**
 * The document to draw mid-edit. Always yields a card at `draft.line`,
 * so the input has something to sit on: blank text, labels and `---`
 * would otherwise render no card at all.
 */
export function draftPreview(draft: Draft): string {
	const t = draft.text.trim();
	const hasCard = t !== '' && !t.startsWith('#') && !/^-{3,}$/.test(t);
	return withLine(draft, hasCard ? draft.text : PLACEHOLDER);
}

/** The document to draw while a row that has nothing else is labelled. */
export function rowLabelPreview(row: Draft): string {
	return withLine(row, labelLine(PLACEHOLDER, 'row'));
}

export interface Committed {
	source: string;
	/** Translate a line number from the `draftPreview` document. */
	map: (line: number) => number;
}

/** Finish an edit. An emptied card is deleted; see `deleteCard`. */
export function commitDraft(draft: Draft): Committed {
	if (draft.text.trim() !== '') {
		return { source: withLine(draft, draft.text.trim()), map: (l) => l };
	}
	const { ifEmpty, line } = draft;
	if (ifEmpty !== undefined) {
		// Lines below lose the card and any separator that came with it.
		const extra = draft.base.length + 1 - toLines(ifEmpty).length;
		return { source: ifEmpty, map: (l) => (l <= line ? l : Math.max(line, l - extra)) };
	}
	if (draft.original === null) {
		return {
			source: draft.base.join('\n'),
			map: (l) => (l <= draft.line ? l : l - 1),
		};
	}
	return deleteCard(withLine(draft, draft.original), draft.line);
}

type Block = ReturnType<typeof parseDocument>[number];

function blockAt(source: string, line: number): Block | undefined {
	return [...parseDocument(source)].reverse().find((b) => b.startLine <= line);
}

/** The line after the block's last one. */
function endOf(block: Block): number {
	return block.startLine + block.source.split('\n').length;
}

/** Remove a row, and one separator so that its neighbours stay apart. */
function removeRow(source: string, block: Block): Committed {
	const lines = toLines(source);
	const isGap = (i: number): boolean => /^\s*(-{3,}\s*)?$/.test(lines[i] ?? 'x');
	let start = block.startLine;
	let end = endOf(block);
	// Take the separator after it, or the one before if it was last.
	while (end < lines.length && isGap(end)) end++;
	if (end === lines.length) while (start > 0 && isGap(start - 1)) start--;
	return removeLines(lines, start, end);
}

function removeLines(lines: string[], start: number, end: number): Committed {
	return {
		source: [...lines.slice(0, start), ...lines.slice(end)].join('\n'),
		map: (l) => (l < start ? l : Math.max(start, l - (end - start))),
	};
}

/**
 * Remove a card with its label. If it was the only one, the row goes too,
 * since a leftover result label would linger as a row of no cards. A row
 * with a label of its own stays, empty: the label may be the question.
 */
export function deleteCard(source: string, line: number): Committed {
	const lines = toLines(source);
	const isBlank = (i: number): boolean => lines[i]?.trim() === '';
	const block = blockAt(source, line);
	const alone =
		block !== undefined &&
		cardLines(source).filter((l) => l >= block.startLine && l < endOf(block)).length === 1;
	if (alone) {
		if (block.rowLabel === undefined || block.rowLabelLine === undefined) {
			return removeRow(source, block);
		}
		return removeLines(lines, block.rowLabelLine + 1, endOf(block));
	}
	let start = line;
	if (start - 1 !== block?.rowLabelLine && isLabel(lines[start - 1])) start--;
	// Two blanks meeting would split the chain.
	if (isBlank(start - 1) && isBlank(line + 1)) start--;
	return removeLines(lines, start, line + 1);
}

// ---------- labels ----------

/**
 * What a label belongs to. `line` is the card's own line for a factor;
 * for a result or a whole row, any line of that row.
 */
export interface LabelTarget {
	kind: 'factor' | 'result' | 'row';
	line: number;
}

function isLabel(line: string | undefined): boolean {
	return (line ?? '').trim().startsWith('#');
}

/**
 * The line that holds a label. The space matters: without it a label of
 * "#1" would be written "##1", which labels the row.
 */
export function labelLine(text: string, kind: LabelTarget['kind'] = 'factor'): string {
	return `${kind === 'row' ? '##' : '#'} ${text}`;
}

export function getLabel(source: string, { kind, line }: LabelTarget): string {
	const block = blockAt(source, line);
	const label =
		kind === 'row'
			? block?.rowLabel
			: kind === 'result'
				? block?.resultLabel
				: block?.factors.find((f) => f.sourceLine === line)?.label;
	return label ?? '';
}

/**
 * Where the renderer draws a label, given any line of its row: a row's at
 * its first card, or its own line if it has none; a result's at the last.
 */
export function locateLabel(source: string, target: LabelTarget): LabelTarget | null {
	if (target.kind === 'factor') return target;
	const block = blockAt(source, target.line);
	if (!block) return null;
	const cards = cardLines(source).filter((l) => l >= block.startLine && l < endOf(block));
	const line = target.kind === 'row' ? (cards[0] ?? block.rowLabelLine) : cards[cards.length - 1];
	return line === undefined ? null : { ...target, line };
}

/** Set, change or (with empty text) remove a label. */
export function setLabel(source: string, target: LabelTarget, text: string): Committed {
	const { kind, line } = target;
	const block = blockAt(source, line);
	const wanted = text.trim();
	if (!block || wanted === getLabel(source, target)) return { source, map: (l) => l };
	const lines = toLines(source);

	// Where the label is, or where it would go.
	let at: number;
	let exists: boolean;
	if (kind === 'row') {
		const first = block.source.split('\n').findIndex((l) => l.trim() !== '');
		at = block.rowLabelLine ?? block.startLine + first;
		exists = block.rowLabelLine !== undefined;
	} else if (kind === 'factor') {
		exists = line - 1 !== block.rowLabelLine && isLabel(lines[line - 1]);
		at = exists ? line - 1 : line;
	} else {
		// It has to be the row's very last line: a blank one after it
		// would make it a stray note.
		let end = endOf(block);
		while (end > block.startLine && (lines[end - 1] ?? '').trim() === '') end--;
		lines.splice(end, endOf(block) - end);
		exists = end - 1 !== block.rowLabelLine && isLabel(lines[end - 1]);
		at = exists ? end - 1 : end;
	}

	if (wanted === '') {
		if (kind === 'row' && cardLines(block.source).length === 0) return removeRow(source, block);
		return exists ? removeLines(lines, at, at + 1) : { source, map: (l) => l };
	}
	lines.splice(at, exists ? 1 : 0, labelLine(wanted, kind));
	const shift = lines.length - toLines(source).length;
	return { source: lines.join('\n'), map: (l) => (l >= at ? l + shift : l) };
}

/** Source lines that have a card (parsed or broken), in order. */
export function cardLines(source: string): number[] {
	return parseDocument(source)
		.flatMap((b) => [
			...b.factors.map((f) => f.sourceLine),
			...b.errors.map((e) => e.line - 1),
		])
		.sort((a, b) => a - b);
}

/**
 * Where a new card goes: after the last card of the chain containing
 * `near`, or of the final chain. That is before any trailing `# label`,
 * which must stay last to keep labelling the result.
 */
export function appendIndex(source: string, near?: number): number {
	const blocks = parseDocument(source);
	const block =
		(near === undefined
			? undefined
			: [...blocks].reverse().find((b) => b.startLine <= near)) ??
		blocks[blocks.length - 1];
	if (!block) return toLines(source).length;
	const lines = cardLines(source).filter(
		(l) => l >= block.startLine && l < block.startLine + block.source.split('\n').length
	);
	const last = lines[lines.length - 1];
	return last === undefined
		? block.startLine + block.source.trimEnd().split('\n').length
		: last + 1;
}

export function insertLines(source: string, index: number, snippet: string): string {
	const lines = toLines(source);
	lines.splice(index, 0, ...snippet.split('\n'));
	return lines.join('\n');
}

/** Add a snippet as the first card of a new chain at the end. */
export function startChain(source: string, snippet: string): string {
	const body = trimEnd(source);
	return body === '' ? snippet : `${body}\n---\n${snippet}`;
}

/** Add a snippet as a new row above the one containing `before`. */
export function insertRow(
	source: string,
	before: number,
	snippet: string
): { source: string; line: number } {
	const draft = newRowDraft(source, before);
	return {
		source: withLine(draft, snippet),
		line: draft.line + snippet.split('\n').length - 1,
	};
}

/** A card's line as the two places a student types into. */
export interface Fields {
	top: string;
	bottom: string;
}

export function splitFields(line: string): Fields {
	const parts = splitFactorLine(line);
	// More than two parts is a mistake; show it whole so it can be fixed.
	return parts.length === 2
		? { top: parts[0] ?? '', bottom: parts[1] ?? '' }
		: { top: line.trim(), bottom: '' };
}

/**
 * The line for what was typed. In one line of text, "meters / mile" is a
 * compound unit; typed under a fraction bar, "mile" can only mean
 * 1 mile, so the 1 is written in.
 */
export function joinFields({ top, bottom }: Fields): string {
	const t = top.trim();
	const b = bottom.trim();
	if (b === '') return t;
	return `${t === '' ? '1' : t} / ${/^[\p{L}]/u.test(b) ? `1 ${b}` : b}`;
}
