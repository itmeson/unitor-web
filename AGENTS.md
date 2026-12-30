# Unitor web app — notes for future agents

## What this is
A small static web app (TypeScript + esbuild, no framework) that renders
dimensional-analysis chains as factor cards with color-matched unit
cancellation. Shipped as `index.html` + `styles.css` + `dist/app.js`. No
backend.

Start by reading, in order:
1. `README.md` — user-facing overview and input syntax
2. `CONTEXT.md` — core data flow, cancellation model, key types
3. `TODO.md` — current backlog and design discussions for future features

## Environment & tooling
- Node.js 16 or newer; npm.
- Bundler: esbuild, configured in `esbuild.config.mjs` (dev server + prod
  bundle).
- TypeScript with `strict` and `noUncheckedIndexedAccess`; targets ES2020
  with DOM libs.
- Linter: flat-config ESLint (`eslint.config.mts`).

### Scripts
- `npm run dev` — esbuild watch + static server on `127.0.0.1:5173`.
- `npm run build` — typecheck then produce `dist/app.js` for release.
- `npm run typecheck` — tsc --noEmit.
- `npm run test` — bundles `src/harness.ts` and runs it under node.
- `npm run test:update-corpus` — rewrites `src/corpus-snapshot.ts` from
  current parser behaviour. Only run this after reading a failing
  corpus diff and confirming each moved entry was meant to move.
- `npm run lint` — ESLint over the repo.

## File & folder conventions
- `src/app.ts` is the DOM entry point: persistence, share link, flip
  wiring. Keep DOM-touching code contained to `app.ts`, `render.ts` and
  `card-editor.ts`.
- `src/render.ts` draws the cards. It is a pure function of the source
  string; no global state.
- `src/card-editor.ts` is on-card editing: one floating pair of inputs
  (top and bottom of the fraction), kept outside `#preview` because that
  is rebuilt on every keystroke. Its pure half is `src/card-ops.ts`. The
  source string is still the only document; a card edit replaces one
  line of it. Labels work the same way, with an input of their own.
- `src/docs-copy.ts` writes the cards as HTML for pasting into Google
  Docs. The markup is what Docs was seen to accept, by hand, in December
  2026. Paste into a real Doc after changing it; the harness can't tell.
- `src/normalize.ts` repairs pasted typography (U+2212, ×, superscripts,
  NBSP). Wired to `paste` events only (textarea and card inputs) — never to `input`,
  because the preview re-parses on every keystroke and `.2` is a prefix
  of `.25`, so rewriting during typing would corrupt input mid-word.
- `tidyLine` / `tidyDocument` in `parser.ts` canonicalise spacing
  textually. Do not reimplement them by parsing and re-serializing: that
  would turn `3*10^8 m/s` into `300000000 m/s` and destroy the notation
  students are learning to write.
- `src/diagnostics.ts` turns parse failures into student-facing
  messages and suggested one-line fixes. Every rule in it is a
  heuristic about intent, not a fact about the grammar — that is why it
  lives apart from the parser. It imports only `./expression`, never
  `./parser`, to avoid an import cycle; the parser passes in the parts
  it already split.
- `src/parser.ts`, `src/compute.ts`, `src/format.ts`, `src/expression.ts`
  are the pure core. They must continue to import nothing from the DOM
  or browser runtime so the test harness can run them under node.
- `src/harness.ts` is the test harness. Add cases here when you change
  parser / compute / format / expression behavior.
- `src/corpus.ts` is the regression fixture: every documented example
  plus the cases the syntax revision should and shouldn't change. Add
  entries; never renumber existing `id`s.
- `src/corpus-snapshot.ts` is GENERATED. Never hand-edit it. It records
  what the parser currently does with each corpus entry, so a grammar
  change shows up as a reviewable diff.
- `dist/` is build output. Do not commit.
- `scripts/run-harness.mjs` bundles and runs the harness.

## Coding conventions
- Tabs, single quotes, trailing semicolons (match existing files).
- No dependencies beyond dev tooling. Adding a runtime dependency is a
  design decision worth raising first.
- When editing pure-core files, prefer adding a harness case over
  launching the dev server.
- Comments explain intent ("why"), not mechanics.

## Agent do / don't
**Do**
- Read `CONTEXT.md` before making architectural changes.
- Keep the pure-core / render / app layering intact.
- Add harness coverage when changing parser/compute/format semantics.
- When adding or rewording a diagnostic, add a case to
  `DIAGNOSTIC_CASES` in `harness.ts`. The corpus fixture pins only the
  error `code`, so message wording is covered *only* by that table.
- Make sure any new suggested fix actually parses — there is a harness
  test for exactly this, because a fix that doesn't work teaches a
  student the tool is unreliable.
- Update `TODO.md` when a listed item is finished.

**Don't**
- Hand-edit `src/corpus-snapshot.ts`, or run
  `npm run test:update-corpus` to make a red test go green without
  first reading what moved. A corpus entry that changes without an
  `expectedToChange` tag is a regression, not a stale snapshot.
- Pull in a frontend framework (React, Vue, etc.).
- Add a backend or server-side code.
- Commit `dist/` or `node_modules/`.
- Re-introduce Obsidian-specific imports or build steps — the Obsidian
  plugin is a separate artifact and is not maintained from this repo.
