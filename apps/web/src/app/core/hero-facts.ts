import type { Experience } from '@asa/shared';

const YEAR_MS = 365.25 * 24 * 3600 * 1000;

export interface HeroFact {
  /** i18n key under `hero.` */
  key: 'years' | 'missions' | 'tech';
  value: number;
}

/**
 * The first-screen figures, computed from the published experience so they never drift from the
 * content (ADR 20): years since the first role, number of roles, distinct technologies. Zero values
 * are left out.
 */
export function heroFacts(items: readonly Experience[], now = Date.now()): HeroFact[] {
  if (!items.length) return [];
  const first = Math.min(...items.map((item) => Date.parse(item.startDate)));
  const facts: HeroFact[] = [
    { key: 'years', value: Math.floor((now - first) / YEAR_MS) },
    { key: 'missions', value: items.length },
    { key: 'tech', value: new Set(items.flatMap((item) => item.technologies)).size },
  ];
  return facts.filter((fact) => fact.value > 0);
}
