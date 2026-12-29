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
	if (draft.ifEmpty !== undefined) return { source: draft.ifEmpty, map: (l) => l };
	if (draft.original === null) {
		return {
			source: draft.base.join('\n'),
			map: (l) => (l <= draft.line ? l : l - 1),
		};
	}
	return deleteCard(withLine(draft, draft.original), draft.line);
}

/**
 * Remove a card with its label, or the whole row if it was the only one.
 * A leftover result label would otherwise linger as a row of no cards.
 */
export function deleteCard(source: string, line: number): Committed {
	const lines = toLines(source);
	const isBlank = (i: number): boolean => lines[i]?.trim() === '';
	const isGap = (i: number): boolean => /^\s*(-{3,}\s*)?$/.test(lines[i] ?? 'x');
	let start = line;
	let end = line + 1;

	const cards = cardLines(source);
	const block = [...parseDocument(source)].reverse().find((b) => b.startLine <= line);
	const blockEnd = block ? block.startLine + block.source.split('\n').length : end;
	const alone =
		block !== undefined &&
		cards.filter((l) => l >= block.startLine && l < blockEnd).length === 1;
	if (alone) {
		start = block.startLine;
		end = blockEnd;
		// Take the separator after it, or the one before if it was last.
		while (end < lines.length && isGap(end)) end++;
		if (end === lines.length) while (start > 0 && isGap(start - 1)) start--;
	} else {
		if ((lines[start - 1] ?? '').trim().startsWith('#')) start--;
		// Two blanks meeting would split the chain.
		if (isBlank(start - 1) && isBlank(end)) start--;
	}
	lines.splice(start, end - start);
	return {
		source: lines.join('\n'),
		map: (l) => (l < start ? l : Math.max(start, l - (end - start))),
	};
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
