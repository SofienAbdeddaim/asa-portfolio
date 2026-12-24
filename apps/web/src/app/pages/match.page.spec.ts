import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Locale } from '@asa/shared';
import { settle } from '../../testing/admin-helpers';
import { CONTENT_FIXTURE } from '../../testing/content.fixture';
import { ContentStore } from '../core/content.store';
import { provideI18n } from '../core/i18n';
import { LocaleService } from '../core/locale.service';
import { MatchPage } from './match.page';

async function render(locale: Locale = 'en') {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideI18n()],
  });
  TestBed.inject(ContentStore).seed(CONTENT_FIXTURE);
  await TestBed.inject(LocaleService).activate(locale);
  const fixture = TestBed.createComponent(MatchPage);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);
  const type = async (value: string) => {
    const field = el.querySelector('textarea')!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await settle(fixture);
  };
  const click = async (name: string) => {
    button(name)!.click();
    await settle(fixture);
  };
  return { fixture, el, button, type, click };
}

const texts = (el: HTMLElement, selector: string) =>
  [...el.querySelectorAll(selector)].map((node) => node.textContent?.replace(/\s+/g, ' ').trim());

describe('MatchPage', () => {
  it('starts with an empty offer and the roles and projects in content order', async () => {
    const { el, button } = await render();
    expect(el.querySelector('h1')?.textContent).toContain('Paste your job offer');
    expect(button('Analyze the offer')?.disabled).toBe(true);
    expect(texts(el, '.match-card-title')).toEqual([
      'Example Corp',
      'Sample Ltd',
      'Example project',
      'Second project',
    ]);
  });

  it('labels the sample offer as fictional', async () => {
    const { el, click } = await render('fr');
    await click("Essayer avec une offre d'exemple");
    expect(el.querySelector('textarea')?.value).toContain('Tech Lead');
    expect(el.querySelector('.match-sample')?.textContent).toContain('fictive');
  });

  it('marks the offer, proves what matches, names what is missing and re-sorts the list', async () => {
    const { el, type, click } = await render();
    await type('Lead Engineer with Angular and NestJS. A plus: GraphQL.');
    await click('Analyze the offer');

    expect(texts(el, '.match-doc mark')).toEqual(['Lead Engineer', 'Angular', 'NestJS', 'GraphQL']);
    expect(el.querySelector('.match-doc mark.missing')?.textContent).toBe('GraphQL');
    expect(el.querySelector('.match-ring-label b')?.textContent?.trim()).toBe('75%');
    expect(el.querySelector('#match-summary-title')?.textContent).toContain(
      '3 topics of the offer are in my experience',
    );
    expect(texts(el, '.match-chip')).toEqual([
      'Leading a team',
      'Angular',
      'Node.js, NestJS',
      'GraphQL',
    ]);
    expect(el.querySelector('.match-gaps')?.textContent).toContain('GraphQL');
    expect(texts(el, '.match-proofs li')[1]).toContain('Angular · Example Corp');
    expect(texts(el, '.match-card-title')).toEqual([
      'Example Corp',
      'Example project',
      'Sample Ltd',
      'Second project',
    ]);
    expect(texts(el, '.match-card.top .match-count')).toEqual(['2 in common']);
    expect(texts(el, '.match-hit')).toEqual(['Angular', 'NestJS']);
  });

  it('says so when the text names nothing it knows, and can start over', async () => {
    const { el, type, click } = await render();
    await type('Lorem ipsum dolor sit amet');
    await click('Analyze the offer');
    expect(el.querySelector('[role="status"]')?.textContent).toContain('No known topic');
    expect(el.querySelector('.match-doc')).toBeNull();

    await type('Angular');
    await click('Analyze the offer');
    expect(el.querySelector('.match-doc')).not.toBeNull();
    await click('Paste another offer');
    expect(el.querySelector('textarea')?.value).toBe('Angular');
    expect(el.querySelector('.match-doc')).toBeNull();
  });

  it('copies a plain-text summary', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { el, type, click } = await render();
    await type('Angular and GraphQL');
    await click('Analyze the offer');
    await click('Copy this summary');
    const summary = writeText.mock.calls[0]?.[0] as string;
    expect(summary).toContain('Why Alex Placeholder for this offer:');
    expect(summary).toContain('Match with the offer: 50%');
    expect(summary).toContain('- Angular: Example Corp');
    expect(summary).toContain('Not in my experience: GraphQL.');
    expect(el.textContent).toContain('Summary copied.');
  });
});
