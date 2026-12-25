# 29. Cookieless audience measurement

Status: accepted (changes the "no analytics" statement of docs/SECURITY.md and the "no tracking" footer).

## Context

The owner shares the site with recruiters and had no way to know whether anyone opens the CV, pastes an offer on `/match` (ADR 27) or explores the galaxy (ADR 28). The site promised "no tracking", sets no cookie for visitors and its CSP only allows its own origin. Hosting must stay free and without a card (ADR 4), and the offer pasted on `/match` must never leave the browser.

Hosted tools were set aside: Google Analytics needs a consent banner and sends visitors' data to a third party; Plausible, Fathom and Simple Analytics are paid; Netlify Analytics is paid; free self-hosted tools (Umami, GoatCounter's own server) need a second always-on service and a database the free tiers do not give; a third-party script would also widen the CSP.

## Decisions

- **Counters in the existing API, nothing else.** `POST /api/stats/hit` takes `{ kind, name, lang, source? }` where every value comes from fixed lists in `@asa/shared` (`AUDIENCE_PAGES`, `AUDIENCE_ACTIONS`, `AUDIENCE_SOURCES`, `LOCALES`). The API adds one to fields of a single MongoDB document per UTC day (`audience_days`) with an upserted `$inc`. Unknown names, extra fields and other origins are refused, so a caller can never choose a key.
- **No identifier, ever.** No cookie, no web storage on visitors' devices, no fingerprint, no IP address, no user agent and no free text are stored. A "visit" is a page load whose first page came from outside the site (the referrer is reduced in the browser to a family such as `linkedin`, `google` or `direct`, and only on that first page). A reload counts again; unique visitors cannot be known, by design.
- **What is counted.** Views of the home page, CV, `/match`, blog, posts and the not-found page; and four actions: the galaxy opened, a real offer compared on `/match` (the sample offer is not counted, and never its text), the CV printed or saved, a contact link used (not which one). The language of each view is counted too.
- **Who is left out.** The browser skips the beacon for automated browsers (`navigator.webdriver`, Lighthouse, headless), for visitors who send Do Not Track or Global Privacy Control, and in the owner's browser: a successful back-office sign-in sets `audience-off` in local storage (a device preference, not a credential; the Audience page can undo it). The API also ignores user agents that look like crawlers, link previews or scripts, and requests without one, while still answering 204.
- **Quiet on the network and in logs.** The beacon goes after the page is idle with `navigator.sendBeacon` (a `keepalive` fetch without credentials as a fallback), to the site's own origin, so the CSP is unchanged. The hit route is limited to 30 requests a minute per address, is `no-store`, and is left out of the request log so no address sits next to it.
- **Retention.** Each day document carries an `expiresAt` 400 days ahead and a TTL index removes it.
- **Reading it.** A signed-in `GET /api/admin/stats?days=N` (1 to 365, missing days filled with zeros) feeds a new "Audience" page in the back-office: visits, pages viewed, CV views, a per-day bar chart drawn with plain elements and the `--accent` token, and tables of pages, features, sources and languages.

## Consequences

- Without personal data and with no storage on the visitor's device, the counting needs no consent banner under the GDPR and the ePrivacy rules; the footer now says visits are counted anonymously instead of "no tracking".
- Render's free API sleeps after 15 minutes without traffic. The beacon wakes it, but the first hit after a long quiet period can be lost if the wake-up takes longer than Netlify's proxy waits. The counts are a lower bound, good enough to see trends.
- Numbers are totals per day: there are no sessions, paths through the site or durations. Adding a page or action is a code change in `@asa/shared` with a label in the Audience page.
- Atlas M0 stays far below its limits: one small document per day.
