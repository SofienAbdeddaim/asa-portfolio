import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LOCALES } from '@asa/shared';
import { ContentStore } from '../core/content.store';
import { heroFacts } from '../core/hero-facts';
import { LocaleService } from '../core/locale.service';
import { LocalizedPipe } from '../core/localized.pipe';
import { prefersReducedMotion } from '../core/motion';
import { XRAY_ADRS, XRAY_FACTS, XRAY_LAYERS, XrayService, type XrayLayer } from '../core/xray';
import { Icon } from '../shared/ui/icon';

/** Pause before the layers come apart, so the visitor sees the page whole first. */
const EXPLODE_DELAY_MS = 150;

/**
 * X-ray mode (ADR 26). A dialog that shows the first screen as three stacked layers, pulled apart
 * in 3D: the content (from the database), the components (Angular building blocks) and the design
 * (tokens). Each layer is explained in one sentence a non-developer can read, with a link to the
 * written decision. Opened from a quiet header button, the palette or the `xray` terminal command.
 */
@Component({
  selector: 'app-xray',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe, LocalizedPipe, Icon],
  template: `
    <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -- backdrop click is a mouse shortcut; Esc closes by keyboard -->
    <dialog
      #dialog
      class="xray card m-auto w-[min(34rem,calc(100vw-1rem))] max-h-[calc(100dvh-1rem)] overflow-y-auto p-0 text-fg shadow-2xl"
      [class.xray-open]="exploded()"
      [attr.data-focus]="focus()"
      aria-labelledby="xray-title"
      (close)="xray.hide()"
      (click)="onDialogClick($event)"
    >
      <div class="flex items-center gap-3 border-b border-line px-5 py-3">
        <h2 id="xray-title" class="font-display text-lg font-semibold">
          {{ 'xray.title' | transloco }}
        </h2>
        <button
          type="button"
          class="btn btn-ghost ms-auto size-10 min-h-10 px-0"
          [attr.aria-label]="'xray.close' | transloco"
          (click)="xray.hide()"
        >
          <app-icon name="close" />
        </button>
      </div>

      <div class="xray-stage" aria-hidden="true">
        <div class="xray-stack">
          <div class="xray-layer xray-design">
            <span class="xray-tag">3 · {{ 'xray.layers.design.name' | transloco }}</span>
            <span class="xray-grid"></span>
            <span class="xray-aa font-display">Aa</span>
            <span class="xray-swatches"><i></i><i></i><i></i><i></i></span>
          </div>
          <div class="xray-layer xray-components">
            <span class="xray-tag">2 · {{ 'xray.layers.components.name' | transloco }}</span>
            <span class="xray-box xray-box-intro"
              ><em class="font-mono">{{ 'xray.parts.intro' | transloco }}</em></span
            >
            <span class="xray-box xray-box-button"
              ><em class="font-mono">{{ 'xray.parts.button' | transloco }}</em></span
            >
            <span class="xray-box xray-box-facts"
              ><em class="font-mono">{{ 'xray.parts.facts' | transloco }}</em></span
            >
          </div>
          <div class="xray-layer xray-content">
            <span class="xray-tag">1 · {{ 'xray.layers.content.name' | transloco }}</span>
            @if (profile(); as p) {
              <span class="xray-status">{{ availabilityKey() | transloco }}</span>
              <span class="xray-name font-display">{{ p.fullName }}</span>
              <span class="xray-headline">{{ p.headline | localized: locale.locale() }}</span>
            }
            <span class="xray-cta">{{ 'hero.work' | transloco }}</span>
            <span class="xray-facts">
              @for (fact of facts(); track fact.key) {
                <span
                  ><b class="font-display">{{ fact.value }}</b
                  >{{ 'hero.' + fact.key | transloco }}</span
                >
              }
            </span>
          </div>
        </div>
      </div>

      <div class="px-5 pb-6">
        <p class="font-display text-xl leading-snug font-semibold">
          {{ 'xray.lead' | transloco }}
        </p>

        <div class="mt-4 grid grid-cols-3 gap-2">
          @for (layer of layers; track layer) {
            <button
              type="button"
              class="xray-pick"
              [attr.aria-pressed]="focus() === layer"
              (click)="focus.set(layer)"
            >
              {{ 'xray.layers.' + layer + '.name' | transloco }}
            </button>
          }
        </div>

        <div class="card mt-3 p-4" aria-live="polite">
          <p>{{ 'xray.layers.' + focus() + '.text' | transloco }}</p>
          <p class="mt-2 font-mono text-xs text-muted" dir="ltr">
            {{ 'xray.layers.' + focus() + '.stack' | transloco }}
          </p>
          <a
            class="mt-3 inline-flex text-link underline-offset-4 hover:underline min-h-11 items-center gap-1.5 font-semibold"
            [href]="adr()"
            target="_blank"
            rel="noopener"
            >{{ 'xray.decision' | transloco }}
            <app-icon name="external" class="size-4" />
          </a>
        </div>

        <dl class="xray-proof mt-4">
          <div>
            <dt>{{ 'xray.proof.tests' | transloco }}</dt>
            <dd class="font-display">{{ proof.tests }}+</dd>
          </div>
          <div>
            <dt>{{ 'xray.proof.languages' | transloco }}</dt>
            <dd class="font-display">{{ languages }}</dd>
          </div>
          <div>
            <dt>{{ 'xray.proof.decisions' | transloco }}</dt>
            <dd class="font-display">{{ proof.adrs }}</dd>
          </div>
        </dl>
      </div>
    </dialog>
  `,
})
export class Xray {
  protected readonly xray = inject(XrayService);
  protected readonly locale = inject(LocaleService);
  private readonly store = inject(ContentStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly layers = XRAY_LAYERS;
  protected readonly proof = XRAY_FACTS;
  protected readonly languages = LOCALES.length;

  /** Whether the layers are pulled apart (a moment after opening). */
  protected readonly exploded = signal(false);
  /** The layer being explained; the others fade back. */
  protected readonly focus = signal<XrayLayer>('content');

  protected readonly profile = computed(() => this.store.content()?.profile ?? null);
  protected readonly facts = computed(() => heroFacts(this.store.content()?.experiences ?? []));
  protected readonly availabilityKey = computed(() => {
    const status = this.profile()?.availability.status;
    return status === 'limited'
      ? 'hero.limited'
      : status === 'closed'
        ? 'hero.closed'
        : 'hero.available';
  });
  protected readonly adr = computed(() => XRAY_ADRS[this.focus()]);

  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.xray.open() && !dialog.open) {
        this.focus.set('content');
        this.exploded.set(false);
        dialog.showModal();
        clearTimeout(this.timer);
        if (prefersReducedMotion()) this.exploded.set(true);
        else this.timer = setTimeout(() => this.exploded.set(true), EXPLODE_DELAY_MS);
      } else if (!this.xray.open() && dialog.open) {
        dialog.close();
      }
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  /** A click on the backdrop lands on the dialog element itself, not on its content. */
  protected onDialogClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.xray.hide();
  }
}
