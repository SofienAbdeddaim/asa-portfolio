import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AUDIENCE_OPT_OUT_KEY, AUDIENCE_URL, AudienceService, audiencePage } from './audience';

describe('audiencePage', () => {
  it('names the public pages and ignores the back-office', () => {
    expect(audiencePage('/fr')).toEqual({ lang: 'fr', page: 'home', path: '' });
    expect(audiencePage('/en/#contact')?.page).toBe('home');
    expect(audiencePage('/ar/cv?print=1')).toEqual({ lang: 'ar', page: 'cv', path: '/cv' });
    expect(audiencePage('/en/match')?.page).toBe('match');
    expect(audiencePage('/en/blog')?.page).toBe('blog');
    expect(audiencePage('/en/blog/a-post')?.page).toBe('post');
    expect(audiencePage('/en/nope/deeper')?.page).toBe('not-found');
    expect(audiencePage('/admin/audience')).toBeNull();
  });
});

describe('AudienceService', () => {
  let beacon: ReturnType<typeof vi.fn>;
  const sent = async () =>
    Promise.all(
      beacon.mock.calls.map(async (call) => {
        const [url, blob] = call as [string, Blob];
        return {
          url,
          type: blob.type,
          body: JSON.parse(await blob.text()) as Record<string, unknown>,
        };
      }),
    );

  function start() {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    const audience = TestBed.inject(AudienceService);
    audience.start();
    return { audience, router: TestBed.inject(Router) };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    beacon = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'sendBeacon');
    Reflect.deleteProperty(navigator, 'doNotTrack');
  });

  it('sends one view per page once idle, with the source on the first page only', async () => {
    const { audience, router } = start();
    await router.navigateByUrl('/fr');
    await router.navigateByUrl('/en'); // language switch: same page
    await router.navigateByUrl('/en#projects'); // section jump: same page
    await router.navigateByUrl('/en/cv');
    audience.action('cv-print');
    expect(beacon).not.toHaveBeenCalled();
    vi.runAllTimers();

    const hits = await sent();
    expect(hits.every((hit) => hit.url === AUDIENCE_URL && hit.type === 'application/json')).toBe(
      true,
    );
    expect(hits.map((hit) => hit.body)).toEqual([
      { kind: 'view', name: 'home', lang: 'fr', source: 'direct' },
      { kind: 'view', name: 'cv', lang: 'en' },
      { kind: 'action', name: 'cv-print', lang: 'en' },
    ]);
  });

  it('sends nothing for the back-office or before any public page', async () => {
    const { audience, router } = start();
    audience.action('galaxy');
    await router.navigateByUrl('/admin/audience');
    vi.runAllTimers();
    expect(beacon).not.toHaveBeenCalled();
  });

  it('falls back to a keepalive fetch without cookies when the beacon is refused', async () => {
    beacon.mockReturnValue(false);
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    const { router } = start();
    await router.navigateByUrl('/en/match');
    vi.runAllTimers();
    expect(fetch).toHaveBeenCalledWith(
      AUDIENCE_URL,
      expect.objectContaining({ method: 'POST', keepalive: true, credentials: 'omit' }),
    );
    vi.unstubAllGlobals();
  });

  it('stays silent for visitors who ask not to be tracked', async () => {
    Object.defineProperty(navigator, 'doNotTrack', { value: '1', configurable: true });
    const { audience, router } = start();
    await router.navigateByUrl('/en');
    audience.action('galaxy');
    vi.runAllTimers();
    expect(beacon).not.toHaveBeenCalled();
  });

  it('stays silent in the owner’s browser', async () => {
    localStorage.setItem(AUDIENCE_OPT_OUT_KEY, '1');
    const { router } = start();
    await router.navigateByUrl('/en');
    vi.runAllTimers();
    expect(beacon).not.toHaveBeenCalled();
  });
});
