/**
 * On-card editing: the DOM half of `card-ops.ts`.
 *
 * There is one pair of inputs for the whole page, laid out as a fraction.
 * It floats over the card being edited, covering it, and is never
 * detached, because the cards are rebuilt on every keystroke and inputs
 * inside them would lose focus, IME composition and (on phones) the
 * keyboard.
 *
 * Labels work the same way with one input of their own. Typing a label
 * can't change the calculation, so the document is left alone until it
 * is finished.
 */

import {
	Committed,
	Draft,
	LabelTarget,
	appendIndex,
	cardLines,
	commitDraft,
	draftPreview,
	draftSource,
	firstRowDraft,
	getLabel,
	isWholeRow,
	joinFields,
	labelLine,
	locateLabel,
	newChainDraft,
	newDraft,
	newRowDraft,
	openDraft,
	rowLabelPreview,
	setLabel,
	splitFields,
} from './card-ops';
import { normalizeSource, describeNormalization } from './normalize';

export type Where = 'top' | 'bottom';

export interface CardEditorDeps {
	/** Holds the rendered cards; emptied on each render. */
	preview: HTMLElement;
	/** Positioned, scrolling ancestor of both `preview` and `fields`. */
	stage: HTMLElement;
	/** The floating fraction holding `top` and `bottom`. */
	fields: HTMLElement;
	top: HTMLInputElement;
	bottom: HTMLInputElement;
	/** The floating input for whichever label is open. */
	labelInput: HTMLInputElement;
	getSource: () => string;
	/** Store the document mid-edit and redraw. */
	update: (source: string) => void;
	/** Store the finished document as one undoable step, and redraw. */
	finish: (before: string, after: string) => void;
	notify: (message: string) => void;
}

export interface CardEditor {
	open: (line: number, where?: Where) => void;
	add: (line: number) => void;
	/** Open a new card in a new row, above the row at `before` or last. */
	addRow: (before?: number) => void;
	openLabel: (target: LabelTarget) => void;
	/** End any edit in progress; translates a drawn line number. */
	commit: () => Committed['map'];
	/** What to draw instead of the source, while a card is open. */
	previewSource: () => string | null;
	/** Re-seat the input after the cards were redrawn. */
	place: () => void;
	/** Move keyboard focus to a card, without opening it. */
	focusCard: (line: number) => void;
}

/** `row` is set when the label is all there is of a row not yet added. */
type OpenLabel = LabelTarget & { row?: Draft };

export function createCardEditor(deps: CardEditorDeps): CardEditor {
	const { preview, stage, fields, top, bottom, labelInput } = deps;
	const ruler = document.createElement('canvas').getContext('2d');
	let draft: Draft | null = null;
	let before = '';
	/** The open label. Never set at the same time as `draft`. */
	let label: OpenLabel | null = null;

	const wrapFor = (line: number): HTMLElement | null =>
		preview.querySelector(`.dimensional-card-wrap[data-source-line="${line}"]`);

	function focusField(field: HTMLInputElement): void {
		field.focus({ preventScroll: true });
		field.setSelectionRange(field.value.length, field.value.length);
	}

	function begin(next: Draft | null, source: string, where: Where = 'top'): void {
		if (!next) return;
		draft = next;
		before = source;
		const text = splitFields(next.text);
		top.value = text.top;
		bottom.value = text.bottom;
		fields.hidden = false;
		deps.update(draftSource(next));
		focusField(where === 'bottom' ? bottom : top);
		wrapFor(next.line)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}

	function close(text?: string): Committed['map'] {
		if (label) return closeLabel(labelInput.value);
		if (!draft) return (l) => l;
		const done = commitDraft(text === undefined ? draft : { ...draft, text });
		// Cleared first: hiding the fields fires focusout, which commits.
		draft = null;
		fields.hidden = true;
		deps.finish(before, done.source);
		return done.map;
	}

	function cancel(): void {
		if (!draft) return;
		draft = null;
		fields.hidden = true;
		deps.finish(before, before);
	}

	function focusCard(line: number): void {
		const target =
			wrapFor(line)?.querySelector<HTMLElement>('.dimensional-card') ??
			preview.querySelector<HTMLElement>(`.dimensional-add-btn[data-insert-line="${line}"]`) ??
			preview.querySelector<HTMLElement>('.dimensional-add-btn');
		target?.focus();
	}

	function open(line: number, where?: Where): void {
		if (draft?.line === line) {
			focusField(where === 'bottom' ? bottom : top);
			return;
		}
		const target = close()(line);
		const source = deps.getSource();
		begin(openDraft(source, target), source, where);
	}

	function add(line: number): void {
		// "Add a card" under a new row whose label was left empty.
		if (label?.row && labelInput.value.trim() === '' && line === label.line + 1) {
			toFirstCard(label.row);
			return;
		}
		const target = close()(line);
		const source = deps.getSource();
		begin(newDraft(source, target), source);
	}

	function addRow(before?: number): void {
		const map = close();
		const source = deps.getSource();
		begin(
			before === undefined ? newChainDraft(source) : newRowDraft(source, map(before)),
			source
		);
	}

	const labelFor = ({ kind, line }: LabelTarget): HTMLElement | null =>
		preview.querySelector(`[data-label="${kind}"][data-label-line="${line}"]`);

	function openLabel(target: LabelTarget): void {
		// A row that so far is only an empty open card isn't in the document,
		// and closing the card would discard it. Label it as it stands.
		const blank = draft && isWholeRow(draft) ? draft : null;
		if (target.kind === 'row' && blank?.original === null && target.line === blank.line) {
			draft = null;
			fields.hidden = true;
			beginLabel({ ...target, row: blank });
			return;
		}
		const line = close()(target.line);
		const source = deps.getSource();
		if (target.kind === 'row' && source.trim() === '') {
			beginLabel({ kind: 'row', line: 0, row: firstRowDraft(source) });
			return;
		}
		// Clearing a row's only card and then leaving it deletes the row.
		if (blank && target.line === blank.line) return;
		const found = locateLabel(source, { ...target, line });
		if (found) beginLabel(found);
	}

	function beginLabel(next: OpenLabel): void {
		label = next;
		const source = deps.getSource();
		labelInput.value = next.row ? '' : getLabel(source, next);
		labelInput.placeholder = next.kind === 'row' ? 'Label for this row' : 'Label';
		labelInput.classList.toggle('is-row', next.kind === 'row');
		labelInput.hidden = false;
		deps.update(source);
		const slot = labelFor(next);
		const name = next.row ? 'Add a label to this row' : slot?.getAttribute('aria-label');
		labelInput.setAttribute('aria-label', name ?? 'Label');
		focusField(labelInput);
		slot?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}

	/** `text` is the finished label, or null to leave it as it was. */
	function closeLabel(text: string | null): Committed['map'] {
		if (!label) return (l) => l;
		const source = deps.getSource();
		const { row } = label;
		const wanted = text?.trim() ?? '';
		const done = row
			? commitDraft({ ...row, text: wanted && labelLine(wanted, 'row') })
			: text === null
				? null
				: setLabel(source, label, text);
		label = null;
		labelInput.hidden = true;
		deps.finish(source, done?.source ?? source);
		return done?.map ?? ((l) => l);
	}

	/** Leave an unfinished row label for the row's first card. */
	function toFirstCard(row: Draft): void {
		label = null;
		labelInput.hidden = true;
		begin({ ...row, text: '' }, deps.getSource());
	}

	function float(node: HTMLElement, over: HTMLElement): void {
		const s = stage.getBoundingClientRect();
		const c = over.getBoundingClientRect();
		node.style.left = `${c.left - s.left + stage.scrollLeft}px`;
		node.style.top = `${c.top - s.top + stage.scrollTop}px`;
		node.style.width = `${c.width}px`;
		node.style.height = `${c.height}px`;
	}

	function placeLabel(): void {
		const slot = label && labelFor(label);
		if (!slot) return;
		slot.classList.add('is-editing');
		if (ruler) {
			ruler.font = getComputedStyle(labelInput).font;
			const text = labelInput.value || labelInput.placeholder;
			slot.style.setProperty('--edit-width', `${Math.ceil(ruler.measureText(text).width)}px`);
		}
		float(labelInput, slot);
	}

	function place(): void {
		placeLabel();
		if (!draft) return;
		const wrap = wrapFor(draft.line);
		const card = wrap?.querySelector<HTMLElement>('.dimensional-card');
		if (!wrap || !card) return;
		wrap.classList.add('is-editing');
		if (ruler) {
			ruler.font = getComputedStyle(top).font;
			const widest = Math.max(
				...[top, bottom].map((f) => ruler.measureText(f.value || f.placeholder).width)
			);
			card.style.setProperty('--edit-width', `${Math.ceil(widest)}px`);
		}
		// Half-typed input isn't a mistake yet; hold the complaint until
		// the edit is finished.
		preview
			.querySelector<HTMLElement>(`.dimensional-error[data-source-line="${draft.line}"]`)
			?.setAttribute('hidden', '');
		float(fields, card);
	}

	function onInput(): void {
		if (!draft) return;
		if (bottom.value === '') {
			// Same rule as the text syntax: a "/" starts the denominator
			// once a number follows it, and otherwise belongs to a unit
			// (mile/hr). So "1609 meters / 1 mile" typed straight through
			// lands in the right places.
			const typed = splitFields(top.value);
			if (typed.bottom !== '') {
				top.value = typed.top;
				bottom.value = typed.bottom;
				focusField(bottom);
			}
		}
		draft = { ...draft, text: joinFields({ top: top.value, bottom: bottom.value }) };
		deps.update(draftSource(draft));
	}

	function onTab(ev: KeyboardEvent): void {
		if (!draft) return;
		// Top, then bottom, then the next card.
		const blank = draft.text.trim() === '';
		if (ev.target === (ev.shiftKey ? bottom : top) && !blank) {
			ev.preventDefault();
			focusField(ev.shiftKey ? top : bottom);
			return;
		}
		const { line } = draft;
		const at = close()(line);
		const source = deps.getSource();
		const cards = cardLines(source);
		const next = ev.shiftKey
			? cards.filter((l) => l < at).pop()
			: cards.find((l) => (blank ? l >= at : l > at));
		if (next !== undefined) {
			ev.preventDefault();
			open(next, ev.shiftKey ? 'bottom' : 'top');
		} else if (!ev.shiftKey && !blank) {
			ev.preventDefault();
			add(appendIndex(source, at));
		} else {
			// An empty last card: let Tab leave, or the keyboard is trapped.
			const row = appendIndex(source, Math.max(0, blank ? at - 1 : at));
			preview
				.querySelector<HTMLElement>(`.dimensional-add-btn[data-insert-line="${row}"]`)
				?.focus();
		}
	}

	fields.addEventListener('input', onInput);
	fields.addEventListener('focusout', (ev) => {
		// Going from a card to a label, this comes after the label opened,
		// and must not close it.
		if (draft && !fields.contains(ev.relatedTarget as Node | null)) close();
	});
	// Pressing the bar or the padding shouldn't end the edit.
	fields.addEventListener('mousedown', (ev) => {
		if (!(ev.target instanceof HTMLInputElement)) ev.preventDefault();
	});
	fields.addEventListener('keydown', (ev) => {
		if (!draft || ev.isComposing) return;
		const { line } = draft;
		if (ev.key === 'Enter') {
			ev.preventDefault();
			focusCard(close()(line));
		} else if (ev.key === 'Escape') {
			ev.preventDefault();
			cancel();
			focusCard(line);
		} else if (ev.key === 'Tab') {
			onTab(ev);
		} else if (ev.key === 'ArrowDown' && ev.target === top) {
			ev.preventDefault();
			focusField(bottom);
		} else if (ev.key === 'ArrowUp' && ev.target === bottom) {
			ev.preventDefault();
			focusField(top);
		} else if (ev.key === 'Backspace' && ev.target === bottom && bottom.value === '') {
			ev.preventDefault();
			focusField(top);
		} else if (ev.key === '/' && ev.target === top && top.value.trim() === '') {
			// Nothing on top: "/ 5 km" means 1 over 5 km.
			ev.preventDefault();
			focusField(bottom);
		}
	});
	fields.addEventListener('paste', (ev) => {
		const input = ev.target as HTMLInputElement;
		const raw = ev.clipboardData?.getData('text/plain');
		if (!raw || !draft) return;
		const result = normalizeSource(raw.replace(/\r\n?/g, '\n').trim());
		const note = describeNormalization(result);
		if (result.text.includes('\n')) {
			// Several lines become several cards.
			ev.preventDefault();
			const a = input.value.slice(0, input.selectionStart ?? 0);
			const b = input.value.slice(input.selectionEnd ?? 0);
			const merged = a + result.text + b;
			// A last pasted line with its own denominator replaces ours.
			const keepsBottom =
				bottom.value.trim() !== '' &&
				splitFields(merged.split('\n').pop() ?? '').bottom === '';
			close(
				input === top
					? merged + (keepsBottom ? ` / ${bottom.value.trim()}` : '')
					: joinFields({ top: top.value, bottom: merged })
			);
		} else if (result.text !== raw) {
			ev.preventDefault();
			if (!document.execCommand('insertText', false, result.text)) {
				input.setRangeText(result.text, input.selectionStart ?? 0, input.selectionEnd ?? 0, 'end');
				onInput();
			}
		}
		if (note) deps.notify(note);
	});

	labelInput.addEventListener('input', placeLabel);
	labelInput.addEventListener('focusout', () => closeLabel(labelInput.value));
	labelInput.addEventListener('keydown', (ev) => {
		if (!label || ev.isComposing) return;
		if (ev.key !== 'Enter' && ev.key !== 'Escape' && ev.key !== 'Tab') return;
		const { kind, line, row } = label;
		if (row && ev.key !== 'Escape' && labelInput.value.trim() === '') {
			ev.preventDefault();
			toFirstCard(row);
			return;
		}
		const at = closeLabel(ev.key === 'Escape' ? null : labelInput.value)(line);
		const slot = labelFor({ kind, line: at });
		// A row with only a label is waiting for its first card.
		if (ev.key === 'Enter' && slot?.nextElementSibling?.matches('.is-empty-row')) add(at + 1);
		else if (slot) slot.focus();
		else focusCard(at);
		// Tab carries on from the label to whatever comes after it.
		if (ev.key !== 'Tab') ev.preventDefault();
	});

	// Keep focus while pressing anything among the cards. Otherwise blur
	// would commit and redraw between mousedown and mouseup, removing the
	// very thing being clicked; the click handlers commit instead.
	preview.addEventListener('mousedown', (ev) => {
		if (draft || label) ev.preventDefault();
	});
	preview.addEventListener('click', (ev) => {
		const target = ev.target as HTMLElement;
		if (target.closest('button')) return;
		const wrap = target.closest<HTMLElement>('.dimensional-card-wrap[data-source-line]');
		if (wrap) {
			open(
				Number(wrap.dataset['sourceLine']),
				target.closest('.dimensional-den') ? 'bottom' : 'top'
			);
		}
		else close();
	});
	preview.addEventListener('keydown', (ev) => {
		const target = ev.target as HTMLElement;
		if (ev.key !== 'Enter' && ev.key !== ' ') return;
		if (!target.classList.contains('dimensional-card')) return;
		const wrap = target.closest<HTMLElement>('[data-source-line]');
		if (!wrap) return;
		ev.preventDefault();
		open(Number(wrap.dataset['sourceLine']));
	});
	window.addEventListener('resize', place);

	return {
		open,
		add,
		addRow,
		openLabel,
		commit: () => close(),
		previewSource: () =>
			draft ? draftPreview(draft) : label?.row ? rowLabelPreview(label.row) : null,
		place,
		focusCard,
	};
}
