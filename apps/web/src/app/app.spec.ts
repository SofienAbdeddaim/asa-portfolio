import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import type { Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router, TitleStrategy, provideRouter, withComponentInputBinding } from '@angular/router';
import { fakeAdminApi, httpError } from '../testing/admin-helpers';
import { CONTENT_FIXTURE } from '../testing/content.fixture';
import { AdminApi } from './admin/admin-api';
import { App } from './app';
import { routes } from './app.routes';
import { CommandService } from './core/command.service';
import { ContentStore } from './core/content.store';
import { provideI18n } from './core/i18n';
import { LocaleService } from './core/locale.service';
import { PageTitleStrategy } from './core/page-title.strategy';
import { XrayService } from './core/xray';

// jsdom lacks modal <dialog> and scrollIntoView; real browsers provide both.
beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => undefined;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

async function setup(url: string, extra: Provider[] = [], content = CONTENT_FIXTURE) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes, withComponentInputBinding()),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideI18n(),
      { provide: TitleStrategy, useClass: PageTitleStrategy },
      ...extra,
    ],
  });
  TestBed.inject(ContentStore).seed(content);
  const fixture = TestBed.createComponent(App);
  const router = TestBed.inject(Router);
  const go = async (target: string) => {
    await router.navigateByUrl(target);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await go(url);
  return { fixture, el: fixture.nativeElement as HTMLElement, go };
}

describe('locale routing', () => {
  it('redirects the root to the default locale', async () => {
    await setup('/');
    expect(TestBed.inject(Router).url).toBe('/en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('sets lang and dir=rtl for Arabic and translates the page and title', async () => {
    const { el } = await setup('/ar');
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(TestBed.inject(Title).getTitle()).toBe('Alex Placeholder · مهندس برمجيات أول');
    expect(el.querySelector('app-hero')?.textContent).toContain('اطّلع على مسيرتي');
    expect(el.querySelector('#about-title')?.textContent).toContain('نبذة');
  });

  it('renders French with ltr direction', async () => {
    const { el } = await setup('/fr');
    expect(document.documentElement.dir).toBe('ltr');
    // The fixture has no French headline, so the English one is used.
    expect(TestBed.inject(Title).getTitle()).toBe('Alex Placeholder · Senior Software Engineer');
    expect(el.querySelector('#experience-title')?.textContent).toContain('Parcours');
  });

  it('sends unknown locales to the default locale 404', async () => {
    const { el } = await setup('/xx');
    expect(TestBed.inject(Router).url).toBe('/en/404');
    expect(el.querySelector('h1')?.textContent).toContain('Page not found');
  });

  it('shows a localized 404 for unknown pages inside a locale', async () => {
    const { el } = await setup('/fr/nope');
    expect(el.querySelector('h1')?.textContent).toContain('Page introuvable');
  });
});

describe('language switcher', () => {
  it('renders real links to the same page in each language, marking the current one', async () => {
    const { el } = await setup('/fr/nope');
    const links = [...el.querySelectorAll<HTMLAnchorElement>('app-language-switcher a')];
    const unique = links.slice(0, 3);
    expect(unique.map((a) => a.getAttribute('href'))).toEqual(['/fr/nope', '/en/nope', '/ar/nope']);
    expect(unique.map((a) => a.getAttribute('hreflang'))).toEqual(['fr', 'en', 'ar']);
    expect(unique.filter((a) => a.getAttribute('aria-current') === 'true')).toHaveLength(1);
    expect(unique[0]?.getAttribute('aria-current')).toBe('true');
  });

  it('switches language on the same page without rebuilding it', async () => {
    const { el, go } = await setup('/en');
    const before = el.querySelector('app-home-page');
    expect(before).not.toBeNull();
    await go('/ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(el.querySelector('app-home-page')).toBe(before);
    expect(TestBed.inject(LocaleService).locale()).toBe('ar');
  });
});

describe('shell', () => {
  it('has a skip link, a main landmark and a navigation to every section', async () => {
    const { el } = await setup('/en');
    expect(el.querySelector('a[href="#main"]')?.textContent).toContain('Skip to main content');
    expect(el.querySelector('[role="main"]#main')).not.toBeNull();
    // The section links appear in both the desktop bar (with the blog) and the mobile menu (with
    // the blog, the CV and the job offer match page).
    expect(el.querySelectorAll('nav[aria-label="Main navigation"] a')).toHaveLength(16);
  });

  it('opens and closes the command palette with Ctrl+K', async () => {
    const { fixture, el } = await setup('/en');
    const commands = TestBed.inject(CommandService);
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true }),
    );
    fixture.detectChanges();
    await fixture.whenStable();
    expect(commands.open()).toBe(true);
    expect(el.querySelector('dialog')?.hasAttribute('open')).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'K', metaKey: true }));
    expect(commands.open()).toBe(false);
  });

  it('registers translated commands: sections, pages, languages and theme', async () => {
    await setup('/en');
    const commands = TestBed.inject(CommandService);
    expect(commands.commands().map((c) => c.id)).toEqual([
      'home',
      'go-about',
      'go-experience',
      'go-skills',
      'go-projects',
      'go-kind',
      'go-contact',
      'go-blog',
      'go-cv',
      'go-match',
      'lang-fr',
      'lang-ar',
      'theme',
      'xray',
    ]);
    const label = (id: string) => commands.commands().find((c) => c.id === id)?.label;
    expect(label('lang-fr')).toBe('Switch language to Français');
    expect(label('go-experience')).toBe('Go to Experience');
  });

  it('leaves empty sections and an empty blog out of the menu and the palette', async () => {
    const empty = { ...CONTENT_FIXTURE, projects: [], testimonials: [], posts: [] };
    const { el } = await setup('/en', [], empty);
    const links = [...el.querySelectorAll('nav[aria-label="Main navigation"] a')].map((a) =>
      a.getAttribute('href'),
    );
    expect(links).not.toContain('/en#projects');
    expect(links).not.toContain('/en#kind');
    expect(links).not.toContain('/en/blog');
    expect(links).toContain('/en#experience');
    expect(links).toContain('/en/cv');
    const ids = TestBed.inject(CommandService)
      .commands()
      .map((c) => c.id);
    expect(ids).not.toContain('go-projects');
    expect(ids).not.toContain('go-kind');
    expect(ids).not.toContain('go-blog');
    expect(ids).toContain('go-cv');
  });

  it('filters, navigates with the keyboard and runs the selected command', async () => {
    const { fixture, el } = await setup('/en');
    const router = TestBed.inject(Router);
    TestBed.inject(CommandService).show();
    fixture.detectChanges();
    await fixture.whenStable();

    const input = el.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    input.value = 'arab';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const options = el.querySelectorAll('[role="option"]');
    expect(options).toHaveLength(1);
    expect(options[0]?.getAttribute('aria-selected')).toBe('true');
    expect(input.getAttribute('aria-activedescendant')).toBe('command-lang-ar');

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    await fixture.whenStable();
    expect(router.url).toBe('/ar');
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('jumps to a section from the palette', async () => {
    const { fixture } = await setup('/en');
    const target = document.getElementById('skills')!;
    const spy = vi.spyOn(target, 'scrollIntoView');
    TestBed.inject(CommandService)
      .commands()
      .find((c) => c.id === 'go-skills')!
      .run();
    fixture.detectChanges();
    expect(spy).toHaveBeenCalled();
  });

  it('moves the active option with arrow keys and wraps around', async () => {
    const { fixture, el } = await setup('/en');
    TestBed.inject(CommandService).show();
    fixture.detectChanges();
    const input = el.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    const press = (key: string) => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
      fixture.detectChanges();
    };
    press('ArrowUp');
    expect(input.getAttribute('aria-activedescendant')).toBe('command-xray');
    press('ArrowDown');
    expect(input.getAttribute('aria-activedescendant')).toBe('command-home');
    press('End');
    expect(input.getAttribute('aria-activedescendant')).toBe('command-xray');
    press('Home');
    expect(input.getAttribute('aria-activedescendant')).toBe('command-home');
  });

  it('closes the palette from a backdrop click and shows an empty state', async () => {
    const { fixture, el } = await setup('/en');
    const commands = TestBed.inject(CommandService);
    commands.show();
    fixture.detectChanges();
    const input = el.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    input.value = 'zzzz';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.querySelector('#palette-list')?.textContent).toContain('No matching command');

    el.querySelector('dialog')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(commands.open()).toBe(false);
  });

  it('turns into a terminal for developer commands, with history and completion', async () => {
    vi.useFakeTimers();
    try {
      const { fixture, el } = await setup('/en');
      TestBed.inject(CommandService).show();
      fixture.detectChanges();
      const input = el.querySelector<HTMLInputElement>('dialog input')!;
      const type = (value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      const press = (key: string) => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
        fixture.detectChanges();
      };

      // Typing a command offers it in the list; a full command puts the prompt in front.
      type('who');
      expect(el.querySelector('#command-shell-whoami')?.textContent).toContain('whoami');
      type('whoami');
      expect(el.querySelector('dialog')?.textContent).toContain('alex@asa:~$');

      press('Enter');
      vi.runAllTimers();
      fixture.detectChanges();
      const log = el.querySelector('#palette-log')!;
      expect(log.getAttribute('role')).toBe('log');
      expect(log.textContent).toContain('Alex Placeholder');
      expect(el.querySelector('#palette-list')).toBeNull();
      expect(input.getAttribute('role')).toBeNull();

      type('git');
      press('Tab');
      expect(input.value).toBe('git log --oneline');
      press('Enter');
      vi.runAllTimers();
      fixture.detectChanges();
      expect(log.textContent).toContain('feat(example-corp): Lead Engineer');

      press('ArrowUp');
      expect(input.value).toBe('git log --oneline');
      press('ArrowUp');
      expect(input.value).toBe('whoami');

      type('clear');
      press('Enter');
      expect(el.querySelector('#palette-log')?.textContent?.trim()).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('runs sudo hire straight from the search and lands on the contact section', async () => {
    vi.useFakeTimers();
    try {
      const { fixture, el } = await setup('/en');
      const commands = TestBed.inject(CommandService);
      const contact = document.getElementById('contact')!;
      const spy = vi.spyOn(contact, 'scrollIntoView');
      commands.show();
      fixture.detectChanges();
      const input = el.querySelector<HTMLInputElement>('dialog input')!;
      input.value = 'sudo hire alex';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
      fixture.detectChanges();
      vi.advanceTimersByTime(200);
      fixture.detectChanges();
      expect(el.querySelector('#palette-log')?.textContent).toContain('access granted.');
      expect(commands.open()).toBe(true);
      vi.runAllTimers();
      fixture.detectChanges();
      expect(commands.open()).toBe(false);
      expect(spy).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('closes from the exit command and starts fresh next time', async () => {
    const { fixture, el } = await setup('/en');
    const commands = TestBed.inject(CommandService);
    commands.show();
    fixture.detectChanges();
    const input = el.querySelector<HTMLInputElement>('dialog input')!;
    input.value = 'exit';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    fixture.detectChanges();
    expect(commands.open()).toBe(false);
    commands.show();
    fixture.detectChanges();
    expect(el.querySelector('#palette-list')).not.toBeNull();
  });

  it('opens the X-ray view from the quiet header button and explains each layer', async () => {
    vi.useFakeTimers();
    try {
      const { fixture, el } = await setup('/en');
      const xray = TestBed.inject(XrayService);
      el.querySelector<HTMLButtonElement>(
        'button[aria-label="X-ray: see how this site is built"]',
      )!.click();
      fixture.detectChanges();
      const dialog = el.querySelector<HTMLDialogElement>('dialog[aria-labelledby="xray-title"]')!;
      expect(xray.open()).toBe(true);
      expect(dialog.open).toBe(true);
      // The page shows whole first, then the layers come apart.
      expect(dialog.classList).not.toContain('xray-open');
      vi.runAllTimers();
      fixture.detectChanges();
      expect(dialog.classList).toContain('xray-open');
      expect(dialog.querySelector('.xray-content')?.textContent).toContain('Alex Placeholder');
      expect(dialog.textContent).toContain('Texts and figures come from a database');
      expect(dialog.querySelector('a[target="_blank"]')?.getAttribute('href')).toContain('0009-');

      const picks = [...dialog.querySelectorAll<HTMLButtonElement>('.xray-pick')];
      expect(picks.map((b) => b.textContent?.trim())).toEqual(['Content', 'Components', 'Design']);
      picks[1]!.click();
      fixture.detectChanges();
      expect(dialog.dataset['focus']).toBe('components');
      expect(picks[1]!.getAttribute('aria-pressed')).toBe('true');
      expect(dialog.textContent).toContain('Angular building blocks');
      expect(dialog.querySelector('a[target="_blank"]')?.getAttribute('href')).toContain('0018-');

      dialog.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();
      fixture.detectChanges();
      expect(xray.open()).toBe(false);
      expect(dialog.open).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the X-ray view from the xray terminal command', async () => {
    vi.useFakeTimers();
    try {
      const { fixture, el } = await setup('/en');
      const commands = TestBed.inject(CommandService);
      commands.show();
      fixture.detectChanges();
      const input = el.querySelector<HTMLInputElement>('dialog input')!;
      input.value = 'xray';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
      fixture.detectChanges();
      expect(el.querySelector('#palette-log')?.textContent).toContain('X-ray on.');
      vi.runAllTimers();
      fixture.detectChanges();
      expect(commands.open()).toBe(false);
      expect(TestBed.inject(XrayService).open()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cycles the theme from the toggle', async () => {
    const { fixture, el } = await setup('/en');
    const button = el.querySelector<HTMLButtonElement>('app-theme-toggle button')!;
    const before = button.getAttribute('aria-label');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-label')).not.toBe(before);
  });
});

describe('back-office area', () => {
  async function admin() {
    const api = fakeAdminApi();
    api['me']!.mockRejectedValue(httpError(401));
    api['refresh']!.mockRejectedValue(httpError(401));
    return setup('/admin/login', [{ provide: AdminApi, useValue: api }]);
  }

  it('runs without the public header, footer and palette, and has a single main region', async () => {
    const { el } = await admin();
    expect(TestBed.inject(Router).url).toBe('/admin/login');
    expect(el.querySelector('app-site-header')).toBeNull();
    expect(el.querySelector('footer')).toBeNull();
    expect(el.querySelector('app-command-palette')).toBeNull();
    expect(el.querySelector('app-xray')).toBeNull();
    expect(el.querySelector('[role="main"]')).toBeNull();
    expect(el.querySelectorAll('main')).toHaveLength(1);
    expect(el.querySelector('h1')?.textContent).toBe('Sign in');
    expect(TestBed.inject(Title).getTitle()).toBe('Sign in · ASA');
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    );
  });

  it('does not open the public command palette with Ctrl+K', async () => {
    await admin();
    const commands = TestBed.inject(CommandService);
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true }),
    );
    expect(commands.open()).toBe(false);
  });

  it('sends visitors who are not signed in from /admin to the sign-in page', async () => {
    const api = fakeAdminApi();
    api['me']!.mockRejectedValue(httpError(401));
    api['refresh']!.mockRejectedValue(httpError(401));
    await setup('/admin/profile', [{ provide: AdminApi, useValue: api }]);
    expect(TestBed.inject(Router).url).toBe('/admin/login');
  });

  it('removes the noindex tag again on public pages', async () => {
    const { go } = await admin();
    await go('/en');
    // Public pages are indexable: the back-office's noindex tag is replaced.
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'index, follow',
    );
    expect(document.querySelector('header')).not.toBeNull();
  });
});
