/**
 * DOM renderer for a dimensional-analysis block.
 *
 * Ported from the Obsidian plugin's `main.ts`. The rendering contract
 * is identical:
 *
 *   - one horizontal row of factor cards joined by `×`
 *   - a final `=` operator and a result card on the right
 *   - cancelled unit slots are struck through and colored by pair-id
 *   - labels appear above their card in muted type
 *   - optional flip button (⇅) appears on hover when `onFlip` is given
 *
 * The only differences vs. the plugin are mechanical: Obsidian's
 * `createDiv`/`createSpan`/`createEl` helpers are replaced with a small
 * `el()` wrapper around `document.createElement`, and the CSS relies on
 * self-contained custom properties defined in `styles.css` rather than
 * the Obsidian theme's `var(--*)` variables.
 */

import { parseBlock, parseDocument, ParseError, ParseResult, UnitTerm } from './parser';
import { LabelTarget, PLACEHOLDER, labelLine } from './card-ops';
import { compute, AnnotatedFactor, AnnotatedUnitTerm, AnnotatedQuantity } from './compute';
import {
	formatResultValue,
	serializeResultAsFactorLine,
	superscript,
} from './format';

/** Size of the cancellation color palette defined in `styles.css`. */
const CANCEL_PALETTE_SIZE = 8;

/** Callback to flip a factor card; receives the 0-based line within the block. */
export type OnFlipCallback = (sourceLine: number) => void;

/**
 * Callback to copy a card's source into the document. Receives the
 * ready-to-insert source snippet (one or two lines: an optional `#
 * label` line followed by a factor line). The app layer handles where
 * to splice it.
 */
/** Which card a copy came from: a factor's line, or a result's last factor. */
export interface CopyOrigin {
	line: number;
	result: boolean;
}
export type OnCopyCallback = (snippet: string, from: CopyOrigin) => void;

/**
 * Callback to save (or unsave) a factor card to the library. Receives
 * the card's raw source line and where it is, to look up its label. The app
 * layer decides whether this is an add or a remove by consulting the
 * library state; the renderer only signals the click. When the card
 * has no label, the app is expected to prompt the user.
 */
export type OnSaveCallback = (rawLine: string, sourceLine: number) => void;

/**
 * Predicate: is this (rawLine, label) pair already in the library? The
 * renderer calls this once per factor card to decide between the empty
 * (☆) and filled (★) star glyph. Unlabeled cards are never considered
 * "saved" because the library keys on label.
 */
export type IsSavedPredicate = (
	rawLine: string,
	label: string | undefined
) => boolean;

/**
 * Bundle of optional interaction hooks the caller can wire into the
 * renderer. Grouped into a single options object so adding more
 * affordances later doesn't balloon the positional-argument list.
 */
export type OnFixCallback = (sourceLine: number, replacement: string) => void;

export interface RenderCallbacks {
	/** Makes labels clickable, and offers one wherever there is none. */
	onLabel?: (target: LabelTarget) => void;
	onFlip?: OnFlipCallback;
	/**
	 * Adds an "Apply fix" button to any parse error that carries a
	 * suggested correction, invoked with the error's 0-based source line
	 * and the replacement text for that whole line.
	 */
	onFix?: OnFixCallback;
	onCopy?: OnCopyCallback;
	/** Adds a ✕ button to factor and broken cards. */
	onDelete?: (sourceLine: number) => void;
	/**
	 * Set while a copied card is waiting to be placed. The + and New row
	 * buttons then offer to place it, and its origin is highlighted.
	 */
	placing?: { from?: CopyOrigin };
	/**
	 * Makes factor cards keyboard-focusable for on-card editing and adds
	 * a + button per chain, invoked with the new card's source line. Also
	 * names broken lines "card 2" rather than "line 2", since the source
	 * text may not be on screen.
	 */
	onAdd?: (sourceLine: number) => void;
	/**
	 * Adds a "New row" button below the rows and one between each pair,
	 * which passes the first line of the row beneath it.
	 */
	onNewRow?: (before?: number) => void;
	onSave?: OnSaveCallback;
	isSaved?: IsSavedPredicate;
	/** Significant figures for result-card values. Defaults to 3. */
	sigFigs?: number;
}

/** Build the snippet inserted when a factor card's copy button is clicked. */
function factorSnippet(rawLine: string, label: string | undefined): string {
	const factorLine = rawLine.trim();
	if (label) return `${labelLine(label)}\n${factorLine}`;
	return factorLine;
}

/** Build the snippet inserted when a result card's copy button is clicked. */
function resultSnippet(
	value: number,
	residualUnits: UnitTerm[],
	resultLabel: string | undefined,
	sigFigs: number = 3
): string {
	const factorLine = serializeResultAsFactorLine(value, residualUnits, sigFigs);
	if (resultLabel) return `${labelLine(resultLabel)}\n${factorLine}`;
	return factorLine;
}

/**
 * Attach a small "copy this card" button to a card wrapper. Styled
 * identically to the flip button but positioned on the left.
 */
function attachDeleteButton(
	cardWrap: HTMLElement,
	line: number,
	name: string,
	onDelete: (sourceLine: number) => void
): void {
	const btn = child(cardWrap, 'button', {
		className: 'dimensional-delete-btn',
		text: '✕',
		attrs: { type: 'button', title: 'Delete this card', 'aria-label': `Delete ${name}` },
	});
	btn.addEventListener('click', (e) => {
		e.stopPropagation();
		onDelete(line);
	});
}

function attachCopyButton(
	cardWrap: HTMLElement,
	snippet: string,
	from: CopyOrigin,
	onCopy: OnCopyCallback,
	title = 'Copy to cursor'
): void {
	const btn = document.createElement('button');
	btn.className = 'dimensional-copy-btn';
	btn.textContent = '⧉';
	btn.setAttribute('aria-label', title);
	btn.setAttribute('title', title);
	btn.setAttribute('type', 'button');
	// Don't steal focus from the textarea so the cursor stays where the
	// user last placed it — that's where the copy lands.
	btn.addEventListener('mousedown', (e) => {
		e.preventDefault();
		e.stopPropagation();
	});
	btn.addEventListener('click', (e) => {
		e.stopPropagation();
		onCopy(snippet, from);
	});
	cardWrap.appendChild(btn);
}

/**
 * Attach a small "save to library" star button to a factor card. The
 * glyph is filled (★) when the predicate says this (rawLine, label) is
 * already in the library, empty (☆) otherwise. Click toggles via
 * `onSave`; the app decides whether that means add or remove based on
 * its own library state.
 */
function attachSaveButton(
	cardWrap: HTMLElement,
	rawLine: string,
	saved: boolean,
	onSave: OnSaveCallback,
	sourceLine: number
): void {
	const btn = document.createElement('button');
	btn.className = saved
		? 'dimensional-save-btn is-saved'
		: 'dimensional-save-btn';
	btn.textContent = saved ? '★' : '☆';
	btn.setAttribute(
		'aria-label',
		saved ? 'Remove from library' : 'Save to library'
	);
	btn.setAttribute('title', saved ? 'Saved — click to remove' : 'Save to library');
	btn.setAttribute('type', 'button');
	btn.addEventListener('mousedown', (e) => {
		e.preventDefault();
		e.stopPropagation();
	});
	btn.addEventListener('click', (e) => {
		e.stopPropagation();
		onSave(rawLine, sourceLine);
	});
	cardWrap.appendChild(btn);
}

interface ElOpts {
	className?: string;
	text?: string;
	attrs?: Record<string, string>;
}

/** document.createElement with common conveniences. Returns the new element. */
function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	opts?: ElOpts
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (opts?.className) node.className = opts.className;
	if (opts?.text !== undefined) node.textContent = opts.text;
	if (opts?.attrs) {
		for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
	}
	return node;
}

/** Append a new element to `parent` and return it. */
function child<K extends keyof HTMLElementTagNameMap>(
	parent: Element,
	tag: K,
	opts?: ElOpts
): HTMLElementTagNameMap[K] {
	const node = el(tag, opts);
	parent.appendChild(node);
	return node;
}

/**
 * Render a compact piece of a unit term — symbol, optional exponent,
 * with optional strikethrough + color class for cancelled pieces.
 */
function renderTermPiece(
	parent: Element,
	symbol: string,
	exponent: number,
	cancelledPairId: number | null
): void {
	const text = exponent === 1 ? symbol : symbol + superscript(exponent);
	let className = 'dimensional-unit';
	if (cancelledPairId !== null) {
		const paletteIdx = cancelledPairId % CANCEL_PALETTE_SIZE;
		className += ` dimensional-cancelled dimensional-cancelled-${paletteIdx}`;
	}
	child(parent, 'span', { className, text });
}

/**
 * Render a single unit term, handling full, none, or partial
 * cancellation. A term with all slots uncancelled renders compactly
 * (`s²`). With any cancellation, the term is expanded into one piece
 * per cancellation "run" (consecutive cancelled slots sharing a pair
 * ID collapse to a single piece like `s̶²`), followed by one live
 * piece for the residual exponent.
 */
function renderUnitTerm(parent: Element, term: AnnotatedUnitTerm): void {
	const absExp = Math.abs(term.exponent);
	if (absExp === 0) return;

	if (term.cancelledSlots === 0) {
		renderTermPiece(parent, term.symbol, absExp, null);
		return;
	}

	let first = true;
	const writeSeparator = () => {
		if (!first) child(parent, 'span', { text: '·' });
		first = false;
	};

	// Chunk cancelled slots into runs of equal pair ID.
	let i = 0;
	while (i < term.cancelledSlots) {
		const pairId = term.cancelledPairIds[i] ?? 0;
		let j = i + 1;
		while (
			j < term.cancelledSlots &&
			(term.cancelledPairIds[j] ?? 0) === pairId
		) {
			j++;
		}
		const runLen = j - i;
		writeSeparator();
		renderTermPiece(parent, term.symbol, runLen, pairId);
		i = j;
	}

	const live = absExp - term.cancelledSlots;
	if (live > 0) {
		writeSeparator();
		renderTermPiece(parent, term.symbol, live, null);
	}
}

/**
 * Render an annotated unit expression inline as "a·b/c·d", with
 * positive-exponent terms on the left of the `/` and negative ones
 * on the right (displayed with positive exponents). Each term is its
 * own span so strikethroughs work per-term.
 */
function renderUnitExpressionInline(
	parent: Element,
	units: AnnotatedUnitTerm[]
): void {
	const positives = units.filter((u) => u.exponent > 0);
	const negatives = units.filter((u) => u.exponent < 0);

	if (positives.length === 0 && negatives.length === 0) return;

	if (positives.length > 0) {
		positives.forEach((t, i) => {
			if (i > 0) child(parent, 'span', { text: '·' });
			renderUnitTerm(parent, t);
		});
	} else {
		child(parent, 'span', { text: '1' });
	}

	if (negatives.length > 0) {
		child(parent, 'span', { text: '/' });
		negatives.forEach((t, i) => {
			if (i > 0) child(parent, 'span', { text: '·' });
			renderUnitTerm(parent, t);
		});
	}
}

/** Render a quantity into a factor-card cell: value, space, unit expression. */
function renderQuantityCell(
	parent: Element,
	q: AnnotatedQuantity,
	cellCls: string
): void {
	const cell = child(parent, 'div', { className: `dimensional-cell ${cellCls}` });
	child(cell, 'span', {
		className: 'dimensional-value',
		text: q.displayValue ?? String(q.value),
	});
	if (q.units.length > 0) {
		child(cell, 'span', { text: ' ' });
		renderUnitExpressionInline(cell, q.units);
	}
}

/**
 * Render a plain (non-annotated) unit term list — used for the residual
 * units in the result card. No cancellation markup.
 */
function renderResidualTerms(parent: Element, terms: UnitTerm[]): void {
	terms.forEach((t, i) => {
		if (i > 0) child(parent, 'span', { text: '·' });
		const abs = Math.abs(t.exponent);
		const text = abs === 1 ? t.symbol : t.symbol + superscript(abs);
		child(parent, 'span', { className: 'dimensional-unit', text });
	});
}

/**
 * A stand-in card for a source line that didn't parse.
 *
 * Without it the broken line simply vanishes from the preview and every
 * later card shifts left, so there is no way to tell which gap a given
 * error message belongs to. Carrying `data-source-line` means it also
 * picks up the existing click-to-source and cursor-highlight linking
 * for free.
 */
function renderErrorCard(row: HTMLElement, err: ParseError, name: string): HTMLElement {
	const wrap = child(row, 'div', {
		className: 'dimensional-card-wrap',
		attrs: { 'data-source-line': String(err.line - 1) },
	});
	child(wrap, 'div', {
		className: 'dimensional-label dimensional-error-label',
		text: name,
	});
	const card = child(wrap, 'div', {
		className: 'dimensional-card dimensional-card-error',
		attrs: { title: err.message },
	});
	const cell = child(card, 'div', { className: 'dimensional-cell' });
	child(cell, 'span', { className: 'dimensional-error-mark', text: '⚠' });
	child(cell, 'span', {
		className: 'dimensional-error-raw',
		text: err.raw.trim() || '(empty)',
	});
	return card;
}

/** Let a card take focus, so Enter can open it for editing. */
function makeEditable(card: HTMLElement, name: string, raw: string): void {
	card.tabIndex = 0;
	card.setAttribute('role', 'button');
	card.setAttribute('aria-label', `Edit ${name}: ${raw.trim()}`);
}

/**
 * A label, or an offer to add one. `name` says what it labels. Without
 * `onLabel` it is plain text, and nothing is drawn where there is none.
 */
function renderLabel(
	parent: HTMLElement,
	text: string | undefined,
	target: LabelTarget,
	name: string,
	onLabel: RenderCallbacks['onLabel']
): void {
	const className = target.kind === 'row' ? 'dimensional-row-label' : 'dimensional-label';
	if (!onLabel) {
		if (text) child(parent, 'div', { className, text });
		return;
	}
	const btn = child(parent, 'button', {
		className: `${className}${text ? '' : ' is-empty'}`,
		text: text ?? (target.kind === 'row' ? '+ row label' : '+ label'),
		attrs: {
			type: 'button',
			'data-label': target.kind,
			'data-label-line': String(target.line),
			'aria-label': text ? `Edit label of ${name}: ${text}` : `Add a label to ${name}`,
		},
	});
	btn.addEventListener('click', () => onLabel(target));
}

function renderAddButton(
	parent: HTMLElement,
	line: number,
	onAdd: (sourceLine: number) => void,
	text = '+',
	placing = false
): void {
	const title = placing ? 'Place the copied card in this row' : 'Add a card';
	const btn = child(parent, 'button', {
		className: `dimensional-add-btn${placing ? ' is-place' : ''}`,
		text: placing ? 'Place here' : text,
		attrs: { type: 'button', title, 'aria-label': title, 'data-insert-line': String(line) },
	});
	btn.addEventListener('click', () => onAdd(line));
}

/** `before` is set for a button between two rows. */
function renderNewRowButton(
	parent: HTMLElement,
	onNewRow: (before?: number) => void,
	placing: boolean,
	before?: number
): void {
	const where = before === undefined ? 'below' : 'here';
	const title = placing
		? `Place the copied card in a new row ${where}`
		: `Start a separate calculation ${where}`;
	const btn = child(parent, 'button', {
		className: before === undefined ? 'dimensional-new-row-btn' : 'dimensional-insert-row-btn',
		text: placing ? 'Place in new row' : before === undefined ? '+ New row' : '+ Row here',
		attrs: { type: 'button', title, 'aria-label': title },
	});
	if (placing) btn.classList.add('is-place');
	btn.addEventListener('click', () => onNewRow(before));
}

/**
 * Append a single parsed block's DOM into `host` without clearing it.
 * Used by both `renderDimensionalBlock` (which clears first) and
 * `renderDocument` (which may append multiple blocks separated by
 * horizontal rules).
 */
function appendParsedBlock(
	parsed: ParseResult,
	host: HTMLElement,
	callbacks: RenderCallbacks
): void {
	const { factors, errors, resultLabel, rowLabel, rowLabelLine } = parsed;
	const { onFlip, onCopy, onDelete, onSave, onFix, onAdd, onLabel, isSaved, placing } = callbacks;
	const { sigFigs = 3 } = callbacks;
	const isOrigin = (line: number, result: boolean): boolean =>
		placing?.from?.line === line && placing.from.result === result;
	const container = child(host, 'div', { className: 'dimensional-block' });

	const { annotated, value, residualUnits } = compute(factors);

	// Cards and broken lines share one row, ordered by source line, so
	// the preview always has a slot per non-empty source line. See
	// `renderErrorCard` for why the gaps have to be visible.
	type Slot =
		| { line: number; kind: 'factor'; factor: AnnotatedFactor }
		| { line: number; kind: 'error'; error: ParseError };
	const slots: Slot[] = [
		...annotated.map<Slot>((factor) => ({
			line: factor.sourceLine,
			kind: 'factor',
			factor,
		})),
		...errors.map<Slot>((error) => ({ line: error.line - 1, kind: 'error', error })),
	].sort((a, b) => a.line - b.line);

	const nameOf = (line: number): string =>
		onAdd ? `card ${slots.findIndex((s) => s.line === line) + 1}` : `line ${line + 1}`;

	const rowLine = slots[0]?.line ?? rowLabelLine;
	if (rowLine !== undefined) {
		renderLabel(container, rowLabel, { kind: 'row', line: rowLine }, 'this row', onLabel);
	}
	// A labelled row that has no cards yet still needs a way to add one.
	if (slots.length === 0 && rowLabelLine !== undefined && onAdd) {
		const row = child(container, 'div', { className: 'dimensional-row is-empty-row' });
		const text = placing ? '+' : '+ Add a card';
		renderAddButton(row, rowLabelLine + 1, onAdd, text, placing !== undefined);
	}

	if (slots.length > 0) {
		const row = child(container, 'div', { className: 'dimensional-row' });

		slots.forEach((slot, i) => {
			if (i > 0) {
				child(row, 'div', { className: 'dimensional-op', text: '×' });
			}
			if (slot.kind === 'error') {
				const broken = renderErrorCard(row, slot.error, nameOf(slot.line));
				if (onAdd) makeEditable(broken, nameOf(slot.line), slot.error.raw);
				if (onDelete && broken.parentElement) {
					attachDeleteButton(broken.parentElement, slot.line, nameOf(slot.line), onDelete);
				}
				return;
			}
			const f = slot.factor;
			const cardWrap = child(row, 'div', {
				className: 'dimensional-card-wrap',
				attrs: { 'data-source-line': String(f.sourceLine) },
			});
			if (isOrigin(slot.line, false)) cardWrap.classList.add('is-copied');
			const target: LabelTarget = { kind: 'factor', line: slot.line };
			renderLabel(cardWrap, f.label, target, nameOf(slot.line), onLabel);
			const card = child(cardWrap, 'div', { className: 'dimensional-card' });
			if (onAdd) makeEditable(card, nameOf(slot.line), f.raw);
			renderQuantityCell(card, f.numerator, 'dimensional-num');
			if (f.denominator) {
				child(card, 'div', { className: 'dimensional-bar' });
				renderQuantityCell(card, f.denominator, 'dimensional-den');
			}
			if (onFlip) {
				const btn = child(cardWrap, 'button', {
					className: 'dimensional-flip-btn',
					text: '⇅',
					attrs: { 'aria-label': 'Flip this factor', title: 'Flip', type: 'button' },
				});
				const line = f.sourceLine;
				// Prevent mousedown from stealing focus from the textarea.
				btn.addEventListener('mousedown', (e) => {
					e.preventDefault();
					e.stopPropagation();
				});
				btn.addEventListener('click', (e) => {
					e.stopPropagation();
					onFlip(line);
				});
			}
			if (onCopy) {
				attachCopyButton(
					cardWrap,
					factorSnippet(f.raw, f.label),
					{ line: slot.line, result: false },
					onCopy,
					onAdd ? 'Copy this card' : undefined
				);
			}
			if (onDelete) attachDeleteButton(cardWrap, slot.line, nameOf(slot.line), onDelete);
			if (onSave) {
				const saved = Boolean(
					isSaved && isSaved(f.raw, f.label)
				);
				attachSaveButton(cardWrap, f.raw, saved, onSave, slot.line);
			}
		});

		const lastLine = slots[slots.length - 1]?.line ?? 0;
		if (onAdd) renderAddButton(row, lastLine + 1, onAdd, '+', placing !== undefined);

		// No result unless at least one card parsed — an "=" after a row
		// of nothing but errors would be claiming an answer we don't have.
		if (factors.length > 0) {
			child(row, 'div', { className: 'dimensional-op', text: '=' });

			const resultWrap = child(row, 'div', { className: 'dimensional-card-wrap' });
			if (isOrigin(lastLine, true)) resultWrap.classList.add('is-copied');
			const target: LabelTarget = { kind: 'result', line: lastLine };
			renderLabel(resultWrap, resultLabel, target, 'the result', onLabel);
			const resultCard = child(resultWrap, 'div', {
				className: 'dimensional-card dimensional-result',
			});

			// `compute` only sees the cards that parsed, so its answer
			// silently leaves the broken ones out. Withhold it: a wrong
			// answer that looks right is worse than none. A card opened but
			// not typed in yet is no mistake, and doesn't count.
			const broken = errors.filter((e) => e.raw.trim() !== PLACEHOLDER);
			if (broken.length > 0) {
				const numbers = broken.map((e) => nameOf(e.line - 1).replace(/^\D+/, ''));
				const noun = onAdd ? 'card' : 'line';
				resultCard.classList.add('is-withheld');
				child(resultCard, 'div', { className: 'dimensional-value', text: '?' });
				child(resultCard, 'div', {
					className: 'dimensional-withheld-note',
					text: `check ${noun}${numbers.length > 1 ? 's' : ''} ${numbers.join(', ')}`,
				});
				return listErrors();
			}

			const posRes = residualUnits.filter((u) => u.exponent > 0);
			const negRes = residualUnits.filter((u) => u.exponent < 0);

			const resultTop = child(resultCard, 'div', { className: 'dimensional-cell' });
			child(resultTop, 'span', {
				className: 'dimensional-value',
				text: formatResultValue(value, sigFigs),
			});
			if (posRes.length > 0) {
				child(resultTop, 'span', { text: ' ' });
				renderResidualTerms(resultTop, posRes);
			}

			if (negRes.length > 0) {
				child(resultCard, 'div', { className: 'dimensional-bar' });
				const resultBot = child(resultCard, 'div', { className: 'dimensional-cell' });
				renderResidualTerms(resultBot, negRes);
			}

			if (onCopy) {
				attachCopyButton(
					resultWrap,
					resultSnippet(value, residualUnits, resultLabel, sigFigs),
					{ line: lastLine, result: true },
					onCopy,
					onAdd ? 'Copy this result as a card' : undefined
				);
			}
		}
	}

	listErrors();

	function listErrors(): void {
		for (const err of errors) {
			const row = child(container, 'div', {
				className: 'dimensional-error',
				attrs: { 'data-source-line': String(err.line - 1) },
			});
			child(row, 'span', {
				className: 'dimensional-error-message',
				text: `${nameOf(err.line - 1)}: ${err.message}`,
			});
			// Only offered when the diagnostic guessed a correction. The
			// button rewrites the whole line, so it runs through the same
			// textarea-splice path as the flip button.
			const { suggestion } = err;
			if (suggestion !== undefined && onFix) {
				const sourceLine = err.line - 1;
				const btn = child(row, 'button', {
					className: 'dimensional-error-fix',
					text: 'Apply fix',
					attrs: {
						type: 'button',
						title: `Replace ${nameOf(err.line - 1)} with:  ${suggestion}`,
					},
				});
				btn.addEventListener('click', () => onFix(sourceLine, suggestion));
			}
		}
	}
}

/**
 * Render a single dimensional block's source into the given host
 * element, replacing its previous contents.
 *
 * The callbacks object wires in per-card affordances. Each one is
 * independently optional so callers can enable only the set they
 * support:
 *   - `onFlip` — adds a ⇅ button that invokes the callback with the
 *     factor's absolute source-line index.
 *   - `onCopy` — adds a ⧉ button on both factor and result cards that
 *     invokes the callback with a ready-to-insert source snippet.
 *   - `onSave` — adds a ☆/★ button on factor cards that invokes the
 *     callback with the raw source line and the card's label. Used
 *     with `isSaved` to pick the correct glyph.
 */
export function renderDimensionalBlock(
	source: string,
	host: HTMLElement,
	callbacks: RenderCallbacks = {}
): void {
	host.textContent = '';
	appendParsedBlock(parseBlock(source), host, callbacks);
}

/**
 * Render a multi-block document (one full textarea's worth of source)
 * into the given host, replacing its previous contents.
 *
 * Blocks are separated in the source by either a line of three-or-more
 * dashes (`---`) or two-or-more consecutive blank lines — see
 * `parseDocument`. Each block is rendered into the host and neighbouring
 * blocks are separated by an `<hr class="dimensional-block-separator">`
 * so the preview's structure mirrors the source's structure.
 *
 * Flip callbacks use source-line indices that are absolute within the
 * full document, so `src/app.ts`'s flip handler can splice the correct
 * textarea line regardless of which block the factor belongs to. Copy
 * callbacks just receive the pre-built source snippet to insert. See
 * `RenderCallbacks` for the full set of optional affordances.
 */
export function renderDocument(
	source: string,
	host: HTMLElement,
	callbacks: RenderCallbacks = {}
): void {
	host.textContent = '';
	const blocks = parseDocument(source);
	const placing = callbacks.placing !== undefined;
	blocks.forEach((block, i) => {
		if (i > 0) {
			const gap = child(host, 'div', { className: 'dimensional-gap' });
			child(gap, 'hr', { className: 'dimensional-block-separator' });
			if (callbacks.onNewRow) {
				renderNewRowButton(gap, callbacks.onNewRow, placing, block.startLine);
			}
		}
		appendParsedBlock(block, host, callbacks);
	});
	const { onAdd, onNewRow, onLabel } = callbacks;
	if (onAdd && source.trim() === '') {
		// Nothing yet, but a first row can still start with its label.
		const block = child(host, 'div', { className: 'dimensional-block' });
		if (onLabel) renderLabel(block, undefined, { kind: 'row', line: 0 }, 'the first row', onLabel);
		renderAddButton(block, 0, onAdd, '+ Add a card');
	} else if (onAdd && !host.querySelector('.dimensional-add-btn')) {
		renderAddButton(host, source.trimEnd().split('\n').length, onAdd, '+ Add a card');
	} else if (onNewRow) {
		renderNewRowButton(host, onNewRow, placing);
	}
}
