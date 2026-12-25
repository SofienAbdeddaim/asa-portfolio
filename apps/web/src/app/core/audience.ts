import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import {
  audienceSource,
  type AudienceAction,
  type AudienceHit,
  type AudiencePage,
  type Locale,
} from '@asa/shared';
import { filter } from 'rxjs';
import { splitLocale } from './locale';

export const AUDIENCE_URL = '/api/stats/hit';
/** Set in the owner's browser after a back-office sign-in, so their own visits are not counted. */
export const AUDIENCE_OPT_OUT_KEY = 'audience-off';

/** `/fr/blog/x?y#z` -> `post`; anything outside the public site (the back-office) -> null. */
export function audiencePage(
  url: string,
): { lang: Locale; page: AudiencePage; path: string } | null {
  const { locale, rest } = splitLocale(url);
  if (!locale) return null;
  const path = rest.replace(/[?#].*$/, '').replace(/\/+$/, '');
  const page: AudiencePage =
    path === ''
      ? 'home'
      : path === '/cv'
        ? 'cv'
        : path === '/match'
          ? 'match'
          : path === '/blog'
            ? 'blog'
            : /^\/blog\/[^/]+$/.test(path)
              ? 'post'
              : 'not-found';
  return { lang: locale, page, path };
}

/** Keeps the owner's own browser out of the counts (a device preference, not an identifier). */
export function excludeThisBrowser(): void {
  try {
    localStorage.setItem(AUDIENCE_OPT_OUT_KEY, '1');
  } catch {
    // Storage blocked: the visits are counted, which is harmless.
  }
}

/**
 * Cookieless audience measurement (ADR 29). Each page view or notable action sends one tiny
 * beacon with a fixed name, the language and, on the first page only, the family of the site the
 * visitor came from. No cookie, no identifier, no storage, no fingerprint: the API only adds one
 * to a daily counter. Nothing is sent for automated browsers, for visitors who ask not to be
 * tracked (Do Not Track or Global Privacy Control) or from the owner's own browser.
 */
@Injectable({ providedIn: 'root' })
export class AudienceService {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly enabled = isPlatformBrowser(inject(PLATFORM_ID)) && this.allowed();

  private lang: Locale | null = null;
  private lastPath: string | null = null;
  private landed = false;

  start(): void {
    if (!this.enabled) return;
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => this.view(event.urlAfterRedirects));
  }

  /** Records that something happened; never what (an offer's text stays in the browser). */
  action(name: AudienceAction): void {
    if (!this.enabled || !this.lang) return;
    this.send({ kind: 'action', name, lang: this.lang });
  }

  private view(url: string): void {
    const where = audiencePage(url);
    if (!where) return;
    this.lang = where.lang;
    // A language switch or a jump to a section keeps the same page: not a new view.
    if (where.path === this.lastPath) return;
    this.lastPath = where.path;

    const hit: AudienceHit = { kind: 'view', name: where.page, lang: where.lang };
    if (!this.landed) {
      this.landed = true;
      const source = audienceSource(this.document.referrer, this.document.location.hostname);
      if (source) hit.source = source;
    }
    this.send(hit);
  }

  private send(hit: AudienceHit): void {
    const body = JSON.stringify(hit);
    const window = this.document.defaultView;
    // After the page is idle, so a counter never competes with the content for the network.
    const later =
      window?.requestIdleCallback?.bind(window) ?? ((run: () => void) => setTimeout(run, 1500));
    later(() => {
      try {
        const blob = new Blob([body], { type: 'application/json' });
        if (navigator.sendBeacon?.(AUDIENCE_URL, blob)) return;
        void fetch(AUDIENCE_URL, {
          method: 'POST',
          body,
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          credentials: 'omit',
        }).catch(() => undefined);
      } catch {
        // Counting is best effort and must never break the page.
      }
    });
  }

  private allowed(): boolean {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.webdriver || /lighthouse|headless/i.test(nav.userAgent)) return false;
    if (nav.globalPrivacyControl === true || nav.doNotTrack === '1') return false;
    try {
      return localStorage.getItem(AUDIENCE_OPT_OUT_KEY) !== '1';
    } catch {
      return true;
    }
  }
}
