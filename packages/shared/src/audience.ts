import type { Locale } from './locales.js';

/**
 * Cookieless audience measurement (ADR 29). The browser sends one of these fixed names and the API
 * only adds one to a daily counter: no identifier, no IP address, no user agent and no free text
 * is ever stored, so nothing can follow a visitor from one page or one day to the next.
 */

/** Pages that count a view. */
export const AUDIENCE_PAGES = ['home', 'cv', 'match', 'blog', 'post', 'not-found'] as const;
export type AudiencePage = (typeof AUDIENCE_PAGES)[number];

/** Actions worth knowing about. Only the fact that they happened is sent, never their content. */
export const AUDIENCE_ACTIONS = ['galaxy', 'offer', 'cv-print', 'contact'] as const;
export type AudienceAction = (typeof AUDIENCE_ACTIONS)[number];

/**
 * Where a visit came from, read from the referrer of the first page only and reduced to a known
 * family. Anything else is `other`; no address is kept.
 */
export const AUDIENCE_SOURCES = [
  'direct',
  'linkedin',
  'google',
  'bing',
  'github',
  'malt',
  'indeed',
  'wttj',
  'other',
] as const;
export type AudienceSource = (typeof AUDIENCE_SOURCES)[number];

/** Body of `POST /api/stats/hit`. */
export type AudienceHit =
  | { kind: 'view'; name: AudiencePage; lang: Locale; source?: AudienceSource }
  | { kind: 'action'; name: AudienceAction; lang: Locale };

/** One day of counters, as `GET /api/admin/stats` returns them. */
export interface AudienceDay {
  /** `YYYY-MM-DD`, in UTC. */
  day: string;
  /** Page loads that started on this site (a visit, counted without any identifier). */
  visits: number;
  views: Partial<Record<AudiencePage, number>>;
  actions: Partial<Record<AudienceAction, number>>;
  sources: Partial<Record<AudienceSource, number>>;
  langs: Partial<Record<Locale, number>>;
}

export interface AudienceReport {
  days: AudienceDay[];
}

const SOURCE_HOSTS: ReadonlyArray<readonly [AudienceSource, RegExp]> = [
  ['linkedin', /(^|\.)(linkedin\.com|lnkd\.in)$/],
  ['google', /(^|\.)google\.[a-z.]+$/],
  ['bing', /(^|\.)bing\.com$/],
  ['github', /(^|\.)github\.(com|io)$/],
  ['malt', /(^|\.)malt\.[a-z.]+$/],
  ['indeed', /(^|\.)indeed\.[a-z.]+$/],
  ['wttj', /(^|\.)welcometothejungle\.com$/],
];

/** `https://www.linkedin.com/feed/` -> `linkedin`; empty -> `direct`; unknown hosts -> `other`. */
export function audienceSource(referrer: string, ownHost: string): AudienceSource | null {
  if (!referrer) return 'direct';
  // A regular expression rather than `URL`: this package is also built without the DOM types.
  const host = /^[a-z][a-z\d+.-]*:\/\/(?:[^@/?#]*@)?([^/?#:]+)/i.exec(referrer)?.[1]?.toLowerCase();
  if (!host) return 'other';
  if (host === ownHost.toLowerCase()) return null; // internal: not a new visit
  return SOURCE_HOSTS.find(([, pattern]) => pattern.test(host))?.[0] ?? 'other';
}
