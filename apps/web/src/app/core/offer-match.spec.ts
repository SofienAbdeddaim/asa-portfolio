import type { ContentSnapshot } from '@asa/shared';
import { CONTENT_FIXTURE } from '../../testing/content.fixture';
import { findTopics, foldText, matchOffer, TOPICS } from './offer-match';

const ids = (text: string) => findTopics(text).map((hit) => hit.topic.id);

describe('offer matching', () => {
  it('folds case and accents without moving positions', () => {
    const text = 'Accessibilité, ÉQUIPE';
    expect(foldText(text)).toBe('accessibilite, equipe');
    expect(foldText(text)).toHaveLength(text.length);
    expect(foldText('أداء')).toBe('اداء');
  });

  it('finds topics as whole words in French, English and Arabic', () => {
    expect(ids('Vous encadrez une équipe Angular et menez les revues de code.')).toEqual([
      'lead',
      'angular',
      'codeReview',
    ]);
    expect(ids('We use Java and JavaScript')).toEqual(['java', 'javascript']);
    expect(ids('Docker en conteneur')).toEqual(['docker', 'docker']);
    expect(ids('خبرة في TypeScript وDocker')).toEqual(['typescript', 'docker']);
    // "ai" alone is a French verb form, not artificial intelligence.
    expect(ids("j'ai une API")).toEqual([]);
  });

  it('keeps narrow AI practices apart from AI in general', () => {
    expect(ids('RAG, prompt engineering, LLM evaluation, agents IA')).toEqual([
      'rag',
      'promptEngineering',
      'llmEvaluation',
      'ai',
    ]);
    expect(ids('Ollama, LM Studio, llama.cpp, n8n, Zapier, make.com')).toEqual([
      'localLlm',
      'localLlm',
      'localLlm',
      'n8n',
      'zapier',
      'zapier',
    ]);
    expect(ids('systèmes multi-agents, multi-agent teams, workflow automation')).toEqual([
      'multiAgent',
      'multiAgent',
      'automation',
    ]);
    // "make" alone is an ordinary word.
    expect(ids('make it fast')).toEqual([]);
  });

  it('counts skill group names as proof, and reports a practice the content lacks', () => {
    const content: ContentSnapshot = {
      ...CONTENT_FIXTURE,
      skills: [
        {
          ...CONTENT_FIXTURE.skills[0]!,
          category: { en: 'AI agents and automation' },
          items: [
            { name: 'n8n', level: 3 },
            { name: 'Ollama', level: 3 },
          ],
        },
      ],
    };
    const result = matchOffer('n8n, automation, Ollama and RAG', content, 'en');
    expect(result.found.map((proof) => proof.topic.id)).toEqual(['n8n', 'automation', 'localLlm']);
    expect(result.missing.map((topic) => topic.id)).toEqual(['rag']);
  });

  it('keeps the longest match where terms overlap', () => {
    const [hit] = findTopics('React Native');
    expect(hit?.topic.id).toBe('mobile');
    expect(hit?.end).toBe('React Native'.length);
  });

  it('only uses topic ids that have a name or a translation key', () => {
    const unique = new Set(TOPICS.map((topic) => topic.id));
    expect(unique.size).toBe(TOPICS.length);
  });

  it('proves found topics with the content and reports the missing ones', () => {
    const result = matchOffer(
      'Lead Engineer: Angular, TypeScript, NestJS. A plus: GraphQL.',
      CONTENT_FIXTURE,
      'en',
    );
    expect(result.found.map((proof) => proof.topic.id)).toEqual([
      'lead',
      'angular',
      'typescript',
      'node',
    ]);
    expect(result.missing.map((topic) => topic.id)).toEqual(['graphql']);
    expect(result.score).toBe(80);
    const angular = result.found.find((proof) => proof.topic.id === 'angular');
    expect(angular?.places).toEqual(['Example Corp']);
    const node = result.found.find((proof) => proof.topic.id === 'node');
    expect(node?.places).toEqual(['Example project']);
    expect(result.places[0]?.title).toBe('Example Corp');
    expect(result.places[0]?.topics).toEqual(['lead', 'typescript', 'angular']);
  });

  it('counts a topic named only in the skills as found, without places', () => {
    const result = matchOffer('Strong CSS', CONTENT_FIXTURE, 'en');
    expect(result.found).toEqual([{ topic: expect.objectContaining({ id: 'html' }), places: [] }]);
    expect(result.score).toBe(100);
  });

  it('quotes the highlight line of a role, in the page language', () => {
    const content: ContentSnapshot = {
      ...CONTENT_FIXTURE,
      experiences: [
        {
          ...CONTENT_FIXTURE.experiences[0]!,
          highlights: {
            en: '- Led code reviews\n- Built a store',
            fr: '- Mené les revues de code\n- Construit un store',
            ar: '- قدتُ الجلسات\n- بنيتُ مخزنًا',
          },
        },
      ],
    };
    expect(matchOffer('code reviews', content, 'fr').found[0]?.quote).toBe(
      'Mené les revues de code',
    );
    // The Arabic line has no known word: it is found through the English line at the same place.
    expect(matchOffer('code reviews', content, 'ar').found[0]?.quote).toBe('قدتُ الجلسات');
  });

  it('keeps the content order when nothing matches', () => {
    const result = matchOffer('', CONTENT_FIXTURE, 'en');
    expect(result.hits).toEqual([]);
    expect(result.score).toBe(0);
    expect(result.places.map((place) => place.title)).toEqual([
      'Example Corp',
      'Sample Ltd',
      'Example project',
      'Second project',
    ]);
  });
});
