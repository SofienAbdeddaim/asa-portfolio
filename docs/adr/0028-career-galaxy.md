# 28. Career galaxy: the experience as a 3D galaxy to explore

Status: accepted (extends ADR 23 and 26; the tokens and reduced-motion rules of ADR 20 still apply).

## Context

The experience timeline (ADR 6) lists the missions well, but it reads like every other CV. The owner wanted something a visitor remembers: the career as a place to explore by touch, mostly on a phone. Two earlier ideas were turned down as too classic, so the bar was "impressive", without hurting the quality budgets (Lighthouse, axe) that the CI enforces.

## Decisions

- **A galaxy, built from content.** `core/galaxy-model.ts` turns the published experience and education into a spiral galaxy: the most recent education entry is the core, missions are stars along one arm at equal arc lengths (oldest inside, current outside), a star's size grows with the mission's length, and each technology orbits its mission as a planet. Versions are merged (`Angular 10` is `Angular`). Nothing is typed in: adding a technology in the back-office changes the galaxy.
- **Threads through time.** Technologies used in at least two missions (up to nine, most used first) and the AI family become "follow a thread" chips: the missions that share it are joined by a glowing line with light travelling from the oldest to the newest, and a caption says how many missions and from when to when.
- **Depth.** Soft nebulae along both arms, far stars in three parallax layers, occasional shooting stars and a breathing halo around the core. The intro starts edge-on and far, then swoops above the galaxy while the dust condenses.
- **Inside a star.** Opening a mission dives into it (the dust streaks with the camera's speed) and turns it into a solar system: each technology's orbit is drawn. Tapping a planet says where else it was used, then lights its thread across the missions.
- **Comets.** Personal projects (not the professional ones, which belong to their mission) are comets on long tilted orbits, tails pointing away from the core. A tap opens the project: status, summary, technologies and a link to the site.
- **Paste an offer.** A chip opens a small panel that runs the same matching as `/match` (`matchOffer`, ADR 27), in the browser: missions and comets that show the offer's topics glow with a `+N` badge, the others fade, a caption gives the count and the match score, a mission's sheet says how many of the offer's topics it shows, and a link leads to the full analysis.
- **Time travel.** An intro condenses the dust while a year counter runs from the core to today; "Travel through time" flies the camera from star to star, then opens the current mission.
- **No 3D library.** `layout/galaxy-scene.ts` projects about 2,800 points, a few stars, nebulae and comets by hand on a 2D canvas (drag to turn, pinch or wheel to zoom, tap to pick a planet, a comet or a star). A WebGL library would add more than 100 kB for a scene this small; the whole view is a lazy chunk of about 14 kB transferred, sharing the offer matching with `/match`.
- **Loaded on demand.** The page only ships `GalaxyService` and the entry points: an "Explore in 3D" button in the Experience section, a palette entry and a `galaxy` (or `galaxie`) terminal command. `app.ts` renders the view inside `@if (galaxy.requested()) { @defer (on immediate) }`, so the chunk is fetched the first time someone opens it and never counts in the first load.
- **Colors.** Technology families use existing tokens: front-end `--accent`, operations `--ok`, other `--muted`, and the two ends of `--grad` (teal for back-end, violet for AI). The only hue drawn outside the tokens is the core's warm white (also the glow of missions that answer an offer), on the canvas in the dark theme; the light theme uses violet instead. The canvas reads the tokens and redraws when the theme changes; light theme draws ink on paper instead of light on night.
- **Accessibility.** The canvas is decorative (`aria-hidden`). Everything it shows is text too: a "List" of every star and comet, a detail sheet (period and duration with `Intl` plurals, role, summary, three highlights, technologies, previous and next), polite captions, a labelled offer panel, and a labelled group of chips (the offer and the threads) with `aria-pressed`. Choosing from the list moves focus to the star's name. The dialog has a heading, a close button, and Esc closes it.
- **Motion.** With `prefers-reduced-motion: reduce` there is no intro, no auto-rotation, no orbiting, no shooting stars and no streaks; the camera jumps instead of flying, and the dust count is halved.

## Consequences

- No new dependency, font or color; the main bundle only grows by the service and three entry points.
- The galaxy reflects the data as entered: a technology missing from a mission's list is missing from its thread.
- Keyboard users explore through the list and the sheet rather than by turning the camera.
