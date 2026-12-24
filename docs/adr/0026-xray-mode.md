# 26. X-ray mode: the first screen, peeled into three layers

Status: accepted (extends ADR 23; the look, tokens and reduced-motion rules of ADR 20 still apply).

## Context

The site is built with care (prerendering, incremental hydration, true RTL, written decisions), but a recruiter only sees a simple page. The owner wanted visitors to see how it is built instead of reading about it, without making the site busier for everyone else. A first mockup that outlined every section with component names and hydration times read as a debugging tool: too much jargon, and "hydrated at 20 s" (time since the page opened) looked like slowness. The owner chose a second mockup: the first screen comes apart into three layers, each explained in one plain sentence, and asked for a quieter button.

## Decisions

- **A dialog, not a live overlay.** `app-xray` is a native `<dialog>` that redraws the first screen from the content store (name, headline, availability, the same computed figures as the hero, now shared in `core/hero-facts.ts`) as three stacked layers: content on top, components in the middle, design at the bottom. A moment after opening they come apart in 3D (CSS transforms only, no library); the rotation reads `--dir-sign`, so it mirrors in Arabic.
- **Plain words first.** Three buttons (Content, Components, Design) fade the other layers back and show one sentence a non-developer understands, the stack in small monospace, and a link to the written decision (ADR 9, 18 and 20 on GitHub). No timings, no component selectors.
- **Proof, kept honest.** Three figures close the view: test cases (shown as a floor, "300+"), languages (`LOCALES.length`) and ADRs. The two typed figures live in `XRAY_FACTS`; `scripts/xray-facts.test.mjs` fails when the ADR count differs from `docs/adr/` or when the repository holds fewer test cases than advertised.
- **Quiet entry points.** A faded layers icon in the header (muted, 70 % opacity until hover or focus, labelled "X-ray: see how this site is built"), an entry in the Ctrl/Cmd+K palette, and an `xray` (or `x-ray`) command in the hidden terminal, which confirms in one line and then swaps the palette for the X-ray view.
- **Accessibility.** The 3D drawing is decorative (`aria-hidden`); everything it says is also in the text below. The layer buttons use `aria-pressed`, the explanation is a polite live region, the dialog has a labelled heading and a close button, and Esc or a backdrop click closes it.
- **Motion.** The resting state is the pulled-apart view; only the transition moves, and it sits behind `prefers-reduced-motion: no-preference`.

## Consequences

- No new colors, fonts or dependencies; the dialog's code ships with the shell (it is small and has no data of its own).
- Adding an ADR or removing tests means updating `XRAY_FACTS`, or the build-tools tests fail.
- Only the first screen is drawn; other sections could get their own layers later if the idea earns its place.
