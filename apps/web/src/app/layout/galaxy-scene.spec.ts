import type { Education, Experience, Project } from '@asa/shared';
import { buildGalaxy } from '../core/galaxy-model';
import {
  GalaxyScene,
  clampLabel,
  luminance,
  shortName,
  withAlpha,
  type ScenePick,
} from './galaxy-scene';

describe('galaxy scene helpers', () => {
  it('tells dark grounds from light ones', () => {
    expect(luminance('#0f1115')).toBeLessThan(0.4);
    expect(luminance('#f6f6f3')).toBeGreaterThan(0.4);
    expect(luminance('#fff')).toBe(1);
    expect(luminance('oklch(0.2 0 0)')).toBe(0);
  });

  it('turns token colors into gradient stops', () => {
    expect(withAlpha('#2650c4', 0.4)).toBe('rgba(38, 80, 196, 0.4)');
    expect(withAlpha('#fff', 0)).toBe('rgba(255, 255, 255, 0)');
    expect(withAlpha('red', 1)).toBe('red');
  });

  it('keeps labels whole inside the view', () => {
    expect(clampLabel(200, 40, 390)).toBe(200);
    expect(clampLabel(10, 40, 390)).toBe(48);
    expect(clampLabel(385, 40, 390)).toBe(342);
    expect(clampLabel(10, 300, 390)).toBe(195);
  });

  it('keeps star labels short', () => {
    expect(shortName('CACIB (Crédit Agricole CIB)')).toBe('CACIB');
    expect(shortName('Rexel Group')).toBe('Rexel Group');
  });
});

// jsdom has no canvas: a context whose methods do nothing, recording the texts drawn.
function fakeContext(texts: string[]): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => undefined };
  return new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => {
      if (key in target) return target[key];
      if (key === 'fillText') return (text: string) => texts.push(text);
      if (key === 'measureText') return (text: string) => ({ width: text.length * 7 });
      if (key === 'createRadialGradient') return () => gradient;
      return () => undefined;
    },
    set: (target, key, value) => {
      target[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

const meta = (id: string) => ({
  id,
  order: 0,
  published: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});
const job = (id: string, start: string, end: string | undefined, techs: string[]): Experience => ({
  ...meta(id),
  company: `Company ${id}`,
  role: { en: 'Role' },
  summary: { en: 'Summary' },
  startDate: start,
  ...(end ? { endDate: end } : { current: true }),
  technologies: techs,
});
const school: Education = {
  ...meta('school'),
  institution: 'School',
  degree: { en: 'Degree' },
  startDate: '2013-09-01',
  endDate: '2017-06-30',
};
const project: Project = {
  ...meta('p1'),
  slug: 'p1',
  title: { en: 'Side project' },
  summary: { en: 'Summary' },
  technologies: ['Angular'],
  images: [],
  featured: false,
  professional: false,
};

describe('galaxy scene', () => {
  let frames: FrameRequestCallback[] = [];
  let texts: string[] = [];
  let canvas: HTMLCanvasElement;

  beforeEach(() => {
    frames = [];
    texts = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    canvas = document.createElement('canvas');
    Object.defineProperty(canvas, 'clientWidth', { value: 390 });
    Object.defineProperty(canvas, 'clientHeight', { value: 844 });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => fakeContext(texts) as never,
    );
    canvas.setPointerCapture = () => undefined;
    document.body.appendChild(canvas);
  });

  afterEach(() => {
    canvas.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Runs animation frames, 50 ms apart (the scene caps steps at 50 ms). */
  function run(scene: GalaxyScene, count: number, from = 0): number {
    let time = from;
    for (let i = 0; i < count; i++) {
      const next = frames.shift();
      if (!next) break;
      time += 50;
      next(time);
    }
    expect(scene).toBeDefined();
    return time;
  }

  function scene(reducedMotion: boolean, picks: (ScenePick | null)[] = [], years: unknown[] = []) {
    const model = buildGalaxy(
      {
        experiences: [
          job('a', '2017-02-01', '2018-06-30', ['Angular', 'Docker']),
          job('b', '2019-04-01', undefined, ['Angular', 'Claude Code']),
        ],
        education: [school],
        projects: [project],
      },
      new Date('2026-12-01T00:00:00Z'),
    );
    return new GalaxyScene(canvas, model, {
      reducedMotion,
      labels: { today: 'today', comet: (c) => c.title.en },
      onPick: (pick) => picks.push(pick),
      onYear: (year) => years.push(year),
    });
  }

  it('plays the intro, counting the years up to today, then draws every star and comet', () => {
    const years: unknown[] = [];
    const s = scene(false, [], years);
    s.start();
    run(s, 90);
    expect(years[0]).toBe(2013);
    expect(years.at(-1)).toBeNull();
    expect(texts).toContain('Company b');
    expect(texts).toContain('2019 → today');
    expect(texts).toContain('Side project');
    s.destroy();
  });

  it('dives into a star, follows threads, lights an offer, visits comets and travels in time', () => {
    const steps: (number | null)[] = [];
    const s = scene(false);
    s.start();
    let time = run(s, 80);
    s.focus(2);
    s.highlightPlanet('Angular');
    time = run(s, 20, time);
    s.follow('Angular');
    time = run(s, 5, time);
    s.follow('ai');
    time = run(s, 5, time);
    s.showOffer({ counts: new Map([['b', 2]]), tech: (name) => name === 'Angular' });
    time = run(s, 5, time);
    expect(texts).toContain('+2');
    s.focusComet(0);
    time = run(s, 5, time);
    s.startVoyage((index) => steps.push(index));
    expect(s.voyaging).toBe(true);
    run(s, 200, time);
    expect(steps).toEqual([0, 1, 2, null]);
    expect(s.voyaging).toBe(false);
    s.readPalette();
    s.reset();
    s.stop();
    s.destroy();
  });

  it('turns, zooms and picks what a tap lands on', () => {
    const picks: (ScenePick | null)[] = [];
    const s = scene(true, picks);
    s.start();
    run(s, 3);
    const pointer = (type: string, x: number, y: number, id = 1) =>
      canvas.dispatchEvent(
        Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }), {
          pointerId: id,
        }),
      );
    // A drag turns the camera and is not a tap.
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 160, 130);
    pointer('pointerup', 160, 130);
    // A pinch zooms.
    pointer('pointerdown', 100, 100, 1);
    pointer('pointerdown', 200, 200, 2);
    pointer('pointermove', 220, 220, 2);
    pointer('pointerup', 220, 220, 2);
    pointer('pointerup', 100, 100, 1);
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, cancelable: true }));
    run(s, 2);
    // A tap in an empty corner picks nothing.
    pointer('pointerdown', 2, 2);
    pointer('pointerup', 2, 2);
    expect(picks).toEqual([null]);
    s.destroy();
  });
});
