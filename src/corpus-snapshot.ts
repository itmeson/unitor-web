/**
 * GENERATED FILE — do not edit by hand.
 *
 * Snapshot of what the parser and compute step currently do with
 * every entry in `corpus.ts`. Regenerate with:
 *
 *   npm run test:update-corpus
 *
 * Only regenerate after reading the failing diff from `npm test` and
 * confirming each moved entry was supposed to move. An entry that
 * changes without an `expectedToChange` tag in corpus.ts is a
 * regression, and rerunning this script would bury it.
 */

export const CORPUS_SNAPSHOT: Record<string, string[]> = {
	"readme-speed-block": [
		"block 0 @line 0",
		"  L1 #speed in miles per hour: 30 mile~0*hr^-1~1",
		"  L2: 1609 meters / 1 mile~0",
		"  L3: 1 hr~1 / 60 min~2",
		"  L4: 1 min~2 / 60 sec",
		"  resultLabel: speed in meters per sec",
		"  = 13.408333333333333 meters*sec^-1",
	],
	"context-basic-km": [
		"block 0 @line 0",
		"  L0: 5 km",
		"  = 5 km",
	],
	"context-accel": [
		"block 0 @line 0",
		"  L0: 9.8 m*s^-2",
		"  = 9.8 m*s^-2",
	],
	"context-sci-notation": [
		"block 0 @line 0",
		"  L0: 300000000 {3 × 10⁸} m*s^-1",
		"  = 300000000 m*s^-1",
	],
	"context-compound-units": [
		"block 0 @line 0",
		"  L0: 0.5 kg*m^2*s^-2",
		"  = 0.5 kg*m^2*s^-2",
	],
	"context-fraction-km-mi": [
		"block 0 @line 0",
		"  L0: 1.609 km / 1 mi",
		"  = 1.609 km*mi^-1",
	],
	"context-fraction-joule": [
		"block 0 @line 0",
		"  L0: 1 J / 1 kg*m^2*s^-2",
		"  = 1 J*s^2*kg^-1*m^-2",
	],
	"context-fraction-hr-s": [
		"block 0 @line 0",
		"  L0: 1 hr / 3600 s",
		"  = 0.0002777777777777778 hr*s^-1",
	],
	"context-bare-one-numerator": [
		"block 0 @line 0",
		"  L0: 1 (dimensionless) / 5 km",
		"  = 0.2 km^-1",
	],
	"context-expr-sphere": [
		"block 0 @line 0",
		"  L0: 514.7185403641517 {4·π·6.4²} m^2",
		"  = 514.7185403641517 m^2",
	],
	"context-expr-c-squared": [
		"block 0 @line 0",
		"  L0: 90000000000000000 {(3 × 10⁸)²} m^2*s^-2",
		"  = 90000000000000000 m^2*s^-2",
	],
	"context-labelled-card": [
		"block 0 @line 0",
		"  L1 #surface area of Earth: 514.7185403641517 {4·π·6.4²} m^2",
		"  = 514.7185403641517 m^2",
	],
	"context-result-label": [
		"block 0 @line 0",
		"  L0: 5 km",
		"  L1: 1 hr / 3600 s",
		"  resultLabel: speed in km/s",
		"  = 0.001388888888888889 km*hr*s^-1",
	],
	"tutorial-inch-foot": [
		"block 0 @line 0",
		"  L0: 12 inch / 1 foot",
		"  = 12 inch*foot^-1",
	],
	"tutorial-miles-hour": [
		"block 0 @line 0",
		"  L0: 21 miles*hour^-1",
		"  = 21 miles*hour^-1",
	],
	"tutorial-meter-sec": [
		"block 0 @line 0",
		"  L0: 9.39 meter*sec^-1",
		"  = 9.39 meter*sec^-1",
	],
	"tutorial-m-per-s": [
		"block 0 @line 0",
		"  L0: 6 m*s^-1",
		"  = 6 m*s^-1",
	],
	"tutorial-seconds": [
		"block 0 @line 0",
		"  L0: 30 s",
		"  = 30 s",
	],
	"tutorial-meters-sec": [
		"block 0 @line 0",
		"  L0: 13.4 meters*sec^-1",
		"  = 13.4 meters*sec^-1",
	],
	"todo-negative-exponent-serialization": [
		"block 0 @line 0",
		"  L0: 60 s^-1",
		"  = 60 s^-1",
	],
	"doc-split-on-dashes": [
		"block 0 @line 0",
		"  L0: 5 km",
		"  L1: 1 hr / 3600 s",
		"  = 0.001388888888888889 km*hr*s^-1",
		"block 1 @line 3",
		"  L3: 30 mile~0*hr^-1",
		"  L4: 1609 meters / 1 mile~0",
		"  = 48270 meters*hr^-1",
	],
	"doc-split-on-blank-lines": [
		"block 0 @line 0",
		"  L0: 5 km",
		"  L1: 1 hr / 3600 s",
		"  = 0.001388888888888889 km*hr*s^-1",
		"block 1 @line 4",
		"  L4: 30 mile~0*hr^-1",
		"  L5: 1609 meters / 1 mile~0",
		"  = 48270 meters*hr^-1",
	],
	"doc-single-blank-line-keeps-one-block": [
		"block 0 @line 0",
		"  L0: 5 km",
		"  L2: 1 hr / 3600 s",
		"  = 0.001388888888888889 km*hr*s^-1",
	],
	"doc-partial-cancellation": [
		"block 0 @line 0",
		"  L0: 5 m^2~0",
		"  L1: 1 (dimensionless) / 2 m~0",
		"  = 2.5 m",
	],
	"doc-repeated-symbol-cancellation": [
		"block 0 @line 0",
		"  L0: 5 m~0",
		"  L1: 1 (dimensionless) / 2 m~0",
		"  L2: 3 m~1",
		"  L3: 1 (dimensionless) / 4 m~1",
		"  = 1.875 (dimensionless)",
	],
	"doc-error-recovery": [
		"block 0 @line 0",
		"  L0: 5 km",
		"  L2: 1 hr / 3600 s",
		"  error L2: [not-a-quantity]",
		"  = 0.001388888888888889 km*hr*s^-1",
	],
	"doc-label-cleared-by-blank-line": [
		"block 0 @line 0",
		"  L2: 5 km",
		"  = 5 km",
	],
	"doc-empty": [
		"(no blocks)",
	],
	"doc-only-a-label": [
		"block 0 @line 0",
		"  resultLabel: just a label",
		"  = 1 (dimensionless)",
	],
	"doc-row-label": [
		"block 0 @line 0 ##Trip",
		"  L2 #speed: 30 mile*hr^-1",
		"  resultLabel: answer",
		"  = 30 mile*hr^-1",
		"block 1 @line 5 ##Second",
		"  L7: 5 km",
		"  = 5 km",
	],
	"doc-row-label-without-cards": [
		"block 0 @line 0 ##Trip",
		"  = 1 (dimensionless)",
		"block 1 @line 2",
		"  L2: 5 km",
		"  = 5 km",
	],
	"doc-double-hash-below-first-line": [
		"block 0 @line 0",
		"  L0: 5 km",
		"  L2 ## not a row label: 1 hr / 60 min",
		"  = 0.08333333333333333 km*hr*min^-1",
	],
	"change-no-space-before-unit": [
		"block 0 @line 0",
		"  L0: 5 km",
		"  = 5 km",
	],
	"change-implicit-one-denominator": [
		"block 0 @line 0",
		"  L0: 60 mi*hr^-1",
		"  = 60 mi*hr^-1",
	],
	"change-space-left-of-slash-only": [
		"block 0 @line 0",
		"  L0: 1 hr / 60 min",
		"  = 0.016666666666666666 hr*min^-1",
	],
	"change-space-right-of-slash-only": [
		"block 0 @line 0",
		"  L0: 1 hr / 60 min",
		"  = 0.016666666666666666 hr*min^-1",
	],
	"change-leading-decimal-point": [
		"block 0 @line 0",
		"  L0: 0.2 m*s^-1",
		"  = 0.2 m*s^-1",
	],
	"change-leading-decimal-negative": [
		"block 0 @line 0",
		"  L0: -0.5 m",
		"  = -0.5 m",
	],
	"change-leading-decimal-exponent": [
		"block 0 @line 0",
		"  L0: 50 m",
		"  = 50 m",
	],
	"change-bare-expression": [
		"block 0 @line 0",
		"  L0: 514.7185403641517 {4·π·6.4²} m^2",
		"  = 514.7185403641517 m^2",
	],
	"change-parenthesised-expression": [
		"block 0 @line 0",
		"  L0: 1098.0662194435238 {(4/3)·π·6.4³} m^3",
		"  = 1098.0662194435238 m^3",
	],
	"change-value-level-division": [
		"block 0 @line 0",
		"  L0: 1 (dimensionless) / 2 m",
		"  = 0.5 m^-1",
	],
	"change-empty-numerator": [
		"block 0 @line 0",
		"  L0: 1 (dimensionless) / 5 km",
		"  = 0.2 km^-1",
	],
	"change-bare-unit-card": [
		"block 0 @line 0",
		"  error L1: [missing-value] +fix",
		"  = 1 (dimensionless)",
	],
	"change-unicode-minus": [
		"block 0 @line 0",
		"  error L1: [non-ascii-character] +fix",
		"  = 1 (dimensionless)",
	],
	"change-trailing-decimal-point": [
		"block 0 @line 0",
		"  L0: 2 m",
		"  = 2 m",
	],
	"change-comma-thousands-separator": [
		"block 0 @line 0",
		"  error L1: [comma-in-number] +fix",
		"  = 1 (dimensionless)",
	],
	"change-leading-plus-reserved": [
		"block 0 @line 0",
		"  error L1: [addition-not-supported]",
		"  = 1 (dimensionless)",
	],
	"guard-leading-minus-reserved": [
		"block 0 @line 0",
		"  L0: 60 mi*hr^-1",
		"  error L2: [addition-not-supported]",
		"  = 60 mi*hr^-1",
	],
	"guard-negative-value-still-parses": [
		"block 0 @line 0",
		"  L0: -5 m",
		"  = -5 m",
	],
	"guard-space-inside-unit": [
		"block 0 @line 0",
		"  error L1: [bad-unit-expression]",
		"  = 1 (dimensionless)",
	],
	"guard-leading-constant": [
		"block 0 @line 0",
		"  error L1: [value-needs-grouping] +fix",
		"  = 1 (dimensionless)",
	],
	"guard-vulgar-fraction": [
		"block 0 @line 0",
		"  error L1: [non-ascii-character] +fix",
		"  = 1 (dimensionless)",
	],
	"guard-middle-dot-multiplier": [
		"block 0 @line 0",
		"  error L1: [non-ascii-character] +fix",
		"  = 1 (dimensionless)",
	],
	"guard-non-ascii-digits": [
		"block 0 @line 0",
		"  error L1: [non-ascii-character]",
		"  = 1 (dimensionless)",
	],
	"guard-two-line-level-divisions": [
		"block 0 @line 0",
		"  error L1: [too-many-divisions]",
		"  = 1 (dimensionless)",
	],
	"guard-unclosed-backtick": [
		"block 0 @line 0",
		"  error L1: [unclosed-backtick]",
		"  = 1 (dimensionless)",
	],
	"guard-prose-line": [
		"block 0 @line 0",
		"  error L1: [not-a-quantity]",
		"  = 1 (dimensionless)",
	],
	"guard-unit-only-garbage": [
		"block 0 @line 0",
		"  error L1: [bad-unit-expression]",
		"  = 1 (dimensionless)",
	],
	"guard-empty-unit-exponent": [
		"block 0 @line 0",
		"  error L1: [bad-unit-expression]",
		"  = 1 (dimensionless)",
	],
};
