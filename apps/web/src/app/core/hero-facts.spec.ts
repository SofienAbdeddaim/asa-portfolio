import type { Experience } from '@asa/shared';
import { heroFacts } from './hero-facts';

const job = (startDate: string, technologies: string[]) =>
  ({ startDate, technologies }) as unknown as Experience;

describe('heroFacts', () => {
  it('counts years since the first role, roles and distinct technologies', () => {
    const now = Date.parse('2026-12-01T00:00:00Z');
    const facts = heroFacts(
      [job('2017-09-01', ['Angular', 'Java']), job('2021-01-01', ['Angular', 'Nx'])],
      now,
    );
    expect(facts).toEqual([
      { key: 'years', value: 9 },
      { key: 'missions', value: 2 },
      { key: 'tech', value: 3 },
    ]);
  });

  it('returns nothing without experience and drops zero values', () => {
    expect(heroFacts([])).toEqual([]);
    const facts = heroFacts([job('2026-11-01', [])], Date.parse('2026-12-01T00:00:00Z'));
    expect(facts).toEqual([{ key: 'missions', value: 1 }]);
  });
});
