# Plan

Status legend: [x] done, [~] in progress, [ ] todo.

- [x] **Phase 0** – repo foundations, tooling, conventions, ADRs, CI skeleton, concepts
- [x] **Phase 1** – API core: NestJS modules, Mongoose schemas, auth + TOTP 2FA, CRUD, OpenAPI, tests, fake seed, Docker Compose
- [x] **Phase 2** – Angular foundations: routing, Transloco, RTL, tokens, layout, theme, shared components
- [x] **Phase 3** – public pages: hero, about, experience timeline, skills, projects, testimonials, contact; redesigned as the "sticker book" identity (ADR 12), plus an interactive playground (ADR 13); later replaced by the calmer "quiet editorial" identity, without the playground (ADR 20)
- [x] **Phase 4** – back-office: sign-in with 2FA enrollment and recovery codes, generic CRUD for all content, drag/keyboard ordering, drafts, translation completeness, image upload (WebP, GridFS), Markdown editor with sanitized preview (ADR 14, docs/BACKOFFICE.md)
- [x] **Phase 5** – blog (list and posts, sanitized Markdown, prerendered), print-ready CV per language (ADR 15), snapshot pipeline with images (`pnpm snapshot`), sitemaps/robots, per-locale SEO and JSON-LD (ADR 16)
- [x] **Phase 6** – CI/CD: pinned-action workflows (ci, e2e, security, lighthouse, release, deploy, previews, keep-warm), Playwright suite against the real stack, Lighthouse budgets, Netlify + Render + Atlas deployment, branch-protection ruleset, README with architecture diagram and screenshots (ADR 17, docs/DEPLOYMENT.md, docs/TESTING.md)
- [x] **Phase 7** – hardening: Lighthouse mobile 85–97 (incremental hydration, lazy Arabic fonts, no Markdown parser on the home page), axe-core accessibility audit of every page plus keyboard, reflow and focus tests (route focus, language announcement), security review of the API with fixes (second-factor lockout, keyed recovery codes, session limit, no-store, snapshot cache), account recovery and backup tools, container image hardened and scanned, black-box security probes, docs/SECURITY.md (ADR 18)

## After the phases

- [x] Sections with no published content (and the blog without posts) are hidden from the menu, the palette and the sitemaps (ADR 22)
- [x] A hidden terminal in the command palette (answers computed from the content) and a hero name that reacts to the pointer (ADR 23)
- [x] Projects get a status badge (live, in development, pre-alpha) and an optional professional label; professional projects are listed last (ADR 24)
- [x] Project screenshots play as an accessible gallery that pauses on hover, focus or request and never moves under reduced motion (ADR 25)
- [x] X-ray mode: a quiet header button, a palette entry or the `xray` terminal command peels the first screen into content, components and design layers, each explained in one sentence (ADR 26)
- [x] Recruiters paste a job offer on `/match`: known topics light up, the roles and projects re-sort by match, proof and gaps come from the content, all in the browser (ADR 27)
- [x] The experience becomes a 3D galaxy to explore by touch: missions as stars, technologies as planets, threads that follow a technology through time and a time-travel tour, loaded only on demand (ADR 28)
- [x] Cookieless audience measurement: anonymous daily counters of pages, features (CV, `/match`, galaxy, contact) and sources, read on a new Audience page in the back-office (ADR 29)

## Decisions pending

- ~~Creative concept~~ chosen: B, Living Timeline (ADR 6).
