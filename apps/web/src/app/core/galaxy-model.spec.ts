import type { Education, Experience, Project } from '@asa/shared';
import {
  AI_THREAD,
  buildGalaxy,
  cometPosition,
  inThread,
  monthIndex,
  normalizeTech,
  shortInstitution,
  splitMonths,
  techFamily,
} from './galaxy-model';

const meta = (id: string) => ({
  id,
  order: 0,
  published: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const job = (
  id: string,
  startDate: string,
  endDate: string | undefined,
  technologies: string[],
): Experience => ({
  ...meta(id),
  company: `Company ${id}`,
  role: { en: `Role ${id}` },
  summary: { en: `Summary ${id}` },
  startDate,
  ...(endDate ? { endDate } : { current: true }),
  technologies,
});

const school: Education = {
  ...meta('school'),
  institution: 'Placeholder School of Engineering (PSE)',
  degree: { en: 'Engineering degree' },
  startDate: '2013-09-01',
  endDate: '2017-06-30',
};

const NOW = new Date('2026-12-15T00:00:00Z');

describe('galaxy model', () => {
  const jobs = [
    job('c', '2022-04-01', undefined, ['Angular', 'Claude Code', 'Java']),
    job('a', '2017-02-01', '2017-06-30', ['Angular 2', 'Node.js']),
    job('b', '2019-04-01', '2022-03-31', ['Angular 10', 'Docker', 'Node.js']),
  ];

  it('puts the latest education at the core and the missions oldest first along the arm', () => {
    const { stars, missions } = buildGalaxy({ experiences: jobs, education: [school] }, NOW);
    expect(missions).toBe(3);
    expect(stars.map((s) => s.id)).toEqual(['school', 'a', 'b', 'c']);
    expect(stars[0]).toMatchObject({ kind: 'origin', name: 'PSE', position: [0, 0, 0] });
    const along = stars.slice(1).map((s) => s.along);
    expect(along).toEqual([...along].sort((x, y) => x - y));
    expect(along.at(-1)).toBe(1);
  });

  it('measures durations in months and makes longer missions bigger', () => {
    const { stars } = buildGalaxy({ experiences: jobs }, NOW);
    const [a, b, c] = stars;
    expect(a!.months).toBe(5);
    expect(b!.months).toBe(36);
    expect(c).toMatchObject({ current: true, months: 57, start: '2022-04' });
    expect(c!.end).toBeUndefined();
    expect(b!.radius).toBeGreaterThan(a!.radius);
  });

  it('merges versions of a technology into one thread, most used first, then AI', () => {
    const { threads, stars } = buildGalaxy({ experiences: jobs }, NOW);
    expect(stars[0]!.techs).toEqual(['Angular', 'Node.js']);
    expect(threads.map((t) => t.key)).toEqual(['Angular', 'Node.js', AI_THREAD]);
    expect(threads[0]).toMatchObject({ stars: ['a', 'b', 'c'], first: '2017-02', current: true });
    expect(threads[1]).toMatchObject({ stars: ['a', 'b'], last: '2022-03', current: false });
    expect(threads[2]!.stars).toEqual(['c']);
  });

  it('gives every technology of a mission an orbit, wider for each one', () => {
    const [star] = buildGalaxy({ experiences: jobs }, NOW).stars;
    expect(star!.planets.map((p) => p.tech)).toEqual(star!.techs);
    expect(star!.planets[1]!.orbit).toBeGreaterThan(star!.planets[0]!.orbit);
  });

  it('copes with no content at all', () => {
    expect(buildGalaxy({ experiences: [] }, NOW)).toEqual({
      stars: [],
      threads: [],
      comets: [],
      missions: 0,
    });
  });

  it('names technology families and threads', () => {
    expect(techFamily('Angular')).toBe('front');
    expect(techFamily('spring boot')).toBe('back');
    expect(techFamily('Kubernetes')).toBe('ops');
    expect(techFamily('MCP')).toBe('ai');
    expect(techFamily('Jira')).toBe('other');
    expect(normalizeTech(' Java 11 ')).toBe('Java');
    expect(normalizeTech('Spring Boot 4.0')).toBe('Spring Boot');
    expect(inThread('GitHub Copilot', AI_THREAD)).toBe(true);
    expect(inThread('Angular', 'Angular')).toBe(true);
    expect(inThread('Angular', null)).toBe(false);
  });

  it('reads dates in UTC and splits durations', () => {
    expect(monthIndex('2024-08-01') - monthIndex('2024-01-01')).toBe(7);
    expect(splitMonths(29)).toEqual({ years: 2, months: 5 });
    expect(shortInstitution('Example University')).toBe('Example University');
  });

  it('turns personal projects into comets on distinct orbits outside the arm', () => {
    const project = (id: string, professional: boolean): Project => ({
      ...meta(id),
      slug: id,
      title: { en: `Project ${id}` },
      summary: { en: 'Summary' },
      technologies: ['Angular'],
      images: [],
      featured: false,
      professional,
      ...(id === 'p1' ? { demoUrl: 'https://example.com', status: 'live' as const } : {}),
    });
    const { comets } = buildGalaxy(
      {
        experiences: jobs,
        projects: [project('p1', false), project('w', true), project('p2', false)],
      },
      NOW,
    );
    expect(comets.map((c) => c.id)).toEqual(['p1', 'p2']);
    expect(comets[0]).toMatchObject({ url: 'https://example.com', status: 'live' });
    expect(comets[1]!.url).toBeUndefined();
    for (const comet of comets) {
      for (const t of [0, 10, 40]) {
        const [x, , z] = cometPosition(comet, t);
        expect(Math.hypot(x, z)).toBeGreaterThan(150);
      }
    }
    expect(cometPosition(comets[0]!, 5)).not.toEqual(cometPosition(comets[0]!, 0));
  });
});
