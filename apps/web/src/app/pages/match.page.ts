import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { AudienceService } from '../core/audience';
import { ContentStore } from '../core/content.store';
import { LocaleService } from '../core/locale.service';
import { prefersReducedMotion } from '../core/motion';
import {
  findTopics,
  matchOffer,
  type MatchPlace,
  type OfferMatch,
  type Topic,
} from '../core/offer-match';
import { SeoService } from '../core/seo.service';
import { Icon } from '../shared/ui/icon';
import { Skeleton } from '../shared/ui/skeleton';

type Phase = 'edit' | 'scan' | 'done';

interface Segment {
  text: string;
  /** Index of the hit, for marked words. */
  hit?: number;
  missing?: boolean;
}

/** How long the reading line takes to go down the offer, and a dot to reach the counter. */
const SCAN_MS = 1800;
const FLIGHT_MS = 750;
const RING = 2 * Math.PI * 44;

/**
 * "Paste your job offer" (ADR 27): a recruiter pastes an offer, the words the site knows light up
 * as a line reads down the text and fly to a counter, then the roles and projects re-sort by how
 * much of the offer they cover. Proof and gaps come from the content only, and nothing leaves the
 * browser. With reduced motion, the result appears at once.
 */
@Component({
  selector: 'app-match-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe, Icon, Skeleton],
  template: `
    <div class="container-page py-12" [class.match-scanning]="phase() === 'scan'">
      <div class="max-w-3xl">
        <p class="eyebrow">{{ 'nav.match' | transloco }}</p>
        <h1 id="match-title" class="match-title">{{ 'match.title' | transloco }}</h1>
        <p class="mt-4 text-lg text-muted">{{ 'match.lead' | transloco }}</p>
        <p class="mt-2 text-sm text-muted">{{ 'match.privacy' | transloco }}</p>
      </div>

      @if (store.content()) {
        <div class="match-grid mt-10">
          <section class="card p-5" #offerPanel aria-labelledby="match-title">
            @if (phase() === 'edit') {
              @if (isSample()) {
                <p class="chip match-sample">{{ 'match.sampleTag' | transloco }}</p>
              }
              <label for="match-offer" class="mb-2 block text-sm text-muted">
                {{ 'match.label' | transloco }}
              </label>
              <textarea
                #field
                id="match-offer"
                class="match-input"
                [placeholder]="'match.placeholder' | transloco"
                [value]="text()"
                (input)="text.set($any($event.target).value)"
              ></textarea>
              <div class="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  class="btn btn-primary"
                  [disabled]="!text().trim()"
                  (click)="analyze()"
                >
                  {{ 'match.analyze' | transloco }}
                </button>
                <button type="button" class="btn" (click)="useSample()">
                  {{ 'match.trySample' | transloco }}
                </button>
              </div>
              @if (nothing()) {
                <p class="mt-3 text-sm text-muted" role="status">
                  {{ 'match.nothing' | transloco }}
                </p>
              }
            } @else {
              @if (isSample()) {
                <p class="chip match-sample">{{ 'match.sampleTag' | transloco }}</p>
              }
              <div class="match-doc" [class.is-scanning]="phase() === 'scan'" #doc>
                @for (part of segments(); track $index) {
                  @if (part.hit === undefined) {
                    <span>{{ part.text }}</span>
                  } @else {
                    <mark
                      [attr.data-hit]="part.hit"
                      [class.missing]="part.missing"
                      [class.on]="lit().has(part.hit)"
                      >{{ part.text }}</mark
                    >
                  }
                }
                <span class="match-beam" aria-hidden="true"></span>
              </div>
              <button type="button" class="btn mt-4" (click)="again()">
                {{ 'match.again' | transloco }}
              </button>
            }
          </section>

          <aside class="match-side">
            <section class="card p-5" #summary tabindex="-1" aria-labelledby="match-summary-title">
              <div class="match-head">
                <div class="match-ring" #counter [class.pulse]="pulse()">
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <circle class="track" cx="50" cy="50" r="44" />
                    <circle
                      class="fill"
                      cx="50"
                      cy="50"
                      r="44"
                      [attr.stroke-dasharray]="circumference"
                      [attr.stroke-dashoffset]="circumference * (1 - progress())"
                    />
                  </svg>
                  <div class="match-ring-label">
                    @if (phase() === 'done') {
                      <b class="ltr-island">{{ result()!.score }}%</b>
                      <span>{{ 'match.ofOffer' | transloco }}</span>
                    } @else {
                      <b>{{ landed().length }}</b>
                      <span>{{ 'match.points.' + plural(landed().length) | transloco }}</span>
                    }
                  </div>
                </div>
                <div aria-live="polite">
                  <h2 id="match-summary-title" class="match-summary-title">
                    @switch (phase()) {
                      @case ('edit') {
                        {{ 'match.waitingTitle' | transloco }}
                      }
                      @case ('scan') {
                        {{ 'match.reading' | transloco }}
                      }
                      @default {
                        @if (result()!.found.length) {
                          {{
                            'match.foundTitle.' + plural(result()!.found.length)
                              | transloco: { count: result()!.found.length }
                          }}
                        } @else {
                          {{ 'match.noneFound' | transloco }}
                        }
                      }
                    }
                  </h2>
                  <p class="text-sm text-muted">
                    @switch (phase()) {
                      @case ('edit') {
                        {{ 'match.waitingBody' | transloco }}
                      }
                      @case ('scan') {
                        {{
                          'match.spotted.' + plural(result()!.hits.length)
                            | transloco: { count: result()!.hits.length }
                        }}
                      }
                      @default {
                        @if (result()!.missing.length) {
                          {{
                            'match.missingCount.' + plural(result()!.missing.length)
                              | transloco: { count: result()!.missing.length }
                          }}
                        } @else {
                          {{ 'match.noneMissing' | transloco }}
                        }
                      }
                    }
                  </p>
                </div>
              </div>

              @if (landed().length || phase() === 'done') {
                <ul class="match-chips" role="list">
                  @for (id of landed(); track id) {
                    <li class="match-chip">{{ label(id) }}</li>
                  }
                  @if (phase() === 'done') {
                    @for (topic of result()!.missing; track topic.id) {
                      <li class="match-chip missing">{{ label(topic.id) }}</li>
                    }
                  }
                </ul>
              }

              @if (phase() === 'done' && result(); as r) {
                @if (r.found.length) {
                  <h3 class="match-proof-title">{{ 'match.proofTitle' | transloco }}</h3>
                  <ol class="match-proofs">
                    @for (proof of r.found.slice(0, 4); track proof.topic.id) {
                      <li>
                        <b>{{ label(proof.topic.id) }}</b> ·
                        {{
                          proof.places.length
                            ? proof.places.join(', ')
                            : ('match.inSkills' | transloco)
                        }}
                        @if (proof.quote) {
                          <q>{{ proof.quote }}</q>
                        }
                      </li>
                    }
                  </ol>
                  @if (r.found.length > 4) {
                    <p class="mt-2 text-sm">
                      <span class="text-muted">{{ 'match.also' | transloco }}</span>
                      {{ rest(r) }}
                    </p>
                  }
                }
                @if (r.missing.length) {
                  <p class="match-gaps">
                    <b>{{ 'match.missingTitle' | transloco }}</b>
                    {{ names(r.missing) }}.
                    {{ 'match.missingBody' | transloco }}
                  </p>
                }
                <div class="mt-4 flex flex-wrap items-center gap-3">
                  <button type="button" class="btn" (click)="copy()">
                    <app-icon [name]="copied() === 'ok' ? 'check' : 'copy'" />
                    {{ 'match.copy' | transloco }}
                  </button>
                  <p class="text-sm text-muted" role="status">
                    @if (copied() === 'ok') {
                      {{ 'match.copied' | transloco }}
                    } @else if (copied() === 'failed') {
                      {{ 'match.copyFailed' | transloco }}
                    }
                  </p>
                </div>
              }
            </section>
          </aside>
        </div>

        <section class="mt-14" aria-labelledby="match-list-title">
          <h2 id="match-list-title" class="match-list-title">
            {{ (phase() === 'done' ? 'match.listTitleRanked' : 'match.listTitle') | transloco }}
          </h2>
          <p class="mt-1 text-muted">
            {{ (phase() === 'done' ? 'match.listLeadRanked' : 'match.listLead') | transloco }}
          </p>
          <ul class="match-cards mt-6" role="list" #cards>
            @for (place of places(); track place.kind + place.id) {
              <li
                class="card match-card"
                [attr.data-place]="place.kind + place.id"
                [class.top]="phase() === 'done' && isTop(place)"
                [class.off]="phase() === 'done' && !place.topics.length"
              >
                <p class="eyebrow">{{ 'match.kind.' + place.kind | transloco }}</p>
                @if (phase() === 'done' && place.topics.length) {
                  <p class="match-count">
                    {{
                      'match.inCommon.' + plural(place.topics.length)
                        | transloco: { count: place.topics.length }
                    }}
                  </p>
                }
                <h3 class="match-card-title">{{ place.title }}</h3>
                <p class="match-card-sub">{{ place.subtitle }}</p>
                @if (place.technologies.length) {
                  <ul class="mt-3 flex flex-wrap gap-1.5" role="list">
                    @for (tech of place.technologies; track tech) {
                      <li class="chip ltr-island" [class.match-hit]="techHit(place, tech)">
                        {{ tech }}
                      </li>
                    }
                  </ul>
                }
              </li>
            }
          </ul>
        </section>
      } @else {
        <div appSkeleton class="mt-10 h-96 w-full" aria-busy="true"></div>
      }
    </div>
  `,
})
export class MatchPage {
  protected readonly store = inject(ContentStore);
  protected readonly locale = inject(LocaleService);
  private readonly seo = inject(SeoService);
  private readonly audience = inject(AudienceService);
  private readonly transloco = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('field');
  private readonly offerPanel = viewChild<ElementRef<HTMLElement>>('offerPanel');
  private readonly docEl = viewChild<ElementRef<HTMLElement>>('doc');
  private readonly ringEl = viewChild<ElementRef<HTMLElement>>('counter');
  private readonly summary = viewChild<ElementRef<HTMLElement>>('summary');
  private readonly cardsEl = viewChild<ElementRef<HTMLElement>>('cards');

  protected readonly circumference = RING;
  protected readonly text = signal('');
  protected readonly phase = signal<Phase>('edit');
  protected readonly result = signal<OfferMatch | null>(null);
  protected readonly lit = signal<ReadonlySet<number>>(new Set());
  protected readonly landed = signal<readonly string[]>([]);
  protected readonly pulse = signal(false);
  protected readonly nothing = signal(false);
  protected readonly copied = signal<'' | 'ok' | 'failed'>('');

  private timers: ReturnType<typeof setTimeout>[] = [];
  private flights: Animation[] = [];

  protected readonly sample = computed(() => {
    this.locale.revision();
    return this.transloco.translate('match.sample', {}, this.locale.locale());
  });
  protected readonly isSample = computed(() => this.text() === this.sample());

  private readonly missingIds = computed(
    () => new Set(this.result()?.missing.map((topic) => topic.id) ?? []),
  );

  protected readonly segments = computed<Segment[]>(() => {
    const result = this.result();
    const text = this.text();
    if (!result) return [{ text }];
    const parts: Segment[] = [];
    let at = 0;
    result.hits.forEach((hit, index) => {
      if (hit.start > at) parts.push({ text: text.slice(at, hit.start) });
      parts.push({
        text: text.slice(hit.start, hit.end),
        hit: index,
        missing: this.missingIds().has(hit.topic.id),
      });
      at = hit.end;
    });
    if (at < text.length) parts.push({ text: text.slice(at) });
    return parts;
  });

  /** The ring fills as topics land, up to the final score. */
  protected readonly progress = computed(() => {
    const result = this.result();
    if (!result) return 0;
    const share = result.score / 100;
    if (this.phase() === 'done') return share;
    return result.found.length ? (share * this.landed().length) / result.found.length : 0;
  });

  /** Content order before an analysis, the closest first after it. */
  protected readonly places = computed<MatchPlace[]>(() => {
    const content = this.store.content();
    if (!content) return [];
    const result = this.result();
    if (result && this.phase() === 'done') return result.places;
    return matchOffer('', content, this.locale.locale()).places;
  });

  private readonly rules = computed(() => new Intl.PluralRules(this.locale.locale()));

  constructor() {
    void this.store.load();
    effect(() => {
      this.locale.revision();
      const locale = this.locale.locale();
      const name = this.store.profile()?.fullName ?? '';
      this.seo.update({
        title: [this.transloco.translate('nav.match', {}, locale), name]
          .filter(Boolean)
          .join(' · '),
        description: this.transloco.translate('match.description', {}, locale),
        path: '/match',
      });
    });
    // A new language re-runs the comparison so labels, quotes and titles follow it.
    effect(() => {
      const locale = this.locale.locale();
      const content = this.store.content();
      if (!content || this.phase() !== 'done') return;
      this.result.set(matchOffer(this.text(), content, locale));
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected plural(count: number): Intl.LDMLPluralRule {
    return this.rules().select(count);
  }

  protected label(id: string): string {
    const topic =
      this.result()?.found.find((proof) => proof.topic.id === id)?.topic ??
      this.result()?.missing.find((entry) => entry.id === id);
    if (topic?.name) return topic.name;
    return this.transloco.translate(`match.topics.${id}`, {}, this.locale.locale());
  }

  protected names(topics: readonly Topic[]): string {
    return topics.map((topic) => this.label(topic.id)).join(', ');
  }

  protected rest(result: OfferMatch): string {
    return result.found
      .slice(4)
      .map((proof) => this.label(proof.topic.id))
      .join(', ');
  }

  protected isTop(place: MatchPlace): boolean {
    const best = this.result()?.places[0]?.topics.length ?? 0;
    return place.topics.length > 0 && place.topics.length >= best * 0.6;
  }

  protected techHit(place: MatchPlace, tech: string): boolean {
    if (this.phase() !== 'done') return false;
    return findTopics(tech).some((hit) => place.topics.includes(hit.topic.id));
  }

  protected useSample(): void {
    this.text.set(this.sample());
    this.nothing.set(false);
  }

  protected analyze(): void {
    const content = this.store.content();
    const text = this.text().trim();
    if (!content || !text) return;
    this.stop();
    this.text.set(text);
    const result = matchOffer(text, content, this.locale.locale());
    this.nothing.set(!result.hits.length);
    if (!result.hits.length) return;

    // Only the fact that a real offer was compared is counted; its text never leaves the browser.
    if (!this.isSample()) this.audience.action('offer');
    this.result.set(result);
    this.landed.set([]);
    this.lit.set(new Set());
    this.copied.set('');
    if (!this.animated()) {
      this.lit.set(new Set(result.hits.map((_, index) => index)));
      this.landed.set(result.found.map((proof) => proof.topic.id));
      this.finish();
      return;
    }
    this.phase.set('scan');
    afterNextRender(() => this.scan(result), { injector: this.injector });
  }

  protected again(): void {
    this.stop();
    this.phase.set('edit');
    this.result.set(null);
    this.landed.set([]);
    this.lit.set(new Set());
    afterNextRender(() => this.field()?.nativeElement.focus(), { injector: this.injector });
  }

  protected async copy(): Promise<void> {
    const result = this.result();
    if (!result) return;
    const locale = this.locale.locale();
    const t = (key: string, params: Record<string, unknown> = {}) =>
      this.transloco.translate(key, params, locale);
    const lines = [
      t('match.summaryIntro', { name: this.store.profile()?.fullName ?? '' }),
      t('match.score', { score: result.score }),
      ...result.found.map(
        (proof) =>
          `- ${this.label(proof.topic.id)}: ${proof.places.join(', ') || t('match.inSkills')}`,
      ),
      ...(result.missing.length
        ? [`${t('match.missingTitle')} ${this.names(result.missing)}. ${t('match.missingBody')}`]
        : []),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      this.copied.set('ok');
    } catch {
      this.copied.set('failed');
    }
  }

  /** The reading line goes down the offer; each mark lights up as it passes and sends a dot. */
  private scan(result: OfferMatch): void {
    const doc = this.docEl()?.nativeElement;
    if (!doc) return this.finish();
    if (this.narrow()) {
      this.offerPanel()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    const height = doc.scrollHeight || 1;
    const marks = [...doc.querySelectorAll<HTMLElement>('mark[data-hit]')];
    const sent = new Set<string>();
    for (const mark of marks) {
      const index = Number(mark.dataset['hit']);
      const topic = result.hits[index]?.topic;
      const delay = SCAN_MS * Math.min(1, mark.offsetTop / height);
      this.later(delay, () => {
        this.lit.update((set) => new Set(set).add(index));
        if (!topic || this.missingIds().has(topic.id) || sent.has(topic.id)) return;
        sent.add(topic.id);
        this.fly(mark, () => this.land(topic.id));
      });
    }
    this.later(SCAN_MS + FLIGHT_MS + 150, () => this.finish());
  }

  private land(id: string): void {
    if (this.landed().includes(id)) return;
    this.landed.update((ids) => [...ids, id]);
    this.pulse.set(false);
    this.later(16, () => this.pulse.set(true));
  }

  private fly(from: HTMLElement, done: () => void): void {
    const target = this.ringEl()?.nativeElement.getBoundingClientRect();
    const start = from.getBoundingClientRect();
    if (!target || target.bottom < 0 || target.top > innerHeight) return done();
    const x0 = start.left + start.width / 2;
    const y0 = start.top + start.height / 2;
    const x1 = target.left + target.width / 2;
    const y1 = target.top + target.height / 2;
    const dot = this.document.createElement('span');
    dot.className = 'match-fly';
    dot.setAttribute('aria-hidden', 'true');
    this.document.body.appendChild(dot);
    const animation = dot.animate(
      [
        { transform: `translate(${x0}px, ${y0}px) scale(1)` },
        {
          transform: `translate(${(x0 + x1) / 2 + (y1 - y0) * 0.2}px, ${Math.min(y0, y1) - 60}px) scale(1.3)`,
          offset: 0.45,
        },
        { transform: `translate(${x1}px, ${y1}px) scale(0.3)`, opacity: 0.6 },
      ],
      { duration: FLIGHT_MS, easing: 'cubic-bezier(0.45, 0, 0.25, 1)' },
    );
    this.flights.push(animation);
    const end = () => {
      dot.remove();
      done();
    };
    animation.onfinish = end;
    animation.oncancel = () => dot.remove();
  }

  /** Shows the result, then slides each card from its old place to its new one. */
  private finish(): void {
    const before = new Map<string, DOMRect>();
    for (const card of this.cardElements()) {
      before.set(card.dataset['place'] ?? '', card.getBoundingClientRect());
    }
    const result = this.result();
    if (result) this.landed.set(result.found.map((proof) => proof.topic.id));
    this.phase.set('done');
    if (!this.browser) return;
    const animated = this.animated();
    afterNextRender(
      () => {
        if (animated && this.narrow()) {
          this.summary()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        this.summary()?.nativeElement.focus({ preventScroll: true });
        if (!animated) return;
        this.cardElements().forEach((card, index) => {
          const old = before.get(card.dataset['place'] ?? '');
          const now = card.getBoundingClientRect();
          if (!old) return;
          const dx = old.left - now.left;
          const dy = old.top - now.top;
          if (!dx && !dy) return;
          card.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
            duration: 800,
            delay: index * 40,
            easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
            fill: 'backwards',
          });
        });
      },
      { injector: this.injector },
    );
  }

  /** Motion only in a browser that can animate and where the visitor has not asked for less. */
  private animated(): boolean {
    return (
      this.browser && !prefersReducedMotion() && typeof this.document.body.animate === 'function'
    );
  }

  /** Below the two-column layout, where the counter sits under the offer. */
  private narrow(): boolean {
    return typeof matchMedia === 'function' && matchMedia('(max-width: 63.99rem)').matches;
  }

  private cardElements(): HTMLElement[] {
    const list = this.cardsEl()?.nativeElement;
    return list ? [...list.querySelectorAll<HTMLElement>('[data-place]')] : [];
  }

  private later(ms: number, run: () => void): void {
    this.timers.push(setTimeout(run, ms));
  }

  private stop(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.flights.forEach((flight) => flight.cancel());
    this.flights = [];
  }
}
