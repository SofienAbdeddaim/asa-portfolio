import {
  AUDIENCE_ACTIONS,
  AUDIENCE_PAGES,
  type AudienceDay,
  type AudienceReport,
} from '@asa/shared';
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { AudienceHitDto } from './audience.dto.js';
import { AUDIENCE_MODEL, AUDIENCE_RETENTION_DAYS } from './audience.schema.js';

const DAY_MS = 86_400_000;

/**
 * Crawlers, link previews, monitoring and test browsers. The user agent is only read here, to
 * skip the hit; it is never stored or logged by this service.
 */
const AUTOMATED =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|headless|lighthouse|pagespeed|playwright|puppeteer|selenium|curl|wget|python|httpclient|axios|node-fetch|go-http|java\//i;

export const isAutomated = (userAgent: string | undefined): boolean =>
  !userAgent || AUTOMATED.test(userAgent);

export const utcDay = (date: Date): string => date.toISOString().slice(0, 10);

type StoredDay = Omit<AudienceDay, 'visits'> & { visits?: number };

@Injectable()
export class AudienceService {
  constructor(@InjectModel(AUDIENCE_MODEL) private readonly days: Model<StoredDay>) {}

  /** Adds one to today's counters. Nothing about the caller is kept. */
  async record(hit: AudienceHitDto, now = new Date()): Promise<void> {
    const known: readonly string[] = hit.kind === 'view' ? AUDIENCE_PAGES : AUDIENCE_ACTIONS;
    if (!known.includes(hit.name)) throw new BadRequestException(`Unknown ${hit.kind}`);

    const inc: Record<string, number> = {
      [`${hit.kind === 'view' ? 'views' : 'actions'}.${hit.name}`]: 1,
    };
    if (hit.kind === 'view') inc[`langs.${hit.lang}`] = 1;
    if (hit.kind === 'view' && hit.source) {
      inc['visits'] = 1;
      inc[`sources.${hit.source}`] = 1;
    }
    const day = utcDay(now);
    await this.days.updateOne(
      { day },
      {
        $inc: inc,
        $setOnInsert: { expiresAt: new Date(now.getTime() + AUDIENCE_RETENTION_DAYS * DAY_MS) },
      },
      { upsert: true },
    );
  }

  /** The last `count` days, oldest first, with empty days filled in so charts keep their scale. */
  async report(count: number, now = new Date()): Promise<AudienceReport> {
    const wanted = Array.from({ length: count }, (_, index) =>
      utcDay(new Date(now.getTime() - (count - 1 - index) * DAY_MS)),
    );
    const stored = await this.days.find({ day: { $gte: wanted[0] } }).lean();
    const byDay = new Map(stored.map((row) => [row.day, row]));
    return {
      days: wanted.map((day) => {
        const row = byDay.get(day);
        return {
          day,
          visits: row?.visits ?? 0,
          views: { ...row?.views },
          actions: { ...row?.actions },
          sources: { ...row?.sources },
          langs: { ...row?.langs },
        };
      }),
    };
  }
}
