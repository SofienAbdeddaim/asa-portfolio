import type { Education, Experience, LocalizedString, Project, ProjectStatus } from '@asa/shared';

/**
 * Model of the career galaxy (ADR 28), built from published content. Pure functions only; it ships
 * with the lazy galaxy view, not with the page.
 */

/** Technology families, each drawn in one token color (see `galaxy-scene.ts`). */
export type TechFamily = 'front' | 'back' | 'ops' | 'ai' | 'other';

const FAMILIES: Record<string, TechFamily> = {
  angular: 'front',
  typescript: 'front',
  javascript: 'front',
  rxjs: 'front',
  ngrx: 'front',
  nx: 'front',
  react: 'front',
  redux: 'front',
  html: 'front',
  css: 'front',
  scss: 'front',
  bootstrap: 'front',
  tailwind: 'front',
  'native federation': 'front',
  java: 'back',
  'spring boot': 'back',
  'spring security': 'back',
  hibernate: 'back',
  'node.js': 'back',
  nestjs: 'back',
  mongodb: 'back',
  postgresql: 'back',
  mysql: 'back',
  firebase: 'back',
  docker: 'ops',
  kubernetes: 'ops',
  jenkins: 'ops',
  'gitlab ci': 'ops',
  'github actions': 'ops',
  bamboo: 'ops',
  azure: 'ops',
  git: 'ops',
  bitbucket: 'ops',
  dynatrace: 'ops',
  argocd: 'ops',
  'claude code': 'ai',
  'github copilot': 'ai',
  mcp: 'ai',
  'llm apis': 'ai',
};

export function techFamily(name: string): TechFamily {
  return FAMILIES[name.toLowerCase()] ?? 'other';
}

/** `Angular 10` and `Java 8` are the same thread as `Angular` and `Java`. */
export function normalizeTech(name: string): string {
  return name.trim().replace(/\s+v?\d+(\.\d+)*$/i, '');
}

export type Vec3 = readonly [number, number, number];

export interface GalaxyPlanet {
  tech: string;
  family: TechFamily;
  /** Orbit radius, starting angle, angular speed (rad/s) and tilt of the orbit. */
  orbit: number;
  phase: number;
  speed: number;
  tilt: number;
}

export interface GalaxyStar {
  id: string;
  kind: 'mission' | 'origin';
  name: string;
  title: LocalizedString;
  summary?: LocalizedString;
  highlights?: LocalizedString;
  start: string;
  end?: string;
  current: boolean;
  months: number;
  techs: string[];
  position: Vec3;
  /** Size of the star in world units. */
  radius: number;
  /** 0 at the core, 1 at the end of the arm. */
  along: number;
  planets: GalaxyPlanet[];
}

/** A technology shared by several missions, offered as "follow a thread". */
export interface GalaxyThread {
  key: string;
  /** Mission ids, oldest first. */
  stars: string[];
  first: string;
  last: string;
  current: boolean;
}

/** A personal project, drawn as a comet on a long orbit around the galaxy. */
export interface GalaxyComet {
  id: string;
  title: LocalizedString;
  summary: LocalizedString;
  techs: string[];
  url?: string;
  status?: ProjectStatus;
  /** Semi-major axis, eccentricity, tilt, starting angle, angular speed (rad/s), orbit rotation. */
  axis: number;
  eccentricity: number;
  tilt: number;
  phase: number;
  speed: number;
  turn: number;
}

export interface GalaxyModel {
  stars: GalaxyStar[];
  threads: GalaxyThread[];
  comets: GalaxyComet[];
  missions: number;
}

export interface GalaxyContent {
  experiences: readonly Experience[];
  education?: readonly Education[];
  projects?: readonly Project[];
}

/** The AI family is offered as one thread, whatever the tool. */
export const AI_THREAD = 'ai';

// Spiral arm: angle A0 + u·TURN, radius R0 + u·(R1 − R0), for u in [0, 1].
export const ARM = { a0: 0.4, turn: 3.9, r0: 26, r1: 300 } as const;
const MAX_THREADS = 9;

export function spiralPoint(u: number, arm = 0): [number, number] {
  const angle = ARM.a0 + u * ARM.turn + arm * Math.PI;
  const radius = ARM.r0 + u * (ARM.r1 - ARM.r0);
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

/** `2024-08-01` or a full ISO date → months since year 0, read in UTC. */
export function monthIndex(date: string): number {
  const parsed = new Date(date);
  return parsed.getUTCFullYear() * 12 + parsed.getUTCMonth();
}

/** `YYYY-MM` of an ISO date, in UTC. */
export function yearMonth(date: string): string {
  const parsed = new Date(date);
  return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Positions along the arm (0..1) at equal arc lengths, so inner stars do not pile up. */
function evenlySpaced(count: number, from: number): number[] {
  const steps = 400;
  const lengths = [0];
  for (let k = 1; k <= steps; k++) {
    const [ax, az] = spiralPoint((k - 1) / steps);
    const [bx, bz] = spiralPoint(k / steps);
    lengths.push(lengths[k - 1]! + Math.hypot(bx - ax, bz - az));
  }
  const total = lengths[steps]!;
  return Array.from({ length: count }, (_, i) => {
    const target = total * (count === 1 ? 1 : from + ((1 - from) * i) / (count - 1));
    const index = lengths.findIndex((value) => value >= target);
    return (index < 0 ? steps : index) / steps;
  });
}

function planetsFor(techs: string[], radius: number): GalaxyPlanet[] {
  return techs.map((tech, k) => ({
    tech,
    family: techFamily(tech),
    orbit: radius * 1.6 + 9 + k * 3.4,
    phase: k * 2.399, // golden angle: planets never line up
    speed: 0.55 / Math.sqrt(1 + k),
    tilt: 0.25 + 0.1 * Math.sin(k),
  }));
}

function uniqueTechs(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const tech = normalizeTech(name);
    if (!tech || seen.has(tech.toLowerCase())) continue;
    seen.add(tech.toLowerCase());
    out.push(tech);
  }
  return out;
}

/**
 * Builds the galaxy from published content. The core is the most recent education entry, if any;
 * missions run oldest to newest along the arm.
 */
export function buildGalaxy(content: GalaxyContent, now = new Date()): GalaxyModel {
  const { experiences, education = [], projects = [] } = content;
  const nowMonth = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const sorted = [...experiences].sort((a, b) => monthIndex(a.startDate) - monthIndex(b.startDate));
  const along = evenlySpaced(sorted.length, 0.14);

  const missions: GalaxyStar[] = sorted.map((item, i) => {
    const u = along[i]!;
    const [x, z] = spiralPoint(u);
    const current = !!item.current || !item.endDate;
    const months = Math.max(
      1,
      (current ? nowMonth : monthIndex(item.endDate!)) - monthIndex(item.startDate) + 1,
    );
    const radius = 4 + Math.sqrt(months) * 1.15;
    const techs = uniqueTechs(item.technologies);
    return {
      id: item.id,
      kind: 'mission',
      name: item.company,
      title: item.role,
      summary: item.summary,
      ...(item.highlights ? { highlights: item.highlights } : {}),
      start: yearMonth(item.startDate),
      ...(current ? {} : { end: yearMonth(item.endDate!) }),
      current,
      months,
      techs,
      position: [x, Math.sin(i * 1.7) * 6, z],
      radius,
      along: u,
      planets: planetsFor(techs, radius),
    };
  });

  const school = [...education].sort(
    (a, b) => monthIndex(b.endDate ?? b.startDate) - monthIndex(a.endDate ?? a.startDate),
  )[0];
  const origin: GalaxyStar[] = school
    ? [
        {
          id: school.id,
          kind: 'origin',
          name: shortInstitution(school.institution),
          title: school.degree,
          summary: { en: school.institution },
          ...(school.description ? { highlights: school.description } : {}),
          start: yearMonth(school.startDate),
          ...(school.endDate ? { end: yearMonth(school.endDate) } : {}),
          current: false,
          months: school.endDate
            ? monthIndex(school.endDate) - monthIndex(school.startDate) + 1
            : 1,
          techs: [],
          position: [0, 0, 0],
          radius: 7,
          along: 0,
          planets: [],
        },
      ]
    : [];

  return {
    stars: [...origin, ...missions],
    threads: threadsOf(missions),
    comets: cometsOf(projects),
    missions: missions.length,
  };
}

/** Personal projects only (client work belongs to its mission), each on its own orbit. */
export function cometsOf(projects: readonly Project[]): GalaxyComet[] {
  return projects
    .filter((project) => !project.professional)
    .map((project, i) => ({
      id: project.id,
      title: project.title,
      summary: project.summary,
      techs: project.technologies,
      ...(project.demoUrl ? { url: project.demoUrl } : {}),
      ...(project.status ? { status: project.status } : {}),
      axis: ARM.r1 + 60 + i * 34,
      eccentricity: Math.min(0.6, 0.32 + 0.06 * i),
      tilt: 0.18 + 0.07 * (i % 4),
      phase: i * 1.57 + 0.6,
      speed: Math.max(0.02, 0.05 - 0.006 * i),
      turn: i * 0.9,
    }));
}

/** Where a comet is at a given time (seconds), around the galaxy's center. */
export function cometPosition(comet: GalaxyComet, time: number): Vec3 {
  const angle = comet.phase + time * comet.speed;
  const e = comet.eccentricity;
  const r = (comet.axis * (1 - e * e)) / (1 + e * Math.cos(angle));
  const x = Math.cos(angle) * r;
  const z = Math.sin(angle) * r * 0.92;
  const cos = Math.cos(comet.turn);
  const sin = Math.sin(comet.turn);
  return [x * cos - z * sin, Math.sin(angle) * r * comet.tilt, x * sin + z * cos];
}

/** `École … de Sfax (Enet'Com)` → `Enet'Com`: the short name in brackets, when there is one. */
export function shortInstitution(name: string): string {
  return /\(([^)]+)\)\s*$/.exec(name)?.[1] ?? name;
}

/** Technologies used in at least two missions (most used first), then the AI family. */
export function threadsOf(missions: readonly GalaxyStar[]): GalaxyThread[] {
  const byTech = new Map<string, GalaxyStar[]>();
  for (const star of missions) {
    for (const tech of star.techs) {
      const list = byTech.get(tech) ?? [];
      list.push(star);
      byTech.set(tech, list);
    }
  }
  const thread = (key: string, stars: GalaxyStar[]): GalaxyThread => ({
    key,
    stars: stars.map((s) => s.id),
    first: stars[0]!.start,
    last: stars.at(-1)!.end ?? stars.at(-1)!.start,
    current: stars.at(-1)!.current,
  });
  const shared = [...byTech.entries()]
    .filter(([, stars]) => stars.length > 1)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, MAX_THREADS)
    .map(([key, stars]) => thread(key, stars));
  const ai = missions.filter((s) => s.techs.some((t) => techFamily(t) === 'ai'));
  return ai.length ? [...shared, thread(AI_THREAD, ai)] : shared;
}

/** Whether a planet belongs to the thread being followed. */
export function inThread(tech: string, thread: string | null): boolean {
  if (!thread) return false;
  return thread === AI_THREAD ? techFamily(tech) === 'ai' : tech === thread;
}

/** Whole years and months of a duration, for the detail sheet. */
export function splitMonths(months: number): { years: number; months: number } {
  return { years: Math.floor(months / 12), months: months % 12 };
}
