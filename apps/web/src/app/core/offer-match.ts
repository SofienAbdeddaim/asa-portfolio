import {
  resolveLocalized,
  type ContentSnapshot,
  type Experience,
  type Locale,
  type LocalizedString,
  type Project,
} from '@asa/shared';

/**
 * Matching a pasted job offer against the portfolio content (ADR 27). Everything runs in the
 * browser: the offer is never sent anywhere and no AI service is involved.
 *
 * A fixed vocabulary of skills and topics, each with the words that name it in French, English and
 * (for a few) Arabic, is searched in the offer. Each topic found is then searched in the content
 * itself: the places where it appears are the proof, and a topic the content never mentions is
 * reported as missing. Nothing here is about one person: the proof comes from the content only.
 */
export interface Topic {
  id: string;
  /** Shown as is (a technology name). Topics without a name use `match.topics.<id>`. */
  name?: string;
  /** Lowercase, accent-free regular expression sources, matched as whole words. */
  terms: readonly string[];
}

export const TOPICS: readonly Topic[] = [
  { id: 'angular', name: 'Angular', terms: ['angular(js)?'] },
  { id: 'typescript', name: 'TypeScript', terms: ['typescript'] },
  { id: 'javascript', name: 'JavaScript', terms: ['javascript', 'es6', 'ecmascript'] },
  { id: 'rxjs', name: 'RxJS, NgRx', terms: ['rxjs', 'ngrx', 'signals'] },
  {
    id: 'microFrontends',
    terms: [
      'micro[- ]?frontends?',
      'micro[- ]front[- ]ends?',
      'module federation',
      'native federation',
    ],
  },
  { id: 'monorepo', terms: ['nx', 'monorepos?', 'pnpm workspaces?', 'turborepo'] },
  { id: 'react', name: 'React', terms: ['react(\\.?js)?', 'redux'] },
  { id: 'vue', name: 'Vue.js', terms: ['vue(\\.?js)?', 'nuxt'] },
  { id: 'svelte', name: 'Svelte', terms: ['svelte(kit)?'] },
  { id: 'next', name: 'Next.js', terms: ['next\\.?js'] },
  { id: 'html', name: 'HTML, CSS', terms: ['html5?', 'css3?', 'scss', 'sass', 'tailwind(css)?'] },
  {
    id: 'designSystem',
    terms: ['design system', 'storybook', 'bibliotheque de composants', 'component library'],
  },
  {
    id: 'lead',
    terms: [
      'tech[- ]?lead',
      'lead (technique|tech|dev|developer|developpeur|engineer|front|frontend)',
      'leader technique',
      'team lead',
      'encadr\\w*',
      'mentor\\w*',
      'coach\\w*',
      'management d.equipe',
      'تقود',
      'lead (a|the) team',
      'قائد تقني',
    ],
  },
  {
    id: 'codeReview',
    terms: ['revues? de code', 'code reviews?', 'relecture de code', 'pull requests?', 'مراجعات?'],
  },
  { id: 'architecture', terms: ['architecture', 'architecte', 'architect'] },
  {
    id: 'java',
    name: 'Java, Spring',
    terms: ['java', 'spring( boot)?', 'jee', 'j2ee', 'hibernate'],
  },
  {
    id: 'node',
    name: 'Node.js, NestJS',
    terms: ['node(\\.?js)?', 'nest\\.?js', 'express(\\.?js)?'],
  },
  { id: 'microservices', terms: ['micro[- ]?services?'] },
  {
    id: 'rest',
    terms: ['rest ?api', 'api rest', 'restful', 'web services?', 'openapi', 'swagger'],
  },
  { id: 'graphql', name: 'GraphQL', terms: ['graphql', 'apollo'] },
  {
    id: 'events',
    terms: ['kafka', 'rabbitmq', 'event[- ]driven', 'evenementiel\\w*', 'par evenements'],
  },
  { id: 'python', name: 'Python', terms: ['python', 'fastapi', 'django', 'flask'] },
  { id: 'php', name: 'PHP', terms: ['php', 'symfony', 'laravel'] },
  { id: 'dotnet', name: '.NET', terms: ['\\.net', 'c#', 'asp\\.net'] },
  { id: 'golang', name: 'Go', terms: ['golang'] },
  {
    id: 'databases',
    terms: [
      'mongo(db)?',
      'postgres(ql)?',
      'mysql',
      'sql',
      'bases? de donnees',
      'databases?',
      'firebase',
    ],
  },
  {
    id: 'docker',
    name: 'Docker, Kubernetes',
    terms: ['docker', 'kubernetes', 'k8s', 'conteneur\\w*', 'containers?'],
  },
  {
    id: 'ci',
    terms: [
      'ci ?/ ?cd',
      'github actions',
      'gitlab( ci)?',
      'jenkins',
      'bamboo',
      'integration continue',
      'continuous (integration|delivery|deployment)',
      'pipelines?',
      'argo ?cd',
    ],
  },
  { id: 'azure', name: 'Azure', terms: ['azure'] },
  { id: 'aws', name: 'AWS', terms: ['aws', 'amazon web services'] },
  { id: 'gcp', name: 'Google Cloud', terms: ['gcp', 'google cloud'] },
  { id: 'terraform', name: 'Terraform', terms: ['terraform', 'infrastructure as code'] },
  {
    id: 'ai',
    terms: [
      'ia',
      'intelligence artificielle',
      'artificial intelligence',
      'ia generative',
      'generative ai',
      'genai',
      'ai[- ](agents?|assisted|tools?|powered|engineering)',
      'agents? (ia|ai|autonomes)',
      'agentic',
      'llms?',
      'copilot',
      'claude( code)?',
      'chatgpt',
      'openai',
      'mcp',
      'agent skills',
      '(ال)?ذكاء (ال)?اصطناعي',
    ],
  },
  // Narrower AI practices get their own topic, so naming one in an offer is only counted as found
  // when the content names that practice, not any AI work.
  {
    id: 'multiAgent',
    terms: ['multi[- ]?agents?( teams?| systems?)?', 'systemes? multi[- ]?agents?'],
  },
  {
    id: 'promptEngineering',
    name: 'Prompt engineering',
    terms: ['prompt engineering', 'prompting'],
  },
  {
    id: 'rag',
    name: 'RAG',
    terms: ['rag', 'retrieval[- ]augmented generation', 'generation augmentee par recuperation'],
  },
  {
    id: 'llmEvaluation',
    name: 'LLM evaluation',
    terms: ['llm evaluations?', 'evaluation (des|de) (llms?|modeles)', 'evals'],
  },
  {
    id: 'localLlm',
    terms: ['ollama', 'lm studio', 'llama\\.?cpp', 'local llms?', 'llms? (en )?local(e|ement)?'],
  },
  { id: 'n8n', name: 'n8n', terms: ['n8n'] },
  { id: 'zapier', name: 'Zapier, Make', terms: ['zapier', 'make\\.com'] },
  {
    id: 'automation',
    terms: ['automatisation', 'automation', 'workflow automation', 'automatisation des workflows'],
  },
  { id: 'agile', terms: ['agile', 'agilite', 'scrum', 'kanban', 'sprints?'] },
  {
    id: 'tests',
    terms: [
      'tests? (unitaires|automatises|e2e|end[- ]to[- ]end|d.integration)',
      'unit tests?',
      'testing',
      'e2e',
      'end[- ]to[- ]end',
      'tdd',
      'playwright',
      'junit',
      'اختبارات',
    ],
  },
  { id: 'jest', name: 'Jest', terms: ['jest', 'vitest'] },
  { id: 'cypress', name: 'Cypress', terms: ['cypress'] },
  {
    id: 'accessibility',
    terms: ['accessibilite', 'accessibility', 'a11y', 'rgaa', 'wcag', 'axe-core', 'إمكانية الوصول'],
  },
  {
    id: 'performance',
    terms: ['performances?', 'web vitals', 'lighthouse', 'optimisation', 'optimization', 'الأداء'],
  },
  {
    id: 'international',
    terms: [
      'i18n',
      'internationa\\w*',
      'multilingue',
      'multilingual',
      'rtl',
      'arabe',
      'arabic',
      'plusieurs pays',
      'multi[- ]pays',
      '(ال)?دولي(ة)?',
    ],
  },
  {
    id: 'rendering',
    terms: [
      'ssr',
      'server[- ]side rendering',
      'rendu (cote )?serveur',
      'pre[- ]?rendu\\w*',
      'prerender\\w*',
      'hydrat\\w*',
      'seo',
    ],
  },
  {
    id: 'ecommerce',
    terms: [
      'e-?commerce',
      'webshop',
      'retail',
      'marketplace',
      'commerce en ligne',
      'petites annonces',
      'تجارة (ال)?إلكترونية',
    ],
  },
  {
    id: 'finance',
    terms: ['banques?', 'bancaire', 'banking', 'bank', 'finance', 'assurances?', 'insurance'],
  },
  {
    id: 'security',
    terms: [
      'securite',
      'security',
      'jwt',
      'oauth2?',
      'openid',
      'authentification',
      'authentication',
      'owasp',
      '2fa',
    ],
  },
  { id: 'threeD', terms: ['three\\.?js', 'webgl', '3d'] },
  { id: 'mobile', terms: ['react native', 'flutter', 'kotlin', 'swift', 'ionic'] },
];

/**
 * Latin letters and digits that may not touch a term, so a term only matches as a whole word.
 * Arabic letters may: Arabic attaches prefixes such as و ("and") to the next word, Latin included.
 */
const WORD = 'a-z0-9';
const COMPILED = TOPICS.map((topic) => ({
  topic,
  pattern: new RegExp(`(?<![${WORD}])(?:${foldText(topic.terms.join('|'))})(?![${WORD}])`, 'g'),
}));

/**
 * Lowercase and accent-free, one output character per input character so match positions point
 * into the original text. Arabic hamza forms of alef are folded into a plain alef.
 */
export function foldText(text: string): string {
  let out = '';
  for (const char of text) {
    const base = char.normalize('NFD').charAt(0).toLowerCase().charAt(0) || ' ';
    const folded = /[آأإ]/.test(char) ? 'ا' : base;
    // Characters outside the BMP take two code units: keep the length equal.
    out += char.length === 2 ? `${folded} ` : folded;
  }
  return out;
}

export interface OfferHit {
  start: number;
  end: number;
  topic: Topic;
}

/** Topics named in a text, without overlaps (the longest match wins at a position). */
export function findTopics(text: string): OfferHit[] {
  const folded = foldText(text);
  const hits: OfferHit[] = [];
  for (const { topic, pattern } of COMPILED) {
    pattern.lastIndex = 0;
    for (const match of folded.matchAll(pattern)) {
      hits.push({ start: match.index, end: match.index + match[0].length, topic });
    }
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: OfferHit[] = [];
  let end = -1;
  for (const hit of hits) {
    if (hit.start >= end) {
      kept.push(hit);
      end = hit.end;
    }
  }
  return kept;
}

/** Whether a text mentions a topic. */
export function mentions(text: string, topic: Topic): boolean {
  return findTopics(text).some((hit) => hit.topic.id === topic.id);
}

/** A mission or a project, ranked by how many of the offer's topics it covers. */
export interface MatchPlace {
  kind: 'experience' | 'project';
  id: string;
  title: string;
  subtitle: string;
  technologies: readonly string[];
  /** Topic ids from the offer that this place shows. */
  topics: string[];
}

export interface TopicProof {
  topic: Topic;
  /** Missions first (newest first), then projects. */
  places: string[];
  /** A highlight line from the most recent mission that mentions the topic, in the page language. */
  quote?: string;
}

export interface OfferMatch {
  hits: OfferHit[];
  /** Topics of the offer that the content shows, in the order the offer names them. */
  found: TopicProof[];
  /** Topics of the offer that the content never mentions. */
  missing: Topic[];
  /** found / (found + missing), 0..100. */
  score: number;
  /** Every mission and project, the closest first; ties keep the content order. */
  places: MatchPlace[];
}

const bothLanguages = (field: Partial<LocalizedString> | undefined): string =>
  field ? [field.en, field.fr].filter(Boolean).join('\n') : '';

const lines = (field: Partial<LocalizedString> | undefined, locale: Locale): string[] =>
  resolveLocalized(field ?? { en: '' }, locale)
    .split('\n')
    .map((line) => line.replace(/^\s*[-*•]\s*/, '').trim())
    .filter(Boolean);

function experienceText(job: Experience): string {
  return [
    bothLanguages(job.role),
    bothLanguages(job.summary),
    bothLanguages(job.highlights),
    job.technologies.join(', '),
  ].join('\n');
}

function projectText(project: Project): string {
  return [
    bothLanguages(project.title),
    bothLanguages(project.summary),
    bothLanguages(project.description),
    project.technologies.join(', '),
  ].join('\n');
}

/**
 * A highlight line of a mission that mentions a topic, in the page language. Technology names are
 * the same in every language; for other topics the matching English or French line is mapped to
 * the same position in the page language when both lists have the same length.
 */
function quoteFor(job: Experience, topic: Topic, locale: Locale): string | undefined {
  const own = lines(job.highlights, locale);
  const direct = own.find((line) => mentions(line, topic));
  if (direct) return direct;
  for (const source of ['en', 'fr'] as const) {
    if (!job.highlights?.[source]) continue;
    const sourceLines = lines(job.highlights, source);
    const index = sourceLines.findIndex((line) => mentions(line, topic));
    if (index >= 0) return own.length === sourceLines.length ? own[index] : undefined;
  }
  return undefined;
}

/** Compares an offer with the content. */
export function matchOffer(offer: string, content: ContentSnapshot, locale: Locale): OfferMatch {
  const hits = findTopics(offer);
  const offerTopics: Topic[] = [];
  for (const hit of hits) if (!offerTopics.includes(hit.topic)) offerTopics.push(hit.topic);

  const jobs = [...content.experiences].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const jobTopics = new Map(jobs.map((job) => [job.id, new Set(topicIds(experienceText(job)))]));
  const projectTopics = new Map(
    content.projects.map((project) => [project.id, new Set(topicIds(projectText(project)))]),
  );
  // Group names count too: a group called "AI agents and automation" shows automation.
  const skillTopics = new Set(
    topicIds(
      content.skills
        .flatMap((group) => [
          bothLanguages(group.category),
          ...group.items.map((item) => item.name),
        ])
        .join(', '),
    ),
  );

  const found: TopicProof[] = [];
  const missing: Topic[] = [];
  for (const topic of offerTopics) {
    const inJobs = jobs.filter((job) => jobTopics.get(job.id)?.has(topic.id));
    const inProjects = content.projects.filter((project) =>
      projectTopics.get(project.id)?.has(topic.id),
    );
    if (!inJobs.length && !inProjects.length && !skillTopics.has(topic.id)) {
      missing.push(topic);
      continue;
    }
    const quoted = inJobs.map((job) => quoteFor(job, topic, locale)).find(Boolean);
    found.push({
      topic,
      places: [
        ...inJobs.map((job) => job.company),
        ...inProjects.map((project) => resolveLocalized(project.title, locale)),
      ],
      ...(quoted ? { quote: quoted } : {}),
    });
  }

  const wanted = new Set(found.map((proof) => proof.topic.id));
  const places: MatchPlace[] = [
    ...content.experiences.map((job) => ({
      kind: 'experience' as const,
      id: job.id,
      title: job.company,
      subtitle: resolveLocalized(job.role, locale),
      technologies: job.technologies,
      topics: [...(jobTopics.get(job.id) ?? [])].filter((id) => wanted.has(id)),
    })),
    ...content.projects.map((project) => ({
      kind: 'project' as const,
      id: project.id,
      title: resolveLocalized(project.title, locale),
      subtitle: resolveLocalized(project.summary, locale),
      technologies: project.technologies,
      topics: [...(projectTopics.get(project.id) ?? [])].filter((id) => wanted.has(id)),
    })),
  ];
  const order = new Map(places.map((place, index) => [place, index]));
  places.sort(
    (a, b) => b.topics.length - a.topics.length || (order.get(a) ?? 0) - (order.get(b) ?? 0),
  );

  const total = found.length + missing.length;
  return {
    hits,
    found,
    missing,
    score: total ? Math.round((100 * found.length) / total) : 0,
    places,
  };
}

function topicIds(text: string): string[] {
  return [...new Set(findTopics(text).map((hit) => hit.topic.id))];
}
