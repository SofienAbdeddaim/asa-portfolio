import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { resolveLocalized } from '@asa/shared';
import { ContentStore } from '../core/content.store';
import { GalaxyService } from '../core/galaxy';
import { matchOffer, mentions, type OfferMatch, type Topic } from '../core/offer-match';
import {
  AI_THREAD,
  buildGalaxy,
  splitMonths,
  techFamily,
  type GalaxyComet,
  type GalaxyStar,
  type GalaxyThread,
} from '../core/galaxy-model';
import { LocaleService } from '../core/locale.service';
import { LocalizedPipe } from '../core/localized.pipe';
import { prefersReducedMotion } from '../core/motion';
import { Icon } from '../shared/ui/icon';
import { GalaxyScene, shortName, type SceneOffer, type ScenePick } from './galaxy-scene';

/** After the voyage reaches today, the last words stay this long before the sheet opens. */
const VOYAGE_END_MS = 1800;
/** After a planet is tapped, its line shows this long before its thread lights up. */
const PLANET_THREAD_MS = 1600;

/**
 * Career galaxy (ADR 28): a full-screen dialog where the experience becomes a galaxy to explore by
 * touch. Loaded on demand (`@defer` in `app.ts`) from the Experience section, the palette or the
 * `galaxy` terminal command. The canvas is decorative; everything it shows is also reachable as
 * text: the list of stars, the detail sheet and the thread captions.
 */
@Component({
  selector: 'app-galaxy',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe, LocalizedPipe, Icon],
  styles: `
    .galaxy {
      inset: 0;
      width: 100vw;
      height: 100dvh;
      max-width: none;
      max-height: none;
      margin: 0;
      padding: 0;
      border: 0;
      background: var(--bg);
      color: var(--fg);
      overflow: hidden;
    }
    .galaxy::backdrop {
      background: var(--bg);
    }
    .galaxy canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      touch-action: none;
      cursor: grab;
    }
    .galaxy canvas:active {
      cursor: grabbing;
    }
    .galaxy-top {
      background: linear-gradient(var(--bg), transparent);
      padding-block-start: max(0.75rem, env(safe-area-inset-top));
    }
    .galaxy-glass {
      background: color-mix(in srgb, var(--surface) 88%, transparent);
      backdrop-filter: blur(10px);
    }
    .galaxy-year {
      position: absolute;
      inset-block-start: 18%;
      inset-inline: 0;
      text-align: center;
      font-size: clamp(4rem, 22vw, 9.5rem);
      line-height: 1;
      letter-spacing: -0.04em;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }
    .galaxy-dock {
      background: linear-gradient(transparent, var(--bg) 40%);
      padding-block-end: max(0.75rem, env(safe-area-inset-bottom));
    }
    .galaxy-chips {
      scrollbar-width: none;
    }
    .galaxy-chip[aria-pressed='true'] {
      border-color: var(--family);
      box-shadow:
        0 0 0 1px var(--family) inset,
        0 0 18px color-mix(in srgb, var(--family) 45%, transparent);
    }
    .galaxy-dot {
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 999px;
      background: var(--family);
      flex: none;
    }
    [data-family='front'] {
      --family: var(--accent);
    }
    [data-family='back'] {
      --family: #19c3c0;
    }
    [data-family='ops'] {
      --family: var(--ok);
    }
    [data-family='ai'] {
      --family: #7b4be6;
    }
    [data-family='other'] {
      --family: var(--muted);
    }
    .galaxy-caption {
      position: absolute;
      inset-inline: 1rem;
      inset-block-end: 11.5rem;
      text-align: center;
      pointer-events: none;
    }
    .galaxy-caption-top {
      inset-block-end: auto;
      inset-block-start: 6.5rem;
    }
    .galaxy-offer-chip {
      --family: var(--accent);
      border-style: dashed;
    }
    .galaxy-offer-chip[aria-pressed='true'] {
      border-style: solid;
    }
    .galaxy-sheet {
      position: absolute;
      inset-inline: 0;
      inset-block-end: 0;
      max-height: 58dvh;
      overflow-y: auto;
      border-start-start-radius: 1.25rem;
      border-start-end-radius: 1.25rem;
      padding-block-end: max(1.25rem, env(safe-area-inset-bottom));
    }
    @media (min-width: 900px) {
      .galaxy-sheet {
        inset-inline: auto 1.5rem;
        inset-block-end: 1.5rem;
        width: 26rem;
        max-height: calc(100dvh - 8rem);
        border-radius: 1.25rem;
      }
    }
    @media (prefers-reduced-motion: no-preference) {
      .galaxy-sheet {
        animation: galaxy-rise 0.45s var(--ease) both;
      }
      @keyframes galaxy-rise {
        from {
          transform: translateY(2rem);
          opacity: 0;
        }
      }
    }
  `,
  template: `
    <dialog
      #dialog
      class="galaxy"
      aria-labelledby="galaxy-title"
      [attr.aria-describedby]="'galaxy-hint'"
      (close)="galaxy.hide()"
    >
      <canvas #canvas aria-hidden="true"></canvas>

      <div class="galaxy-top absolute inset-x-0 top-0 z-10 flex items-start gap-2 px-4 pb-6">
        <div class="min-w-0 flex-1">
          <h2 id="galaxy-title" class="font-display text-lg font-semibold">
            {{ 'galaxy.title' | transloco }}
          </h2>
          <p id="galaxy-hint" class="text-sm text-muted">{{ 'galaxy.hint' | transloco }}</p>
        </div>
        <button
          type="button"
          class="btn btn-ghost galaxy-glass min-h-11"
          aria-controls="galaxy-list"
          [attr.aria-expanded]="listOpen()"
          (click)="listOpen.set(!listOpen())"
        >
          {{ 'galaxy.list' | transloco }}
        </button>
        <button
          type="button"
          class="btn btn-ghost galaxy-glass size-11 min-h-11 px-0"
          [attr.aria-label]="'galaxy.close' | transloco"
          (click)="galaxy.hide()"
        >
          <app-icon name="close" />
        </button>
      </div>

      @if (listOpen()) {
        <nav
          id="galaxy-list"
          class="card galaxy-glass absolute inset-x-4 top-24 z-20 max-h-[60dvh] overflow-y-auto p-2 md:inset-x-auto md:end-4 md:w-80"
          [attr.aria-label]="'galaxy.list' | transloco"
        >
          <ol class="list-none">
            @for (star of stars(); track star.id; let i = $index) {
              <li>
                <button
                  type="button"
                  class="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-start hover:bg-surface-2"
                  (click)="select(i, true)"
                >
                  <span class="flex-1 font-semibold">{{ star.name }}</span>
                  <span class="font-mono text-xs text-muted tabular-nums">{{
                    star.start.slice(0, 4)
                  }}</span>
                </button>
              </li>
            }
            @for (comet of comets(); track comet.id; let i = $index) {
              <li>
                <button
                  type="button"
                  class="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-start hover:bg-surface-2"
                  (click)="selectComet(i, true)"
                >
                  <span class="flex-1 font-semibold">{{
                    comet.title | localized: locale.locale()
                  }}</span>
                  <span class="text-xs text-muted">{{ 'galaxy.project' | transloco }}</span>
                </button>
              </li>
            }
          </ol>
        </nav>
      }

      @if (caption() && !voyaging()) {
        <p class="galaxy-caption z-10" [class.galaxy-caption-top]="sheetOpen()" aria-live="polite">
          <span
            class="galaxy-glass inline-block rounded-2xl border border-line px-4 py-2 text-sm font-semibold"
            >{{ caption() }}</span
          >
        </p>
      }

      @if (year(); as y) {
        <p class="galaxy-year font-display font-semibold" aria-hidden="true">{{ y }}</p>
      }
      @if (voyageStop(); as stop) {
        <div class="galaxy-year font-display font-semibold" aria-live="polite">
          <p>{{ stop.year }}</p>
          <p class="mx-auto mt-3 max-w-md px-4 font-sans text-base tracking-normal text-link">
            {{ stop.line }}
          </p>
        </div>
      }

      @if (selected(); as star) {
        <section
          class="galaxy-sheet card galaxy-glass z-20 p-5"
          aria-labelledby="galaxy-star-name"
          aria-live="polite"
        >
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <p class="font-mono text-xs text-link tabular-nums">{{ period(star) }}</p>
              <h3
                #starName
                id="galaxy-star-name"
                tabindex="-1"
                class="mt-1 font-display text-2xl leading-tight font-semibold"
              >
                {{ star.name }}
              </h3>
              <p class="mt-1 font-semibold">{{ star.title | localized: locale.locale() }}</p>
            </div>
            <button
              type="button"
              class="btn btn-ghost size-11 min-h-11 px-0"
              [attr.aria-label]="'galaxy.back' | transloco"
              (click)="clearSelection()"
            >
              <app-icon name="close" />
            </button>
          </div>
          @if (offerScore(star.id); as score) {
            <p class="mt-3 flex items-center gap-3">
              <b class="font-display text-3xl font-semibold">{{ score.count }}</b>
              <span class="text-sm text-muted">{{
                'galaxy.offerScore' | transloco: { total: score.total }
              }}</span>
            </p>
          }
          @if (star.summary) {
            <p class="mt-3 text-muted">{{ star.summary | localized: locale.locale() }}</p>
          }
          @if (bullets(star); as lines) {
            @if (lines.length) {
              <ul class="mt-3 list-disc space-y-1.5 ps-5 text-sm">
                @for (line of lines; track line) {
                  <li>{{ line }}</li>
                }
              </ul>
            }
          }
          @if (star.techs.length) {
            <ul
              class="mt-4 flex list-none flex-wrap gap-1.5"
              [attr.aria-label]="'galaxy.techs' | transloco"
            >
              @for (tech of star.techs; track tech) {
                <li
                  class="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-sm"
                  [attr.data-family]="family(tech)"
                >
                  <span class="galaxy-dot" aria-hidden="true"></span>
                  <span class="ltr-island">{{ tech }}</span>
                </li>
              }
            </ul>
          }
          <div class="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              class="btn btn-ghost min-h-11"
              [disabled]="selectedIndex() === 0"
              (click)="select(selectedIndex() - 1, true)"
            >
              <app-icon name="arrow" [mirror]="true" class="size-4 rotate-180" />
              {{ 'galaxy.previous' | transloco }}
            </button>
            <button
              type="button"
              class="btn btn-ghost min-h-11"
              [disabled]="selectedIndex() === stars().length - 1"
              (click)="select(selectedIndex() + 1, true)"
            >
              {{ 'galaxy.next' | transloco }}
              <app-icon name="arrow" [mirror]="true" class="size-4" />
            </button>
          </div>
        </section>
      } @else if (selectedComet(); as comet) {
        <section
          class="galaxy-sheet card galaxy-glass z-20 p-5"
          aria-labelledby="galaxy-comet-name"
          aria-live="polite"
        >
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <p class="font-mono text-xs text-link">
                {{ 'galaxy.project' | transloco }}
                @if (comet.status) {
                  · {{ 'projects.status.' + comet.status | transloco }}
                }
              </p>
              <h3
                #starName
                id="galaxy-comet-name"
                tabindex="-1"
                class="mt-1 font-display text-2xl leading-tight font-semibold"
              >
                {{ comet.title | localized: locale.locale() }}
              </h3>
            </div>
            <button
              type="button"
              class="btn btn-ghost size-11 min-h-11 px-0"
              [attr.aria-label]="'galaxy.back' | transloco"
              (click)="clearSelection()"
            >
              <app-icon name="close" />
            </button>
          </div>
          <p class="mt-3 text-muted">{{ comet.summary | localized: locale.locale() }}</p>
          @if (comet.techs.length) {
            <ul
              class="mt-4 flex list-none flex-wrap gap-1.5"
              [attr.aria-label]="'galaxy.techs' | transloco"
            >
              @for (tech of comet.techs; track tech) {
                <li
                  class="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-sm"
                  [attr.data-family]="family(tech)"
                >
                  <span class="galaxy-dot" aria-hidden="true"></span>
                  <span class="ltr-island">{{ tech }}</span>
                </li>
              }
            </ul>
          }
          @if (comet.url) {
            <a
              class="mt-4 inline-flex min-h-11 items-center gap-1.5 font-semibold text-link underline-offset-4 hover:underline"
              [href]="comet.url"
              target="_blank"
              rel="noopener"
              >{{ 'projects.demo' | transloco }}
              <app-icon name="external" class="size-4" />
            </a>
          }
        </section>
      } @else if (offerOpen()) {
        <section
          id="galaxy-offer"
          class="galaxy-sheet card galaxy-glass z-20 p-5"
          aria-labelledby="galaxy-offer-title"
        >
          <h3 id="galaxy-offer-title" class="font-display text-xl font-semibold">
            {{ 'galaxy.offerTitle' | transloco }}
          </h3>
          <p class="mt-1 text-sm text-muted">{{ 'match.privacy' | transloco }}</p>
          <label for="galaxy-offer-text" class="mt-3 block text-sm font-semibold">
            {{ 'match.label' | transloco }}
          </label>
          <textarea
            #offerField
            id="galaxy-offer-text"
            class="mt-1 min-h-28 w-full rounded-xl border border-line bg-bg p-3 text-base"
            [value]="offerText()"
            (input)="offerText.set($any($event.target).value)"
          ></textarea>
          <div class="mt-3 grid grid-cols-2 gap-2">
            <button type="button" class="btn btn-ghost min-h-11" (click)="trySample()">
              {{ 'match.trySample' | transloco }}
            </button>
            <button
              type="button"
              class="btn btn-primary min-h-11"
              [disabled]="!offerText().trim()"
              (click)="applyOffer()"
            >
              {{ 'galaxy.offerApply' | transloco }}
            </button>
          </div>
          <button
            type="button"
            class="btn btn-ghost mt-2 min-h-11 w-full"
            (click)="offerOpen.set(false)"
          >
            {{ 'galaxy.offerClose' | transloco }}
          </button>
        </section>
      } @else if (voyaging()) {
        <div class="galaxy-dock absolute inset-x-0 bottom-0 z-10 flex justify-center px-4 pt-8">
          <button
            type="button"
            class="btn btn-ghost galaxy-glass min-h-12 w-full max-w-md"
            (click)="stopVoyage()"
          >
            <app-icon name="pause" class="size-4" />
            {{ 'galaxy.stop' | transloco }}
          </button>
        </div>
      } @else {
        <div class="galaxy-dock absolute inset-x-0 bottom-0 z-10 pt-8">
          <div class="mx-auto max-w-3xl">
            @if (offer()) {
              <p class="mb-2 px-4 text-center">
                <a
                  class="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-link underline-offset-4 hover:underline"
                  [href]="'/' + locale.locale() + '/match'"
                  >{{ 'galaxy.offerFull' | transloco }}</a
                >
              </p>
            }
            <p id="galaxy-follow" class="px-4 text-sm text-muted">
              {{ 'galaxy.follow' | transloco }}
            </p>
            <div
              class="galaxy-chips flex gap-2 overflow-x-auto px-4 pt-2 pb-3"
              role="group"
              aria-labelledby="galaxy-follow"
            >
              <button
                type="button"
                class="galaxy-chip galaxy-offer-chip galaxy-glass inline-flex min-h-11 flex-none items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold"
                aria-controls="galaxy-offer"
                [attr.aria-pressed]="!!offer()"
                (click)="toggleOffer()"
              >
                <span class="galaxy-dot" aria-hidden="true"></span>
                {{ 'galaxy.offer' | transloco }}
              </button>
              @for (thread of threads(); track thread.key) {
                <button
                  type="button"
                  class="galaxy-chip galaxy-glass inline-flex min-h-11 flex-none items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold"
                  [attr.data-family]="threadFamily(thread)"
                  [attr.aria-pressed]="thread.key === followed()"
                  (click)="follow(thread.key)"
                >
                  <span class="galaxy-dot" aria-hidden="true"></span>
                  {{ threadName(thread) }}
                </button>
              }
            </div>
            <div class="flex gap-2 px-4">
              <button
                type="button"
                class="btn btn-primary min-h-12 flex-1 whitespace-nowrap"
                (click)="startVoyage()"
              >
                <app-icon name="play" class="size-4" />
                {{ 'galaxy.voyage' | transloco }}
              </button>
              <button
                type="button"
                class="btn btn-ghost galaxy-glass min-h-12 whitespace-nowrap"
                (click)="reset()"
              >
                {{ 'galaxy.overview' | transloco }}
              </button>
            </div>
          </div>
        </div>
      }
    </dialog>
  `,
})
export class Galaxy {
  protected readonly galaxy = inject(GalaxyService);
  protected readonly locale = inject(LocaleService);
  private readonly store = inject(ContentStore);
  private readonly transloco = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly starName = viewChild<ElementRef<HTMLElement>>('starName');

  protected readonly model = computed(() => {
    const content = this.store.content();
    return buildGalaxy({
      experiences: content?.experiences ?? [],
      education: content?.education ?? [],
      projects: content?.projects ?? [],
    });
  });
  protected readonly stars = computed(() => this.model().stars);
  protected readonly threads = computed(() => this.model().threads);
  protected readonly comets = computed(() => this.model().comets);

  protected readonly listOpen = signal(false);
  protected readonly selectedIndex = signal(-1);
  protected readonly selected = computed(() => this.stars()[this.selectedIndex()] ?? null);
  protected readonly cometIndex = signal(-1);
  protected readonly selectedComet = computed(() => this.comets()[this.cometIndex()] ?? null);
  protected readonly sheetOpen = computed(() => !!this.selected() || !!this.selectedComet());
  protected readonly offerOpen = signal(false);
  protected readonly offerText = signal('');
  /** The pasted offer matched against the content, with the same rules as the /match page. */
  protected readonly offer = signal<OfferMatch | null>(null);
  /** The tapped planet of the open system, with a line on where else it was used. */
  protected readonly planet = signal<{ tech: string; line: string } | null>(null);
  protected readonly followed = signal<string | null>(null);
  protected readonly year = signal<number | null>(null);
  protected readonly voyaging = signal(false);
  protected readonly voyageStop = signal<{ year: string; line: string } | null>(null);

  /** One line on the thread being followed: how many missions, from when to when. */
  protected readonly caption = computed(() => {
    this.locale.revision();
    const planet = this.planet();
    if (planet && this.selected()) return planet.line;
    const offer = this.offer();
    if (offer) {
      if (!offer.found.length) return this.t('galaxy.offerNone');
      const ids = new Set(this.stars().map((s) => s.id));
      const answering = offer.places.filter((p) => ids.has(p.id) && p.topics.length).length;
      return this.t('galaxy.offerResult', {
        count: answering,
        total: this.model().missions,
        score: offer.score,
      });
    }
    const thread = this.threads().find((t) => t.key === this.followed());
    if (!thread) return '';
    const name = this.threadName(thread);
    const from = thread.first.slice(0, 4);
    if (thread.stars.length === 1) {
      const star = this.stars().find((s) => s.id === thread.stars[0]);
      return this.t('galaxy.threadOne', { name, company: shortName(star?.name ?? ''), from });
    }
    return this.t('galaxy.thread', {
      name,
      count: thread.stars.length,
      total: this.model().missions,
      from,
      to: thread.current ? this.t('galaxy.today') : thread.last.slice(0, 4),
    });
  });

  private scene: GalaxyScene | null = null;
  private endTimer: ReturnType<typeof setTimeout> | undefined;
  private planetTimer: ReturnType<typeof setTimeout> | undefined;
  private sceneOffer: SceneOffer | null = null;

  constructor() {
    effect(() => {
      const open = this.galaxy.open();
      const dialog = this.dialog().nativeElement;
      untracked(() => {
        if (open && !dialog.open) {
          dialog.showModal();
          this.ensureScene();
          this.scene?.start();
        } else if (!open && dialog.open) {
          dialog.close();
        }
        if (!open) this.scene?.stop();
      });
    });

    // Content can refresh from the API after the first opening: rebuild the scene next time.
    effect(() => {
      this.model();
      untracked(() => {
        if (this.scene && !this.dialog().nativeElement.open) {
          this.scene.destroy();
          this.scene = null;
        }
      });
    });

    // Labels drawn on the canvas follow the language.
    effect(() => {
      this.locale.revision();
      this.locale.locale();
      const labels = this.sceneLabels();
      untracked(() => this.scene?.setLabels(labels));
    });

    // The canvas reads the color tokens, so it redraws when the theme changes.
    const themes = new MutationObserver(() => this.scene?.readPalette());
    themes.observe(this.document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    inject(DestroyRef).onDestroy(() => {
      themes.disconnect();
      clearTimeout(this.endTimer);
      clearTimeout(this.planetTimer);
      this.scene?.destroy();
    });
  }

  private ensureScene(): void {
    if (this.scene) return;
    // Without a 2D canvas (very old browsers, tests) the list, sheet and captions still work.
    if (typeof ResizeObserver !== 'function') return;
    try {
      this.scene = this.createScene();
    } catch {
      this.scene = null;
    }
  }

  private createScene(): GalaxyScene {
    return new GalaxyScene(this.canvas().nativeElement, this.model(), {
      reducedMotion: prefersReducedMotion(),
      labels: this.sceneLabels(),
      onPick: (pick) => this.onPick(pick),
      onYear: (year) => this.year.set(year),
    });
  }

  private sceneLabels() {
    const locale = this.locale.locale();
    return {
      today: this.t('galaxy.today'),
      comet: (comet: GalaxyComet) => resolveLocalized(comet.title, locale),
    };
  }

  private onPick(pick: ScenePick | null): void {
    if (!pick) return this.clearSelection();
    if (pick.kind === 'star') return this.select(pick.index);
    if (pick.kind === 'comet') return this.selectComet(pick.index);
    this.pickPlanet(pick.tech);
  }

  /** A planet of the open system: say where else it was used, then light its thread. */
  private pickPlanet(tech: string): void {
    const uses = this.stars().filter((s) => s.kind === 'mission' && s.techs.includes(tech));
    const line =
      uses.length > 1
        ? this.t('galaxy.planetMany', { tech, count: uses.length })
        : this.t('galaxy.planetOne', { tech, company: shortName(uses[0]?.name ?? '') });
    this.planet.set({ tech, line });
    this.scene?.highlightPlanet(tech);
    clearTimeout(this.planetTimer);
    if (uses.length > 1 && this.threads().some((t) => t.key === tech)) {
      this.planetTimer = setTimeout(() => {
        if (this.planet()?.tech !== tech) return;
        this.selectedIndex.set(-1);
        this.planet.set(null);
        this.followed.set(null);
        this.follow(tech);
      }, PLANET_THREAD_MS);
    }
  }

  protected selectComet(index: number, moveFocus = false): void {
    if (index < 0 || index >= this.comets().length) return;
    this.stopVoyage();
    this.listOpen.set(false);
    this.offerOpen.set(false);
    this.selectedIndex.set(-1);
    this.planet.set(null);
    this.cometIndex.set(index);
    this.scene?.focusComet(index);
    if (moveFocus) this.focusSheet();
  }

  protected toggleOffer(): void {
    if (this.offer()) {
      this.offer.set(null);
      this.sceneOffer = null;
      this.scene?.showOffer(null);
      return;
    }
    this.followed.set(null);
    this.offerOpen.set(true);
    afterNextRender(() => this.document.getElementById('galaxy-offer-text')?.focus(), {
      injector: this.injector,
    });
  }

  protected trySample(): void {
    this.offerText.set(this.t('match.sample'));
  }

  /** Same matching as /match (ADR 27): missions and projects light up by the topics they show. */
  protected applyOffer(): void {
    const content = this.store.content();
    if (!content) return;
    const result = matchOffer(this.offerText(), content, this.locale.locale());
    const topics: Topic[] = result.found.map((proof) => proof.topic);
    this.offer.set(result);
    this.offerOpen.set(false);
    this.followed.set(null);
    this.sceneOffer = {
      counts: new Map(result.places.map((place) => [place.id, place.topics.length])),
      tech: (name) => topics.some((topic) => mentions(name, topic)),
    };
    this.scene?.showOffer(this.sceneOffer);
  }

  /** How many of the offer's topics a mission shows, for its sheet. */
  protected offerScore(id: string): { count: number; total: number } | null {
    const offer = this.offer();
    const place = offer?.places.find((p) => p.id === id);
    if (!offer || !place) return null;
    return { count: place.topics.length, total: offer.found.length + offer.missing.length };
  }

  private focusSheet(): void {
    afterNextRender(() => this.starName()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Opens a star's sheet; from a button, focus moves to its name for screen readers. */
  protected select(index: number, moveFocus = false): void {
    if (index < 0 || index >= this.stars().length) return;
    this.stopVoyage();
    this.listOpen.set(false);
    this.offerOpen.set(false);
    this.followed.set(null);
    this.cometIndex.set(-1);
    this.planet.set(null);
    clearTimeout(this.planetTimer);
    this.selectedIndex.set(index);
    this.scene?.focus(index);
    if (moveFocus) this.focusSheet();
  }

  /** Back to the whole galaxy; a pasted offer stays lit. */
  protected clearSelection(): void {
    this.selectedIndex.set(-1);
    this.cometIndex.set(-1);
    this.planet.set(null);
    clearTimeout(this.planetTimer);
    this.scene?.reset();
    if (this.sceneOffer) this.scene?.showOffer(this.sceneOffer);
  }

  protected follow(key: string): void {
    const next = this.followed() === key ? null : key;
    this.offer.set(null);
    this.sceneOffer = null;
    this.followed.set(next);
    this.scene?.follow(next);
  }

  protected reset(): void {
    this.followed.set(null);
    this.offer.set(null);
    this.sceneOffer = null;
    this.selectedIndex.set(-1);
    this.cometIndex.set(-1);
    this.planet.set(null);
    this.scene?.reset();
  }

  protected startVoyage(): void {
    this.followed.set(null);
    this.offer.set(null);
    this.sceneOffer = null;
    this.cometIndex.set(-1);
    this.selectedIndex.set(-1);
    this.year.set(null);
    this.voyaging.set(true);
    this.scene?.startVoyage((index) => {
      if (index === null) return this.endVoyage();
      const star = this.stars()[index];
      if (!star) return;
      const role = resolveLocalized(star.title, this.locale.locale()).split(',')[0];
      this.voyageStop.set({
        year: star.start.slice(0, 4),
        line: `${shortName(star.name)} · ${role}`,
      });
    });
  }

  protected stopVoyage(): void {
    if (!this.voyaging()) return;
    this.scene?.stopVoyage();
    this.voyaging.set(false);
    this.voyageStop.set(null);
    clearTimeout(this.endTimer);
  }

  private endVoyage(): void {
    this.voyageStop.set({ year: this.t('galaxy.today'), line: this.t('galaxy.end') });
    this.endTimer = setTimeout(() => {
      this.voyaging.set(false);
      this.voyageStop.set(null);
      this.select(this.stars().length - 1);
    }, VOYAGE_END_MS);
  }

  protected threadName(thread: GalaxyThread): string {
    return thread.key === AI_THREAD ? this.t('galaxy.ai') : thread.key;
  }

  protected threadFamily(thread: GalaxyThread): string {
    return thread.key === AI_THREAD ? 'ai' : techFamily(thread.key);
  }

  protected family(tech: string): string {
    return techFamily(tech);
  }

  /** `2024.08 – today · 2 years and 5 months`, with plurals from `Intl`. */
  protected period(star: GalaxyStar): string {
    const locale = this.locale.locale();
    const dot = (ym: string) => ym.replace('-', '.');
    const range = `${dot(star.start)} – ${star.current || !star.end ? this.t('galaxy.today') : dot(star.end)}`;
    const { years, months } = splitMonths(star.months);
    const unit = (value: number, name: 'year' | 'month') =>
      new Intl.NumberFormat(locale, { style: 'unit', unit: name, unitDisplay: 'long' }).format(
        value,
      );
    const parts = [years ? unit(years, 'year') : '', months ? unit(months, 'month') : ''].filter(
      Boolean,
    );
    const duration = new Intl.ListFormat(locale, { type: 'conjunction' }).format(parts);
    return duration ? `${range} · ${duration}` : range;
  }

  protected bullets(star: GalaxyStar): string[] {
    return resolveLocalized(star.highlights ?? { en: '' }, this.locale.locale())
      .split('\n')
      .map((line) => line.replace(/^\s*[-*•]\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 3);
  }

  private t(key: string, params?: Record<string, unknown>): string {
    return this.transloco.translate(key, params, this.locale.locale());
  }
}
