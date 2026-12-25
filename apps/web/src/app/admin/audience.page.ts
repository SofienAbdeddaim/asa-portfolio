import {
  AUDIENCE_ACTIONS,
  AUDIENCE_PAGES,
  AUDIENCE_SOURCES,
  LOCALES,
  type AudienceDay,
} from '@asa/shared';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AUDIENCE_OPT_OUT_KEY, excludeThisBrowser } from '../core/audience';
import { AdminApi } from './admin-api';
import { apiMessage } from './api-error';

type Status = 'loading' | 'ready' | 'error';

const PERIODS = [7, 30, 90, 365] as const;

const PAGE_LABELS: Record<(typeof AUDIENCE_PAGES)[number], string> = {
  home: 'Home page',
  cv: 'CV',
  match: 'Paste an offer (/match)',
  blog: 'Blog',
  post: 'Blog posts',
  'not-found': 'Page not found',
};

const ACTION_LABELS: Record<(typeof AUDIENCE_ACTIONS)[number], string> = {
  galaxy: 'Opened the 3D galaxy',
  offer: 'Compared a real offer',
  'cv-print': 'Printed or saved the CV',
  contact: 'Used a contact link',
};

const SOURCE_LABELS: Record<(typeof AUDIENCE_SOURCES)[number], string> = {
  direct: 'Direct or hidden',
  linkedin: 'LinkedIn',
  google: 'Google',
  bing: 'Bing',
  github: 'GitHub',
  malt: 'Malt',
  indeed: 'Indeed',
  wttj: 'Welcome to the Jungle',
  other: 'Other sites',
};

const LANG_LABELS = { fr: 'French', en: 'English', ar: 'Arabic' } as const;

interface Row {
  label: string;
  count: number;
}

const sum = (days: AudienceDay[], pick: (day: AudienceDay) => number | undefined): number =>
  days.reduce((total, day) => total + (pick(day) ?? 0), 0);

const rows = <K extends string>(
  keys: readonly K[],
  labels: Record<K, string>,
  days: AudienceDay[],
  pick: (day: AudienceDay, key: K) => number | undefined,
): Row[] =>
  keys
    .map((key) => ({ label: labels[key], count: sum(days, (day) => pick(day, key)) }))
    .sort((a, b) => b.count - a.count);

/**
 * Cookieless audience counters (ADR 29): visits per day, which pages and features recruiters use
 * and where they came from. Only totals exist, so there is nothing about a single visitor here.
 */
@Component({
  selector: 'app-audience-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="flex flex-wrap items-center justify-between gap-4">
      <h1 class="text-4xl" tabindex="-1">Audience</h1>
      <div class="flex flex-wrap gap-2" role="group" aria-label="Period">
        @for (period of periods; track period) {
          <button
            type="button"
            class="a-btn min-h-10 px-3 text-sm"
            [class.a-btn-primary]="days() === period"
            [attr.aria-pressed]="days() === period"
            (click)="load(period)"
          >
            {{ period === 365 ? '1 year' : period + ' days' }}
          </button>
        }
      </div>
    </header>
    <p class="a-help mt-2">
      Counted without cookies or identifiers: one visit is one page load that came from outside the
      site. Robots, test browsers, visitors who ask not to be tracked and this browser are left out.
      Days are in UTC.
    </p>

    @switch (status()) {
      @case ('loading') {
        <div class="mt-6 grid gap-3" aria-busy="true">
          @for (n of [1, 2, 3]; track n) {
            <div class="a-card h-24 animate-pulse bg-surface-2"></div>
          }
        </div>
      }
      @case ('error') {
        <div class="a-card mt-6 p-6">
          <p class="a-error" role="alert">{{ error() }}</p>
          <button type="button" class="a-btn mt-4" (click)="load(days())">Try again</button>
        </div>
      }
      @default {
        <dl class="mt-6 grid gap-3 sm:grid-cols-3">
          <div class="a-card p-4">
            <dt class="a-help">Visits</dt>
            <dd class="font-display text-4xl font-semibold">{{ visits() }}</dd>
          </div>
          <div class="a-card p-4">
            <dt class="a-help">Pages viewed</dt>
            <dd class="font-display text-4xl font-semibold">{{ views() }}</dd>
          </div>
          <div class="a-card p-4">
            <dt class="a-help">CV views</dt>
            <dd class="font-display text-4xl font-semibold">{{ cvViews() }}</dd>
          </div>
        </dl>

        <section class="a-card mt-6 p-4" aria-labelledby="audience-daily">
          <h2 id="audience-daily" class="text-2xl">Visits per day</h2>
          <div
            class="mt-4 flex h-40 items-end gap-px"
            role="img"
            [attr.aria-label]="'Visits per day, highest: ' + peak()"
          >
            @for (day of report(); track day.day) {
              <div
                class="min-w-0 flex-1 rounded-t-sm"
                [style.height.%]="peak() ? (day.visits / peak()) * 100 : 0"
                [style.min-height.px]="day.visits ? 2 : 0"
                style="background: var(--accent)"
                [title]="day.day + ': ' + day.visits"
              ></div>
            }
          </div>
          <p class="a-help mt-2 flex justify-between">
            <span>{{ report()[0]?.day }}</span
            ><span>{{ report().at(-1)?.day }}</span>
          </p>
        </section>

        <div class="mt-6 grid gap-6 lg:grid-cols-2">
          @for (table of tables(); track table.title) {
            <section class="a-card p-4" [attr.aria-labelledby]="table.id">
              <h2 [id]="table.id" class="text-2xl">{{ table.title }}</h2>
              <table class="mt-3 w-full text-start">
                <thead class="sr-only">
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Count</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of table.rows; track row.label) {
                    <tr class="border-t border-line">
                      <th scope="row" class="py-2 text-start font-normal">{{ row.label }}</th>
                      <td class="py-2 text-end font-semibold tabular-nums">{{ row.count }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </section>
          }
        </div>
      }
    }

    <section class="a-card mt-6 p-4" aria-labelledby="audience-self">
      <h2 id="audience-self" class="text-2xl">This browser</h2>
      <p class="mt-2">
        {{
          excluded()
            ? 'Your visits from this browser are not counted (set when you signed in).'
            : 'Your visits from this browser are counted.'
        }}
      </p>
      <button type="button" class="a-btn mt-3" (click)="toggleSelf()">
        {{ excluded() ? 'Count my visits again' : 'Stop counting my visits' }}
      </button>
    </section>
  `,
})
export class AudiencePage {
  private readonly api = inject(AdminApi);

  protected readonly periods = PERIODS;
  protected readonly days = signal<number>(30);
  protected readonly status = signal<Status>('loading');
  protected readonly error = signal('');
  protected readonly report = signal<AudienceDay[]>([]);
  protected readonly excluded = signal(this.readExcluded());

  protected readonly visits = computed(() => sum(this.report(), (day) => day.visits));
  protected readonly views = computed(() =>
    sum(this.report(), (day) => Object.values(day.views).reduce((a, b) => a + (b ?? 0), 0)),
  );
  protected readonly cvViews = computed(() => sum(this.report(), (day) => day.views.cv));
  protected readonly peak = computed(() => Math.max(0, ...this.report().map((day) => day.visits)));

  protected readonly tables = computed(() => {
    const days = this.report();
    return [
      {
        id: 'audience-pages',
        title: 'Pages',
        rows: rows(AUDIENCE_PAGES, PAGE_LABELS, days, (day, key) => day.views[key]),
      },
      {
        id: 'audience-actions',
        title: 'Features used',
        rows: rows(AUDIENCE_ACTIONS, ACTION_LABELS, days, (day, key) => day.actions[key]),
      },
      {
        id: 'audience-sources',
        title: 'Where visits came from',
        rows: rows(AUDIENCE_SOURCES, SOURCE_LABELS, days, (day, key) => day.sources[key]),
      },
      {
        id: 'audience-langs',
        title: 'Languages (pages viewed)',
        rows: rows(LOCALES, LANG_LABELS, days, (day, key) => day.langs[key]),
      },
    ];
  });

  constructor() {
    void this.load(30);
  }

  protected async load(days: number): Promise<void> {
    this.days.set(days);
    this.status.set('loading');
    try {
      this.report.set((await this.api.audience(days)).days);
      this.status.set('ready');
    } catch (error) {
      this.error.set(apiMessage(error));
      this.status.set('error');
    }
  }

  protected toggleSelf(): void {
    try {
      if (this.excluded()) localStorage.removeItem(AUDIENCE_OPT_OUT_KEY);
      else excludeThisBrowser();
    } catch {
      // Storage blocked: nothing to change.
    }
    this.excluded.set(this.readExcluded());
  }

  private readExcluded(): boolean {
    try {
      return localStorage.getItem(AUDIENCE_OPT_OUT_KEY) === '1';
    } catch {
      return false;
    }
  }
}
