import { describe, expect, it } from 'vitest';
import {
  audienceSource,
  completeness,
  filledLocales,
  getDirection,
  hasDefaultLocale,
  isLocale,
  resolveLocalized,
} from './index.js';

describe('locales', () => {
  it('validates locale codes', () => {
    expect(isLocale('ar')).toBe(true);
    expect(isLocale('de')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it('returns rtl only for Arabic', () => {
    expect(getDirection('ar')).toBe('rtl');
    expect(getDirection('fr')).toBe('ltr');
    expect(getDirection('en')).toBe('ltr');
  });
});

describe('localized strings', () => {
  it('falls back to English when a translation is missing or blank', () => {
    expect(resolveLocalized({ en: 'Hello', fr: '  ' }, 'fr')).toBe('Hello');
    expect(resolveLocalized({ en: 'Hello', ar: 'مرحبا' }, 'ar')).toBe('مرحبا');
    expect(resolveLocalized({}, 'ar')).toBe('');
  });

  it('lists filled locales', () => {
    expect(filledLocales({ en: 'a', fr: '', ar: 'c' })).toEqual(['en', 'ar']);
  });

  it('computes completeness', () => {
    expect(completeness([])).toBe(1);
    expect(completeness([{ en: 'a', fr: 'b', ar: 'c' }])).toBe(1);
    expect(completeness([{ en: 'a' }, { en: 'a', fr: 'b' }])).toBeCloseTo(3 / 6);
  });

  it('requires the default locale', () => {
    expect(hasDefaultLocale({ en: 'x' })).toBe(true);
    expect(hasDefaultLocale({ fr: 'x' })).toBe(false);
  });
});

describe('intl tags', () => {
  it('maps every locale to a tag Intl accepts', async () => {
    const { INTL_TAGS, LOCALES } = await import('./index.js');
    for (const locale of LOCALES) {
      expect(() => new Intl.DateTimeFormat(INTL_TAGS[locale])).not.toThrow();
    }
    expect(new Intl.NumberFormat(INTL_TAGS.ar).format(2026)).toBe('2,026');
  });
});

describe('audience sources', () => {
  it('reduces a referrer to a known family, never keeping the address', () => {
    expect(audienceSource('', 'example.org')).toBe('direct');
    expect(audienceSource('https://www.linkedin.com/feed/', 'example.org')).toBe('linkedin');
    expect(audienceSource('https://lnkd.in/abc', 'example.org')).toBe('linkedin');
    expect(audienceSource('https://www.google.fr/', 'example.org')).toBe('google');
    expect(audienceSource('https://github.com/someone', 'example.org')).toBe('github');
    expect(audienceSource('https://www.welcometothejungle.com/fr', 'example.org')).toBe('wttj');
    expect(audienceSource('https://news.example.com/', 'example.org')).toBe('other');
    expect(audienceSource('not a url', 'example.org')).toBe('other');
  });

  it('does not count a page of the site itself as a source', () => {
    expect(audienceSource('https://example.org/fr/cv', 'example.org')).toBeNull();
  });
});
