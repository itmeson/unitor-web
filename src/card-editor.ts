/**
 * On-card editing: the DOM half of `card-ops.ts`.
 *
 * There is one <input> for the whole page. It floats over the card being
 * edited and is never detached, because the cards are rebuilt on every
 * keystroke and an input inside them would lose focus, IME composition
 * and (on phones) the keyboard.
 */

import {
	Committed,
	Draft,
	appendIndex,
	cardLines,
	commitDraft,
	draftPreview,
	draftSource,
	newChainDraft,
	newDraft,
	openDraft,
} from './card-ops';
import { normalizeSource, describeNormalization } from './normalize';

export interface CardEditorDeps {
	/** Holds the rendered cards; emptied on each render. */
	preview: HTMLElement;
	/** Positioned, scrolling ancestor of both `preview` and `input`. */
	stage: HTMLElement;
	input: HTMLInputElement;
	getSource: () => string;
	/** Store the document mid-edit and redraw. */
	update: (source: string) => void;
	/** Store the finished document as one undoable step, and redraw. */
	finish: (before: string, after: string) => void;
	notify: (message: string) => void;
}

export interface CardEditor {
	open: (line: number) => void;
	add: (line: number) => void;
	/** Open a new card in a new row below the others. */
	addRow: () => void;
	/** End any edit in progress; translates a drawn line number. */
	commit: () => Committed['map'];
	/** What to draw instead of the source, while a card is open. */
	previewSource: () => string | null;
	/** Re-seat the input after the cards were redrawn. */
	place: () => void;
	/** Line last edited, so inserts go to the chain in use. */
	lastLine: () => number | undefined;
}

export function createCardEditor(deps: CardEditorDeps): CardEditor {
	const { preview, stage, input } = deps;
	let draft: Draft | null = null;
	let before = '';
	let last: number | undefined;

	const wrapFor = (line: number): HTMLElement | null =>
		preview.querySelector(`.dimensional-card-wrap[data-source-line="${line}"]`);

	function begin(next: Draft | null, source: string): void {
		if (!next) return;
		draft = next;
		before = source;
		last = next.line;
		input.value = next.text;
		input.hidden = false;
		deps.update(draftSource(next));
		input.focus({ preventScroll: true });
		input.setSelectionRange(input.value.length, input.value.length);
		wrapFor(next.line)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}

	function close(text?: string): Committed['map'] {
		if (!draft) return (l) => l;
		const done = commitDraft(text === undefined ? draft : { ...draft, text });
		// Cleared first: hiding the input fires blur, which commits.
		draft = null;
		input.hidden = true;
		deps.finish(before, done.source);
		return done.map;
	}

	function cancel(): void {
		if (!draft) return;
		draft = null;
		input.hidden = true;
		deps.finish(before, before);
	}

	function focusCard(line: number): void {
		const target =
			wrapFor(line)?.querySelector<HTMLElement>('.dimensional-card') ??
			preview.querySelector<HTMLElement>('.dimensional-add-btn');
		target?.focus();
	}

	function open(line: number): void {
		if (draft?.line === line) {
			input.focus();
			return;
		}
		const target = close()(line);
		const source = deps.getSource();
		begin(openDraft(source, target), source);
	}

	function add(line: number): void {
		const target = close()(line);
		const source = deps.getSource();
		begin(newDraft(source, target), source);
	}

	function addRow(): void {
		close();
		const source = deps.getSource();
		begin(newChainDraft(source), source);
	}

	function place(): void {
		if (!draft) return;
		const wrap = wrapFor(draft.line);
		const card = wrap?.querySelector<HTMLElement>('.dimensional-card');
		if (!wrap || !card) return;
		wrap.classList.add('is-editing');
		card.style.setProperty('--edit-width', `${Math.max(10, input.value.length + 2)}ch`);
		// Half-typed input isn't a mistake yet; hold the complaint until
		// the edit is finished.
		preview
			.querySelector<HTMLElement>(`.dimensional-error[data-source-line="${draft.line}"]`)
			?.setAttribute('hidden', '');
		const s = stage.getBoundingClientRect();
		const c = card.getBoundingClientRect();
		input.style.left = `${c.left - s.left + stage.scrollLeft}px`;
		input.style.width = `${c.width}px`;
		input.style.top = `${c.bottom - s.top + stage.scrollTop - input.offsetHeight}px`;
	}

	function onInput(): void {
		if (!draft) return;
		draft = { ...draft, text: input.value };
		deps.update(draftSource(draft));
	}

	function onTab(ev: KeyboardEvent): void {
		if (!draft) return;
		const { line } = draft;
		const blank = input.value.trim() === '';
		const at = close()(line);
		const source = deps.getSource();
		const cards = cardLines(source);
		const next = ev.shiftKey
			? cards.filter((l) => l < at).pop()
			: cards.find((l) => (blank ? l >= at : l > at));
		if (next !== undefined) {
			ev.preventDefault();
			open(next);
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

	input.addEventListener('input', onInput);
	input.addEventListener('blur', () => void close());
	input.addEventListener('keydown', (ev) => {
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
		}
	});
	input.addEventListener('paste', (ev) => {
		const raw = ev.clipboardData?.getData('text/plain');
		if (!raw || !draft) return;
		const result = normalizeSource(raw.replace(/\r\n?/g, '\n').trim());
		const note = describeNormalization(result);
		if (result.text.includes('\n')) {
			// Several lines become several cards.
			ev.preventDefault();
			const a = input.value.slice(0, input.selectionStart ?? 0);
			const b = input.value.slice(input.selectionEnd ?? 0);
			close(a + result.text + b);
		} else if (result.text !== raw) {
			ev.preventDefault();
			if (!document.execCommand('insertText', false, result.text)) {
				input.setRangeText(result.text, input.selectionStart ?? 0, input.selectionEnd ?? 0, 'end');
				onInput();
			}
		}
		if (note) deps.notify(note);
	});

	// Keep focus while pressing anything among the cards. Otherwise blur
	// would commit and redraw between mousedown and mouseup, removing the
	// very thing being clicked; the click handlers commit instead.
	preview.addEventListener('mousedown', (ev) => {
		if (draft) ev.preventDefault();
	});
	preview.addEventListener('click', (ev) => {
		const target = ev.target as HTMLElement;
		if (target.closest('button')) return;
		const wrap = target.closest<HTMLElement>('.dimensional-card-wrap[data-source-line]');
		if (wrap) open(Number(wrap.dataset['sourceLine']));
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
		commit: () => close(),
		previewSource: () => (draft ? draftPreview(draft) : null),
		place,
		lastLine: () => last,
	};
}
