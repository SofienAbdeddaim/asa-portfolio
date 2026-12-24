# 27. Recruiters can paste a job offer and see how the experience matches it

Status: accepted.

## Context

The owner wants something a recruiter remembers: paste a job offer, and the site rearranges itself around it. Hosting is free and the site has no paid AI API, and an offer pasted by a recruiter is not ours to send anywhere. The result must stay honest: no claim the content does not support, and the missing parts said plainly.

## Decisions

- **A page of its own, `/:lang/match`**, prerendered per language and listed in the sitemaps. It is linked from the hero, the header (wide screens), the mobile menu and the command palette. The home page stays as light as before.
- **Matching runs in the browser, with no service.** `core/offer-match.ts` holds a fixed vocabulary of about fifty topics (technologies, practices, domains), each with the words that name it in French, English and, for a few, Arabic. Text is folded (lowercase, no accents, Arabic alef forms merged) character by character so match positions point into the original offer. Terms only match as whole words against Latin letters, so "Java" is not found in "JavaScript", while Arabic prefixes such as و still attach to a Latin word. Overlaps keep the longest match ("React Native" is mobile, not React).
- **Proof comes from the content only.** A topic of the offer is found when a role (role, summary, highlights, technologies, in English and French), a project or a skill names it. The page shows where (roles newest first, then projects) and quotes the matching highlight line in the page language. A topic the content never names is listed as missing, with a plain sentence; the score is found / (found + missing). The vocabulary describes skills in general, not the owner.
- **The site rearranges itself.** Roles and projects are re-sorted by how many of the offer's topics they show (ties keep the content order), sliding from their old place to the new one; matching technology chips switch to the accent.
- **Motion tells the story, and is optional.** A line reads down the offer, each known word lights up and sends a dot to a counter that fills up to the score; on small screens the counter stays pinned at the bottom during the reading. Under `prefers-reduced-motion`, or without the Web Animations API, the result appears at once. Missing words get a dashed muted underline rather than a new color.
- **The sample offer is fictional and says so** ("Sample offer, fictional"), in each language. A "Copy this summary" button gives a plain-text version for an email.
- **Nothing is stored.** The offer lives in the page's memory only and is gone on reload.

## Consequences

- New wording in an offer that the vocabulary lacks is simply ignored: neither counted as found nor as missing. Extending the vocabulary is a code change with a unit test.
- The match is lexical. It says "named in my roles", never "expert in"; levels are not inferred.

## Update (2026-12-24)

The vocabulary now names AI agent work more precisely. Multi-agent systems, prompt engineering, RAG, LLM evaluation, local LLMs (Ollama, LM Studio, llama.cpp), n8n, Zapier/Make and automation are topics of their own rather than words of the general AI topic, so an offer asking for RAG is only counted as covered when the content names RAG. Skill group names now count as proof too, so a group called "AI agents and automation" shows automation.
