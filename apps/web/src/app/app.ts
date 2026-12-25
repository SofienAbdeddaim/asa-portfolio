import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LOCALES } from '@asa/shared';
import { CommandService, type Command } from './core/command.service';
import { ContentStore } from './core/content.store';
import { LocaleService } from './core/locale.service';
import { AudienceService } from './core/audience';
import { RouteFocusService } from './core/route-focus.service';
import { goToSection } from './core/sections';
import { ScrollService } from './core/scroll.service';
import { ThemeService } from './core/theme.service';
import { ArabicFonts } from './layout/arabic-fonts';
import { CommandPalette } from './layout/command-palette';
import { LANGUAGE_NAMES } from './layout/language-switcher';
import { SiteHeader } from './layout/site-header';
import { Xray } from './layout/xray';
import { XrayService } from './core/xray';
import { GalaxyService } from './core/galaxy';
import { Galaxy } from './layout/galaxy';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, TranslocoPipe, SiteHeader, CommandPalette, Xray, Galaxy, ArabicFonts],
  host: { '(document:keydown)': 'onKeydown($event)' },
  template: `
    @if (locale.direction() === 'rtl') {
      <app-arabic-fonts />
    }

    @if (!admin()) {
      <a
        href="#main"
        class="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:font-semibold focus:text-bg"
        >{{ 'app.skipToContent' | transloco }}</a
      >

      <div
        class="scroll-progress pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5"
        style="transform: scaleX(0); background: var(--grad)"
        aria-hidden="true"
      ></div>

      <app-site-header />
    }

    <!-- One outlet for both areas. The back-office pages bring their own landmarks. -->
    <div
      [attr.role]="admin() ? null : 'main'"
      [attr.id]="admin() ? null : 'main'"
      [attr.tabindex]="admin() ? null : -1"
      class="outline-none"
    >
      <router-outlet />
    </div>

    @if (!admin()) {
      <footer class="border-t border-line py-8">
        <div
          class="container-page flex flex-wrap items-center justify-between gap-4 text-sm text-muted"
        >
          <p>{{ 'footer.note' | transloco }}</p>
          <a href="#main" class="nav-link inline-flex min-h-11 items-center">{{
            'footer.top' | transloco
          }}</a>
        </div>
      </footer>

      <app-command-palette />
      <app-xray />
      <!-- The career galaxy (ADR 28) is fetched only when a visitor first opens it. -->
      @if (galaxy.requested()) {
        @defer (on immediate) {
          <app-galaxy />
        }
      }
    }

    <!-- Says that the language changed; page changes are announced by moving focus (RouteFocusService). -->
    <p class="sr-only" role="status" aria-live="polite">{{ routeFocus.announcement() }}</p>
  `,
})
export class App {
  protected readonly locale = inject(LocaleService);
  protected readonly commands = inject(CommandService);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);

  /** The back-office runs without the public header, footer and palette. */
  protected readonly admin = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects.startsWith('/admin')),
    ),
    { initialValue: this.router.url.startsWith('/admin') },
  );
  private readonly transloco = inject(TranslocoService);
  private readonly store = inject(ContentStore);
  private readonly theme = inject(ThemeService);
  private readonly xray = inject(XrayService);
  protected readonly galaxy = inject(GalaxyService);
  protected readonly routeFocus = inject(RouteFocusService);

  constructor() {
    inject(ScrollService).start();
    this.routeFocus.start();
    inject(AudienceService).start();
    if (isPlatformBrowser(inject(PLATFORM_ID))) this.greetConsole();

    // Labels are translated, so the shell's commands are rebuilt whenever translations load. They
    // also follow the content: empty sections and an empty blog are not offered (ADR 22).
    effect(() => {
      this.locale.revision(); // translations finished loading
      const current = this.locale.locale();
      const t = (key: string, params?: Record<string, unknown>) =>
        this.transloco.translate(key, params, current);
      const navigate = t('commands.group.navigate');
      const languageGroup = t('commands.group.language');

      const sectionCommands: Command[] = this.store.sections().map(({ id }) => ({
        id: `go-${id}`,
        label: t('commands.goTo', { section: t(`nav.${id}`) }),
        keywords: t(`nav.${id}`),
        group: navigate,
        run: () => {
          if (this.router.url.split(/[?#]/)[0] !== `/${current}`) {
            void this.router.navigate(['/', current], { fragment: id });
          } else {
            goToSection(this.document, id);
          }
        },
      }));

      const pages = this.store.hasPosts()
        ? (['blog', 'cv', 'match'] as const)
        : (['cv', 'match'] as const);
      const pageCommands: Command[] = pages.map((id) => ({
        id: `go-${id}`,
        label: t('commands.goTo', { section: t(`nav.${id}`) }),
        keywords: t(`nav.${id}`),
        group: navigate,
        run: () => void this.router.navigate(['/', current, id]),
      }));

      this.commands.register('shell', [
        {
          id: 'home',
          label: t('commands.goHome'),
          keywords: t('nav.home'),
          group: navigate,
          run: () => void this.router.navigate(['/', current]).then(() => scrollTo({ top: 0 })),
        },
        ...sectionCommands,
        ...pageCommands,
        ...LOCALES.filter((code) => code !== current).map((code) => ({
          id: `lang-${code}`,
          label: t('language.switchTo', { language: LANGUAGE_NAMES[code] }),
          keywords: `${code} ${LANGUAGE_NAMES[code]} ${t(`language.names.${code}`)}`,
          group: languageGroup,
          run: () => void this.router.navigateByUrl(this.locale.urlFor(code)),
        })),
        {
          id: 'theme',
          label: t('commands.toggleTheme'),
          keywords: 'dark light system',
          group: t('commands.group.appearance'),
          run: () => this.theme.cycle(),
        },
        {
          id: 'galaxy',
          label: t('galaxy.open'),
          keywords: `galaxy galaxie 3d ${t('nav.experience')}`,
          group: t('commands.group.appearance'),
          run: () => this.galaxy.show(),
        },
        {
          id: 'xray',
          label: t('xray.open'),
          keywords: 'xray x-ray',
          group: t('commands.group.appearance'),
          run: () => this.xray.show(),
        },
      ]);
    });
  }

  /** A signed note for visitors who open the browser console, pointing at the hidden terminal. */
  private greetConsole(): void {
    let greeted = false;
    effect(() => {
      this.locale.revision();
      const name = this.store.profile()?.fullName;
      if (greeted || !name || this.admin()) return;
      const t = (key: string) => this.transloco.translate(key, {}, this.locale.locale());
      if (t('console.hello') === 'console.hello') return; // translations still loading
      greeted = true;
      // The console note is the feature (ADR 23).
      console.info(
        `%c${name}%c\n${t('console.hello')}\n${t('console.hint')}`,
        'font: 700 18px system-ui; color: #2f6bf0',
        'font: 13px ui-monospace, monospace',
      );
    });
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.admin() && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.commands.toggle();
    }
  }
}
