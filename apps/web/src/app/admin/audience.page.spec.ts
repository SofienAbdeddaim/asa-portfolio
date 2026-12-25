import type { AudienceDay } from '@asa/shared';
import { TestBed } from '@angular/core/testing';
import { fakeAdminApi, httpError, settle } from '../../testing/admin-helpers';
import { AUDIENCE_OPT_OUT_KEY } from '../core/audience';
import { AdminApi } from './admin-api';
import { AudiencePage } from './audience.page';

const day = (date: string, patch: Partial<AudienceDay> = {}): AudienceDay => ({
  day: date,
  visits: 0,
  views: {},
  actions: {},
  sources: {},
  langs: {},
  ...patch,
});

async function render(days: AudienceDay[] | { failure: unknown }) {
  const api = fakeAdminApi();
  if ('failure' in days) api['audience']!.mockRejectedValue(days.failure);
  else api['audience']!.mockResolvedValue({ days });
  TestBed.configureTestingModule({ providers: [{ provide: AdminApi, useValue: api }] });
  const fixture = TestBed.createComponent(AudiencePage);
  await settle(fixture);
  return { api, fixture, el: fixture.nativeElement as HTMLElement };
}

const cell = (el: HTMLElement, label: string) =>
  [...el.querySelectorAll('tr')]
    .find((row) => row.querySelector('th')?.textContent?.trim() === label)
    ?.querySelector('td')
    ?.textContent?.trim();

describe('AudiencePage', () => {
  beforeEach(() => localStorage.clear());

  it('sums the period into totals and tables', async () => {
    const { api, el } = await render([
      day('2026-12-24', {
        visits: 2,
        views: { home: 2, cv: 1 },
        sources: { linkedin: 2 },
        langs: { fr: 3 },
        actions: { galaxy: 1 },
      }),
      day('2026-12-25', {
        visits: 1,
        views: { match: 1 },
        sources: { direct: 1 },
        langs: { en: 1 },
        actions: { offer: 1 },
      }),
    ]);
    expect(api['audience']).toHaveBeenCalledWith(30);
    const totals = [...el.querySelectorAll('dd')].map((dd) => dd.textContent?.trim());
    expect(totals).toEqual(['3', '4', '1']);
    expect(cell(el, 'LinkedIn')).toBe('2');
    expect(cell(el, 'Paste an offer (/match)')).toBe('1');
    expect(cell(el, 'Opened the 3D galaxy')).toBe('1');
    expect(cell(el, 'Compared a real offer')).toBe('1');
    expect(cell(el, 'French')).toBe('3');
  });

  it('changes the period on request', async () => {
    const { api, fixture, el } = await render([day('2026-12-25')]);
    const year = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === '1 year',
    )!;
    year.click();
    await settle(fixture);
    expect(api['audience']).toHaveBeenLastCalledWith(365);
    expect(year.getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the error and lets the owner try again', async () => {
    const { api, fixture, el } = await render({ failure: httpError(500) });
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('server had a problem');
    api['audience']!.mockResolvedValue({ days: [day('2026-12-25', { visits: 4 })] });
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Try again')!.click();
    await settle(fixture);
    expect(el.querySelector('dd')?.textContent?.trim()).toBe('4');
  });

  it('lets the owner count or stop counting this browser', async () => {
    const { fixture, el } = await render([]);
    const toggle = () =>
      [...el.querySelectorAll('button')].find((b) => /my visits/.test(b.textContent ?? ''))!;
    expect(toggle().textContent).toContain('Stop counting');
    toggle().click();
    await settle(fixture);
    expect(localStorage.getItem(AUDIENCE_OPT_OUT_KEY)).toBe('1');
    toggle().click();
    await settle(fixture);
    expect(localStorage.getItem(AUDIENCE_OPT_OUT_KEY)).toBeNull();
  });
});
