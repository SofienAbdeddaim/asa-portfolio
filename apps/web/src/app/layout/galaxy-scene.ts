import {
  ARM,
  cometPosition,
  inThread,
  spiralPoint,
  techFamily,
  type GalaxyComet,
  type GalaxyModel,
  type GalaxyStar,
  type TechFamily,
} from '../core/galaxy-model';

/**
 * Canvas renderer of the career galaxy (ADR 28). No 3D library: a few thousand dust points and a
 * handful of stars are projected by hand on a 2D canvas, which keeps the lazy chunk small and runs
 * on any phone. The camera orbits a target; drag turns it, a pinch or the wheel zooms, a tap picks
 * the nearest star. Plain class (no Angular) so it only ships with the galaxy view.
 */

export interface SceneLabels {
  /** "today", after the start year of the current mission. */
  today: string;
  /** A comet's label (its project title in the page language). */
  comet: (comet: GalaxyComet) => string;
}

export interface SceneOptions {
  reducedMotion: boolean;
  labels: SceneLabels;
  /** What a tap landed on, or null for empty space. */
  onPick: (pick: ScenePick | null) => void;
  /** The intro counter moved to a new year. */
  onYear?: (year: number | null) => void;
}

/** A tap on a star, on a planet of the open system, or on a comet (indexes into the model). */
export type ScenePick =
  | { kind: 'star'; index: number }
  | { kind: 'planet'; index: number; tech: string }
  | { kind: 'comet'; index: number };

/** Missions and comets that answer a pasted offer, with how many of its topics each shows. */
export interface SceneOffer {
  counts: ReadonlyMap<string, number>;
  /** Whether a technology (a planet) is named by the offer. */
  tech: (name: string) => boolean;
}

interface Nebula {
  position: [number, number, number];
  size: number;
  tone: keyof Palette['family'] | 'warm';
  alpha: number;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
}

interface Palette {
  dark: boolean;
  sky: string;
  fg: string;
  muted: string;
  family: Record<TechFamily, string>;
  warm: string;
  dust: [string, string, string];
  star: string;
  core: string;
  display: string;
  sans: string;
  mono: string;
}

interface Camera {
  yaw: number;
  pitch: number;
  dist: number;
  target: [number, number, number];
  /** Vertical position of the target on screen (0 top, 1 bottom). */
  cy: number;
}

type Projected = [x: number, y: number, scale: number, depth: number];

// Teal and violet are the two ends of the site's gradient (`--grad`, ADR 20): no new colors.
const TEAL = '#19c3c0';
const VIOLET = '#7b4be6';
// Warm glow of the core and of missions that answer an offer (dark theme only; violet in light).
const WARM = '#ffe3c2';

const OVERVIEW_PITCH = 1.12;
const OVERVIEW_DIST = 760;
const INTRO_SECONDS = 3.6;
/** The intro starts edge-on and far, then swoops above the galaxy. */
const INTRO_PITCH = 0.18;
const INTRO_DIST = 1500;
const INTRO_TURN = 1.4;
const VOYAGE_STEP_SECONDS = 3;
const MIN_DIST = 90;
const MAX_DIST = 1600;

/** Seeded random numbers: the same galaxy on every visit. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

const ease = (x: number) => 1 - (1 - x) ** 3;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export class GalaxyScene {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private focal = 1;
  private palette!: Palette;
  private readonly sprites = new Map<string, HTMLCanvasElement>();

  private readonly count: number;
  private readonly dust: Float32Array;
  private readonly scatter: Float32Array;
  private readonly tone: Uint8Array;
  private readonly size: Float32Array;
  private readonly delay: Float32Array;
  /** Far stars in three parallax layers: x, y, brightness, phase, parallax, size. */
  private readonly sky: [number, number, number, number, number, number][] = [];
  private readonly nebulae: Nebula[] = [];
  private readonly shooting: ShootingStar[] = [];
  /** How fast the camera is diving, for the light-speed streaks. */
  private warp = 0;
  private previousDist = 0;

  private readonly home: [number, number, number];
  private readonly homeYaw: number;
  private readonly cam: Camera;
  private readonly goal: Camera;

  private intro: number;
  private clock = 0;
  private last = 0;
  private frame = 0;
  private running = false;
  private autoTurn: boolean;
  private focusIndex = -1;
  private thread: string | null = null;
  private threadIds = new Set<string>();
  private offer: SceneOffer | null = null;
  private cometIndex = -1;
  private planet: string | null = null;
  private readonly planetHits: { tech: string; x: number; y: number; r: number }[] = [];
  private readonly cometHits: ([number, number, number] | null)[] = [];
  private voyage: { index: number; time: number } | null = null;
  private onVoyageStep: ((index: number | null) => void) | null = null;
  private lastYear: number | null = null;
  /** Where each star was drawn, for tap hits. */
  private readonly hits: ([number, number, number] | null)[] = [];

  private readonly pointers = new Map<number, [number, number]>();
  private press: { x: number; y: number; time: number; moved: number } | null = null;
  private pinch = 0;
  private readonly resize = new ResizeObserver(() => this.fit());
  private readonly abort = new AbortController();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly model: GalaxyModel,
    private readonly options: SceneOptions,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    const reduced = options.reducedMotion;
    this.intro = reduced ? 1 : 0;
    this.autoTurn = !reduced;

    const rnd = seeded(7);
    const gauss = () => {
      let u = 0;
      let v = 0;
      while (!u) u = rnd();
      while (!v) v = rnd();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    this.count = reduced ? 1400 : 2800;
    this.dust = new Float32Array(this.count * 3);
    this.scatter = new Float32Array(this.count * 3);
    this.tone = new Uint8Array(this.count);
    this.size = new Float32Array(this.count);
    this.delay = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      let x: number;
      let y: number;
      let z: number;
      const pick = rnd();
      if (pick < 0.16) {
        // Bulge around the core.
        const r = Math.abs(gauss()) * 34;
        const a = rnd() * Math.PI * 2;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
        y = gauss() * 9 * (1 - r / 120);
        this.tone[i] = 2;
      } else if (pick < 0.9) {
        // Two arms; the first one carries the missions.
        const u = rnd() ** 0.8;
        [x, z] = spiralPoint(u, rnd() < 0.5 ? 0 : 1);
        const spread = 6 + u * 26;
        x += gauss() * spread;
        z += gauss() * spread;
        y = gauss() * (5 - u * 2);
        this.tone[i] = rnd() < 0.7 ? 0 : 1;
      } else {
        const r = 40 + rnd() * (ARM.r1 + 60);
        const a = rnd() * Math.PI * 2;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
        y = gauss() * 14;
        this.tone[i] = 1;
      }
      this.dust.set([x, y, z], i * 3);
      // Before the intro, the dust is a loose cloud.
      const r = 500 + rnd() * 500;
      const a = rnd() * Math.PI * 2;
      const b = Math.acos(2 * rnd() - 1);
      this.scatter.set(
        [Math.sin(b) * Math.cos(a) * r, Math.cos(b) * r, Math.sin(b) * Math.sin(a) * r],
        i * 3,
      );
      this.size[i] = 0.5 + rnd() * 1.1;
      this.delay[i] = rnd() * 0.5;
    }
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < 150; i++) {
        this.sky.push([
          rnd(),
          rnd(),
          (0.3 + rnd() * 0.7) * (layer ? 0.7 : 1),
          rnd() * 6.28,
          [0.35, 0.8, 1.6][layer]!,
          [1, 1.3, 1.8][layer]!,
        ]);
      }
    }
    // Soft clouds along both arms, kept away from the core so it does not blow out.
    const tones: Nebula['tone'][] = ['front', 'ai', 'ops', 'warm'];
    for (let i = 0; i < 18; i++) {
      const [x, z] = spiralPoint(0.22 + rnd() * 0.76, i % 2);
      this.nebulae.push({
        position: [x + gauss() * 24, gauss() * 5, z + gauss() * 24],
        size: 70 + rnd() * 110,
        tone: tones[i % 4]!,
        alpha: 0.06 + rnd() * 0.08,
      });
    }

    // Frame the missions, with the current one nearest to the viewer.
    const missions = model.stars.filter((s) => s.kind === 'mission');
    const mean = (k: number) =>
      missions.length
        ? (missions.reduce((sum, s) => sum + s.position[k]!, 0) / missions.length) * 0.6
        : 0;
    this.home = [mean(0), mean(1), mean(2)];
    const newest = missions.at(-1)?.position ?? [0, 0, 1];
    this.homeYaw = Math.atan2(newest[0], newest[2]) + Math.PI + 0.35;
    this.cam = this.overview();
    this.goal = this.overview();
    if (!reduced) Object.assign(this.cam, this.introCamera(0));

    this.readPalette();
    this.fit();
    this.resize.observe(canvas);
    this.listen();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = 0;
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.frame);
  }

  destroy(): void {
    this.stop();
    this.resize.disconnect();
    this.abort.abort();
  }

  /** Re-reads the color tokens (after a theme change). */
  readPalette(): void {
    const style = getComputedStyle(this.canvas);
    const token = (name: string, fallback: string) =>
      style.getPropertyValue(name).trim() || fallback;
    const sky = token('--bg', '#0f1115');
    const dark = luminance(sky) < 0.4;
    const accent = token('--accent', '#86a8ff');
    const ok = token('--ok', '#4fd39c');
    const muted = token('--muted', '#a0a6b2');
    this.palette = {
      dark,
      sky,
      fg: token('--fg', '#e9eaee'),
      muted,
      family: { front: accent, back: TEAL, ops: ok, ai: VIOLET, other: muted },
      warm: dark ? WARM : VIOLET,
      dust: [accent, dark ? '#c9d6ff' : TEAL, dark ? '#ffe3c2' : VIOLET],
      star: dark ? '#fff8ef' : token('--fg', '#15171c'),
      core: dark ? '#ffe3c2' : VIOLET,
      display: token('--font-display', 'system-ui, sans-serif'),
      sans: token('--font-sans', 'system-ui, sans-serif'),
      mono: token('--font-mono', 'monospace'),
    };
    this.sprites.clear();
  }

  setLabels(labels: SceneLabels): void {
    this.options.labels = labels;
  }

  /** Flies to a star and keeps it in the upper part of the screen, above the detail sheet. */
  focus(index: number): void {
    const star = this.model.stars[index];
    if (!star) return;
    this.stopVoyage();
    this.focusIndex = index;
    this.cometIndex = -1;
    this.planet = null;
    this.goal.target = [...star.position];
    this.goal.dist = star.kind === 'origin' ? 200 : 110 + star.radius * 3.2;
    this.goal.pitch = 0.62;
    this.goal.cy = this.width < 900 ? 0.3 : 0.5;
    this.autoTurn = false;
    this.snapIfReduced();
  }

  /** Flies to a comet (a personal project), a little ahead of where it is going. */
  focusComet(index: number): void {
    const comet = this.model.comets[index];
    if (!comet) return;
    this.stopVoyage();
    this.focusIndex = -1;
    this.planet = null;
    this.cometIndex = index;
    this.goal.target = [...cometPosition(comet, this.clock + 2.5)];
    this.goal.dist = 230;
    this.goal.pitch = 0.7;
    this.goal.cy = this.width < 900 ? 0.3 : 0.5;
    this.autoTurn = false;
    this.snapIfReduced();
  }

  /** Marks a planet of the open system (its orbit and label stand out). */
  highlightPlanet(tech: string | null): void {
    this.planet = tech;
  }

  /** Lights the missions and comets that answer an offer; null turns it off. */
  showOffer(offer: SceneOffer | null): void {
    this.offer = offer;
    this.thread = null;
    this.threadIds.clear();
    this.focusIndex = -1;
    this.cometIndex = -1;
    this.goal.target = [...this.home];
    this.goal.dist = offer ? 820 : OVERVIEW_DIST;
    this.goal.pitch = offer ? 1.05 : OVERVIEW_PITCH;
    this.goal.cy = 0.45;
    this.snapIfReduced();
  }

  /** Lights the thread of one technology (or the AI family) across the missions. */
  follow(key: string | null): void {
    this.offer = null;
    this.thread = key;
    const thread = this.model.threads.find((t) => t.key === key);
    this.threadIds = new Set(thread?.stars ?? []);
    this.focusIndex = -1;
    this.cometIndex = -1;
    this.planet = null;
    if (thread && thread.stars.length === 1) {
      const star = this.model.stars.find((s) => s.id === thread.stars[0]);
      if (star) this.goal.target = [...star.position];
      this.goal.dist = 300;
    } else {
      this.goal.target = [...this.home];
      this.goal.dist = thread ? 820 : OVERVIEW_DIST;
    }
    this.goal.pitch = thread ? 1.05 : OVERVIEW_PITCH;
    this.goal.cy = 0.45;
    this.snapIfReduced();
  }

  /** Back to the whole galaxy. */
  reset(): void {
    this.stopVoyage();
    this.focusIndex = -1;
    this.cometIndex = -1;
    this.planet = null;
    this.thread = null;
    this.offer = null;
    this.threadIds.clear();
    Object.assign(this.goal, this.overview(), { yaw: this.cam.yaw });
    this.snapIfReduced();
  }

  /** The camera visits every star, oldest first; `step` reports each one, then null at the end. */
  startVoyage(step: (index: number | null) => void): void {
    this.reset();
    this.onVoyageStep = step;
    this.voyage = { index: 0, time: 0 };
    this.flyTo(0);
  }

  stopVoyage(): void {
    this.voyage = null;
    this.onVoyageStep = null;
  }

  get voyaging(): boolean {
    return this.voyage !== null;
  }

  // ---------------------------------------------------------------------------------------------

  private overview(): Camera {
    return {
      yaw: this.homeYaw,
      pitch: OVERVIEW_PITCH,
      dist: OVERVIEW_DIST,
      target: [...this.home],
      cy: 0.47,
    };
  }

  private introCamera(progress: number): Pick<Camera, 'yaw' | 'pitch' | 'dist'> {
    const e = ease(progress);
    return {
      yaw: this.homeYaw - INTRO_TURN * (1 - e),
      pitch: INTRO_PITCH + (OVERVIEW_PITCH - INTRO_PITCH) * e,
      dist: INTRO_DIST - (INTRO_DIST - OVERVIEW_DIST) * e,
    };
  }

  private snapIfReduced(): void {
    if (!this.options.reducedMotion) return;
    Object.assign(this.cam, this.goal, { target: [...this.goal.target] });
  }

  private flyTo(index: number): void {
    const star = this.model.stars[index];
    if (!star) return;
    this.goal.target = [...star.position];
    this.goal.dist = star.kind === 'origin' ? 260 : 150 + star.radius * 3;
    this.goal.pitch = 0.55 + 0.25 * Math.sin(index);
    this.goal.yaw = this.cam.yaw + (this.options.reducedMotion ? 0 : 0.9);
    this.goal.cy = 0.55;
    this.snapIfReduced();
    this.onVoyageStep?.(index);
  }

  private fit(): void {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.focal = Math.min(this.width, this.height) * 1.15;
    if (!this.running) this.draw();
  }

  private tick(time: number): void {
    if (!this.running) return;
    const dt = this.last ? Math.min(0.05, (time - this.last) / 1000) : 0;
    this.last = time;
    this.clock += this.options.reducedMotion ? 0 : dt;

    if (this.intro < 1) {
      this.intro = Math.min(1, this.intro + dt / INTRO_SECONDS);
      const year = this.intro < 1 ? Math.min(this.endYear(), Math.floor(this.year())) : null;
      if (year !== this.lastYear) {
        this.lastYear = year;
        this.options.onYear?.(year);
      }
      // Until the visitor takes over, the camera rides the intro.
      if (!this.pointers.size && this.focusIndex < 0 && this.cometIndex < 0 && !this.thread) {
        const swoop = this.introCamera(this.intro);
        Object.assign(this.cam, swoop);
        Object.assign(this.goal, swoop);
      }
    }
    if (dt) {
      this.warp =
        this.warp * 0.9 + (Math.abs(this.cam.dist - this.previousDist) / dt / this.cam.dist) * 0.1;
    }
    this.previousDist = this.cam.dist;
    if (!this.options.reducedMotion && this.palette.dark && Math.random() < dt * 0.25) {
      const direction = Math.random() < 0.5 ? -1 : 1;
      this.shooting.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height * 0.5,
        vx: (180 + Math.random() * 220) * direction,
        vy: 90 + Math.random() * 90,
        age: 0,
      });
    }
    for (const star of this.shooting) {
      star.age += dt;
      star.x += star.vx * dt;
      star.y += star.vy * dt;
    }
    while (this.shooting.length && this.shooting[0]!.age > 1.1) this.shooting.shift();
    if (this.voyage) {
      this.voyage.time += dt;
      if (this.voyage.time > VOYAGE_STEP_SECONDS) {
        this.voyage.time = 0;
        this.voyage.index++;
        if (this.voyage.index >= this.model.stars.length) {
          const done = this.onVoyageStep;
          this.stopVoyage();
          done?.(null);
        } else {
          this.flyTo(this.voyage.index);
        }
      }
    }
    if (
      this.autoTurn &&
      this.intro >= 1 &&
      this.focusIndex < 0 &&
      this.cometIndex < 0 &&
      !this.pointers.size &&
      !this.voyage
    ) {
      this.goal.yaw += dt * 0.06;
    }
    const k = this.options.reducedMotion ? 1 : 1 - 0.0015 ** dt;
    this.cam.yaw += (this.goal.yaw - this.cam.yaw) * k;
    this.cam.pitch += (this.goal.pitch - this.cam.pitch) * k;
    this.cam.dist += (this.goal.dist - this.cam.dist) * k;
    this.cam.cy += (this.goal.cy - this.cam.cy) * k;
    for (let i = 0; i < 3; i++)
      this.cam.target[i]! += (this.goal.target[i]! - this.cam.target[i]!) * k;

    this.draw();
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  /** The intro counter runs from the core's start year to the current year. */
  private year(): number {
    const first = Number((this.model.stars[0]?.start ?? '2013').slice(0, 4));
    return first + Math.min(1, this.intro / 0.85) * (this.endYear() + 1 - first);
  }

  private endYear(): number {
    return new Date().getFullYear();
  }

  private project(x: number, y: number, z: number): Projected | null {
    const { cam } = this;
    const dx = x - cam.target[0];
    const dy = y - cam.target[1];
    const dz = z - cam.target[2];
    const cosYaw = Math.cos(cam.yaw);
    const sinYaw = Math.sin(cam.yaw);
    const x1 = dx * cosYaw - dz * sinYaw;
    const z1 = dx * sinYaw + dz * cosYaw;
    const cosPitch = Math.cos(cam.pitch);
    const sinPitch = Math.sin(cam.pitch);
    const y2 = dy * cosPitch + z1 * sinPitch;
    const z2 = -dy * sinPitch + z1 * cosPitch + cam.dist;
    if (z2 < 8) return null;
    const s = this.focal / z2;
    return [this.width / 2 + x1 * s, this.height * cam.cy - y2 * s, s, z2];
  }

  private sprite(color: string, hard: boolean): HTMLCanvasElement {
    const key = `${color}|${hard}`;
    const cached = this.sprites.get(key);
    if (cached) return cached;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, withAlpha(color, 1));
    gradient.addColorStop(hard ? 0.18 : 0.05, withAlpha(color, 1));
    gradient.addColorStop(hard ? 0.32 : 0.25, withAlpha(color, 0.4));
    gradient.addColorStop(1, withAlpha(color, 0));
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
    this.sprites.set(key, c);
    return c;
  }

  private threadColor(): string {
    const p = this.palette;
    return this.thread === 'ai' ? p.family.ai : p.family[techFamily(this.thread ?? '')];
  }

  private draw(): void {
    const { ctx, palette: p, width: w, height: h } = this;
    const glow: GlobalCompositeOperation = p.dark ? 'lighter' : 'source-over';
    const lit = !!this.thread || !!this.offer;
    const closeUp = this.focusIndex >= 0 || this.cometIndex >= 0;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.sky;
    ctx.fillRect(0, 0, w, h);

    // Far stars in three layers: the nearer the layer, the more it slides as the camera turns.
    ctx.fillStyle = p.dark ? '#cfd6ff' : p.muted;
    for (const [sx, sy, alpha, phase, depth, size] of this.sky) {
      const x = (((sx * w + this.cam.yaw * 60 * depth) % w) + w) % w;
      const y = (((sy * h + this.cam.pitch * 45 * depth) % h) + h) % h;
      ctx.globalAlpha =
        alpha * (0.35 + 0.3 * Math.sin(this.clock * 1.3 + phase)) * (p.dark ? 1 : 0.5);
      ctx.fillRect(x, y, size, size);
    }
    ctx.strokeStyle = p.dark ? '#ffffff' : p.muted;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.4;
    for (const star of this.shooting) {
      ctx.globalAlpha = Math.sin(Math.PI * Math.min(1, star.age / 1.1)) * 0.8;
      ctx.beginPath();
      ctx.moveTo(star.x, star.y);
      ctx.lineTo(star.x - star.vx * 0.12, star.y - star.vy * 0.12);
      ctx.stroke();
    }

    // Nebulae.
    ctx.globalCompositeOperation = glow;
    const shown = ease(this.intro);
    for (const cloud of this.nebulae) {
      const q = this.project(...cloud.position);
      if (!q) continue;
      const s = Math.min(240, cloud.size * q[2] * 2);
      if (s < 4) continue;
      ctx.globalAlpha =
        cloud.alpha * shown * (p.dark ? 1 : 0.6) * (lit ? 0.5 : 1) * (closeUp ? 0.35 : 1);
      const color = cloud.tone === 'warm' ? p.warm : p.family[cloud.tone];
      ctx.drawImage(this.sprite(color, false), q[0] - s, q[1] - s, s * 2, s * 2);
    }

    // Dust, condensing from a cloud during the intro, streaking while the camera dives.
    const dim = (lit ? 0.55 : 1) * (closeUp ? 0.75 : 1);
    const streak = this.options.reducedMotion ? 0 : Math.min(1, this.warp * 0.6);
    const cx = w / 2;
    const cy = h * this.cam.cy;
    for (let tone = 0; tone < 3; tone++) {
      ctx.fillStyle = p.dust[tone as 0 | 1 | 2];
      ctx.globalAlpha = (p.dark ? (tone === 2 ? 0.7 : 0.6) : tone === 2 ? 0.45 : 0.38) * dim;
      for (let i = 0; i < this.count; i++) {
        if (this.tone[i] !== tone) continue;
        const d = this.delay[i]!;
        const e = ease(clamp((this.intro - d) / (1 - d * 0.9), 0, 1));
        const j = i * 3;
        const q = this.project(
          this.scatter[j]! + (this.dust[j]! - this.scatter[j]!) * e,
          this.scatter[j + 1]! + (this.dust[j + 1]! - this.scatter[j + 1]!) * e,
          this.scatter[j + 2]! + (this.dust[j + 2]! - this.scatter[j + 2]!) * e,
        );
        if (!q || q[3] < 70) continue;
        const s = clamp(this.size[i]! * q[2] * 2.2, 0.7, 2.8);
        if (streak > 0.08) {
          const dx = (q[0] - cx) * streak * 0.12;
          const dy = (q[1] - cy) * streak * 0.12;
          ctx.fillRect(
            Math.min(q[0], q[0] + dx),
            Math.min(q[1], q[1] + dy),
            Math.abs(dx) + s,
            Math.abs(dy) + s,
          );
        } else {
          ctx.fillRect(q[0] - s / 2, q[1] - s / 2, s, s);
        }
      }
    }

    // Core glow, with a wide, slowly breathing halo.
    const core = this.project(0, 0, 0);
    if (core) {
      ctx.globalAlpha = (p.dark ? 0.55 : 0.25) * shown;
      let s = core[2] * 190;
      ctx.drawImage(this.sprite(p.core, false), core[0] - s / 2, core[1] - s / 2, s, s);
      ctx.globalAlpha = (p.dark ? 0.1 : 0.05) * shown * (1 + 0.15 * Math.sin(this.clock * 0.8));
      s = core[2] * 520;
      ctx.drawImage(this.sprite(p.dust[1], false), core[0] - s / 2, core[1] - s / 2, s, s);
    }

    const threaded = this.model.stars.filter((s) => this.threadIds.has(s.id));
    if (threaded.length > 1) this.drawThread(threaded);

    // The open star becomes a solar system: its orbits are drawn.
    const open = this.model.stars[this.focusIndex];
    if (open) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = 1;
      for (const planet of open.planets) {
        ctx.strokeStyle = p.family[planet.family];
        ctx.globalAlpha = this.planet === planet.tech ? 0.75 : 0.22;
        ctx.beginPath();
        let drawing = false;
        for (let k = 0; k <= 48; k++) {
          const a = (k / 48) * Math.PI * 2;
          const q = this.project(
            open.position[0] + Math.cos(a) * planet.orbit,
            open.position[1] + Math.sin(a) * planet.orbit * planet.tilt,
            open.position[2] + Math.sin(a) * planet.orbit,
          );
          if (!q) {
            drawing = false;
            continue;
          }
          if (drawing) ctx.lineTo(q[0], q[1]);
          else ctx.moveTo(q[0], q[1]);
          drawing = true;
        }
        ctx.stroke();
      }
    }

    ctx.textAlign = 'center';
    ctx.direction = 'ltr';
    this.drawComets();

    // Stars and planets, far to near.
    type Item =
      | { kind: 'star'; star: GalaxyStar; index: number; q: Projected; appear: number }
      | {
          kind: 'planet';
          tech: string;
          family: TechFamily;
          index: number;
          q: Projected;
          appear: number;
        };
    const items: Item[] = [];
    const year = this.year();
    this.planetHits.length = 0;
    this.model.stars.forEach((star, index) => {
      this.hits[index] = null;
      const appear =
        star.kind === 'origin'
          ? 1
          : ease(clamp((year - Number(star.start.slice(0, 4))) / 0.7, 0, 1));
      if (appear <= 0) return;
      const q = this.project(...star.position);
      if (!q) return;
      items.push({ kind: 'star', star, index, q, appear });
      const showPlanets =
        this.focusIndex === index ||
        this.threadIds.has(star.id) ||
        (!!this.offer && (this.offer.counts.get(star.id) ?? 0) > 0) ||
        (!closeUp && !lit);
      if (!showPlanets) return;
      for (const planet of star.planets) {
        const a = planet.phase + this.clock * planet.speed;
        const pq = this.project(
          star.position[0] + Math.cos(a) * planet.orbit,
          star.position[1] + Math.sin(a) * planet.orbit * planet.tilt,
          star.position[2] + Math.sin(a) * planet.orbit,
        );
        if (pq)
          items.push({
            kind: 'planet',
            tech: planet.tech,
            family: planet.family,
            index,
            q: pq,
            appear,
          });
      }
    });
    items.sort((a, b) => b.q[3] - a.q[3]);

    for (const item of items) {
      const [x, y, scale] = item.q;
      if (item.kind === 'planet') {
        const focused = this.focusIndex === item.index;
        const hit =
          inThread(item.tech, this.thread) ||
          (!!this.offer && this.offer.tech(item.tech)) ||
          (focused && this.planet === item.tech);
        const s = Math.max(2, scale * (hit ? 5.5 : focused ? 4.6 : 3.6)) * item.appear;
        ctx.globalCompositeOperation = glow;
        ctx.globalAlpha = closeUp && !focused && !hit ? 0.25 : focused || hit ? 1 : 0.6;
        ctx.drawImage(
          this.sprite(p.family[item.family], true),
          x - s * 1.5,
          y - s * 1.5,
          s * 3,
          s * 3,
        );
        if (focused) this.planetHits.push({ tech: item.tech, x, y, r: Math.max(18, s * 1.6) });
        if ((focused || hit) && scale > 0.9) {
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
          ctx.font = `600 ${hit ? 13 : 12}px ${p.sans}`;
          ctx.fillStyle = p.fg;
          ctx.fillText(item.tech, x, y - s - 6);
        }
        continue;
      }
      const { star, index } = item;
      const answers = this.offer?.counts.get(star.id) ?? 0;
      const on = this.focusIndex === index || this.threadIds.has(star.id) || answers > 0;
      const faded =
        (closeUp && this.focusIndex !== index) || (lit && !on && star.kind !== 'origin');
      const pulse = 1 + 0.06 * Math.sin(this.clock * 2 + index);
      const s =
        clamp(scale * star.radius * (star.kind === 'origin' ? 6 : 6.5) * pulse, 10, 70) *
        item.appear *
        (on ? 1.25 : 1);
      const halo =
        star.kind === 'origin'
          ? p.core
          : answers > 0
            ? p.warm
            : on && this.thread
              ? this.threadColor()
              : p.family.front;
      ctx.globalCompositeOperation = glow;
      ctx.globalAlpha = faded ? 0.35 : p.dark ? 1 : 0.6;
      ctx.drawImage(this.sprite(halo, false), x - s, y - s, s * 2, s * 2);
      const c = Math.max(3, s * 0.28);
      ctx.globalAlpha = faded ? 0.35 : 1;
      ctx.drawImage(this.sprite(p.star, true), x - c, y - c, c * 2, c * 2);
      ctx.globalCompositeOperation = 'source-over';
      if (this.focusIndex === index) {
        ctx.strokeStyle = p.family.front;
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(x, y, s * 0.62 + 4 * Math.sin(this.clock * 3), 0, Math.PI * 2);
        ctx.stroke();
      }
      if (answers > 0 && !closeUp) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.dark ? p.warm : p.fg;
        ctx.font = `600 12px ${p.mono}`;
        ctx.fillText(`+${answers}`, x + s * 0.55, y - s * 0.45);
      }
      ctx.globalAlpha = (faded ? 0.45 : 1) * item.appear;
      ctx.fillStyle = p.fg;
      ctx.font = `600 ${on ? 16 : 14}px ${p.display}`;
      const name = shortName(star.name);
      ctx.fillText(name, this.labelX(name, x), y + s * 0.55 + 16);
      ctx.font = `400 11.5px ${p.mono}`;
      ctx.fillStyle = p.muted;
      const period = this.period(star);
      ctx.fillText(period, this.labelX(period, x), y + s * 0.55 + 31);
      this.hits[index] = [x, y, Math.max(26, s * 0.7)];
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Personal projects as comets, their tails pointing away from the core. */
  private drawComets(): void {
    const { ctx, palette: p } = this;
    const glow: GlobalCompositeOperation = p.dark ? 'lighter' : 'source-over';
    const color = p.family.ops;
    const shown = ease(clamp((this.intro - 0.6) / 0.4, 0, 1));
    this.model.comets.forEach((comet: GalaxyComet, index) => {
      this.cometHits[index] = null;
      const at = cometPosition(comet, this.clock);
      const q = this.project(...at);
      if (!q || !shown) return;
      const length = Math.hypot(...at) || 1;
      const away = at.map((v) => v / length) as [number, number, number];
      const on = this.cometIndex === index || (this.offer?.counts.get(comet.id) ?? 0) > 0;
      const fade =
        shown *
        ((this.focusIndex >= 0 || this.cometIndex >= 0) && this.cometIndex !== index ? 0.3 : 1) *
        (this.offer && !on ? 0.35 : 1);
      ctx.globalCompositeOperation = glow;
      for (let k = 1; k <= 10; k++) {
        const tq = this.project(
          at[0] + away[0] * k * 7,
          at[1] + away[1] * k * 7 + k * 0.6,
          at[2] + away[2] * k * 7,
        );
        if (!tq) continue;
        const s = Math.max(1.5, (on ? 9 : 6) * q[2] * (1 - k / 12));
        ctx.globalAlpha = fade * (1 - k / 11) * 0.55;
        ctx.drawImage(this.sprite(color, false), tq[0] - s * 2, tq[1] - s * 2, s * 4, s * 4);
      }
      const s = Math.max(6, (on ? 16 : 11) * q[2]);
      ctx.globalAlpha = fade;
      ctx.drawImage(this.sprite(color, true), q[0] - s, q[1] - s, s * 2, s * 2);
      ctx.drawImage(this.sprite(p.star, true), q[0] - s * 0.35, q[1] - s * 0.35, s * 0.7, s * 0.7);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = fade * 0.9;
      ctx.fillStyle = p.fg;
      ctx.font = `600 ${on ? 14 : 12}px ${p.sans}`;
      // A comet whose head has left the view drops its label rather than dragging it along the edge.
      if (q[0] >= 0 && q[0] <= this.width) {
        const label = this.options.labels.comet(comet);
        ctx.fillText(label, this.labelX(label, q[0]), q[1] + s + 14);
      }
      this.cometHits[index] = [q[0], q[1], Math.max(24, s)];
    });
  }

  /** Where to center a label so that it stays whole on screen (narrow phones cut it otherwise). */
  private labelX(text: string, x: number): number {
    return clampLabel(x, this.ctx.measureText(text).width / 2, this.width);
  }

  private drawThread(stars: GalaxyStar[]): void {
    const { ctx } = this;
    const color = this.threadColor();
    const points: (Projected | null)[] = [];
    for (let i = 0; i < stars.length - 1; i++) {
      const a = stars[i]!.position;
      const b = stars[i + 1]!.position;
      const lift = 26 + Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.12;
      for (let s = 0; s <= 24; s++) {
        const t = s / 24;
        points.push(
          this.project(
            a[0] + (b[0] - a[0]) * t,
            a[1] + (b[1] - a[1]) * t + Math.sin(Math.PI * t) * lift,
            a[2] + (b[2] - a[2]) * t,
          ),
        );
      }
    }
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    for (const [width, alpha] of [
      [9, 0.12],
      [4, 0.3],
      [1.6, 0.95],
    ] as const) {
      ctx.lineWidth = width;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      let drawing = false;
      for (const q of points) {
        if (!q) {
          drawing = false;
          continue;
        }
        if (drawing) ctx.lineTo(q[0], q[1]);
        else ctx.moveTo(q[0], q[1]);
        drawing = true;
      }
      ctx.stroke();
    }
    // Light travelling along the thread, from the oldest mission to the newest.
    for (let n = 0; n < 3; n++) {
      const at = Math.floor(((this.clock * 0.22 + n / 3) % 1) * (points.length - 1));
      const q = points[at];
      if (!q) continue;
      ctx.globalAlpha = 0.95;
      ctx.drawImage(this.sprite(color, true), q[0] - 13, q[1] - 13, 26, 26);
    }
  }

  private period(star: GalaxyStar): string {
    const from = star.start.slice(0, 4);
    if (star.current) return `${from} → ${this.options.labels.today}`;
    const to = star.end?.slice(0, 4);
    return to && to !== from ? `${from}–${to}` : from;
  }

  // ---------------------------------------------------------------------------------------------

  private listen(): void {
    const { canvas } = this;
    const signal = this.abort.signal;
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        canvas.setPointerCapture(event.pointerId);
        this.pointers.set(event.pointerId, [event.clientX, event.clientY]);
        if (this.pointers.size === 1) {
          this.press = { x: event.clientX, y: event.clientY, time: performance.now(), moved: 0 };
        }
        if (this.pointers.size === 2) {
          const [a, b] = [...this.pointers.values()] as [[number, number], [number, number]];
          this.pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
        }
        this.autoTurn = false;
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        const previous = this.pointers.get(event.pointerId);
        if (!previous) return;
        const dx = event.clientX - previous[0];
        const dy = event.clientY - previous[1];
        this.pointers.set(event.pointerId, [event.clientX, event.clientY]);
        if (this.pointers.size === 1) {
          this.goal.yaw += dx * 0.006;
          this.cam.yaw = this.goal.yaw;
          this.goal.pitch = clamp(this.goal.pitch - dy * 0.005, 0.15, 1.45);
          if (this.press) this.press.moved += Math.abs(dx) + Math.abs(dy);
        } else if (this.pointers.size === 2) {
          const [a, b] = [...this.pointers.values()] as [[number, number], [number, number]];
          const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          if (this.pinch) this.zoom(this.pinch / d);
          this.pinch = d;
          if (this.press) this.press.moved = 99;
        }
        if (!this.running) this.draw();
      },
      { signal },
    );
    const release = (event: PointerEvent) => {
      this.pointers.delete(event.pointerId);
      this.pinch = 0;
      if (this.pointers.size) return;
      const press = this.press;
      this.press = null;
      if (press && press.moved < 8 && performance.now() - press.time < 400) {
        const rect = canvas.getBoundingClientRect();
        this.options.onPick(this.pick(event.clientX - rect.left, event.clientY - rect.top));
      }
    };
    canvas.addEventListener('pointerup', release, { signal });
    canvas.addEventListener('pointercancel', release, { signal });
    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        this.zoom(1 + event.deltaY * 0.001);
      },
      { passive: false, signal },
    );
  }

  private zoom(factor: number): void {
    this.goal.dist = clamp(this.goal.dist * factor, MIN_DIST, MAX_DIST);
    if (this.options.reducedMotion) this.cam.dist = this.goal.dist;
  }

  /** What was drawn nearest to a point: a planet of the open system, a comet, then a star. */
  private pick(x: number, y: number): ScenePick | null {
    const nearest = (hits: readonly ([number, number, number] | null)[], margin: number) => {
      let best = -1;
      let bestDistance = Infinity;
      hits.forEach((hit, index) => {
        if (!hit) return;
        const d = Math.hypot(hit[0] - x, hit[1] - y);
        if (d < hit[2] + margin && d < bestDistance) {
          best = index;
          bestDistance = d;
        }
      });
      return best;
    };
    const planet = nearest(
      this.planetHits.map((h) => [h.x, h.y, h.r]),
      0,
    );
    if (planet >= 0) {
      return { kind: 'planet', index: this.focusIndex, tech: this.planetHits[planet]!.tech };
    }
    const comet = nearest(this.cometHits, 10);
    if (comet >= 0) return { kind: 'comet', index: comet };
    const star = nearest(this.hits, 14);
    return star >= 0 ? { kind: 'star', index: star } : null;
  }
}

/**
 * The x at which a centered label of half width `half` stays at least `margin` px inside a view of
 * width `width`. A label wider than the view stays centered on the view.
 */
export function clampLabel(x: number, half: number, width: number, margin = 8): number {
  if (half * 2 + margin * 2 >= width) return width / 2;
  return Math.min(Math.max(x, margin + half), width - margin - half);
}

/** `CACIB (Crédit Agricole CIB)` → `CACIB`, `Rexel Group` stays whole: labels stay short. */
export function shortName(name: string): string {
  return name.replace(/\s*\(.*\)\s*$/, '');
}

/** Relative luminance (0..1) of a `#rgb`/`#rrggbb` color; other syntaxes count as dark. */
export function luminance(color: string): number {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return 0;
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** `#rrggbb` + alpha → `rgba()`, for gradient stops; other syntaxes are returned unchanged. */
export function withAlpha(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return color;
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
