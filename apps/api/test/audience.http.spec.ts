import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AudienceController } from '../src/audience/audience.controller.js';
import { AUDIENCE_MODEL, AUDIENCE_RETENTION_DAYS } from '../src/audience/audience.schema.js';
import { AudienceService, isAutomated, utcDay } from '../src/audience/audience.service.js';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard.js';
import { TokenService } from '../src/auth/token.service.js';
import { configureApp } from '../src/bootstrap.js';
import { OriginGuard } from '../src/common/origin.guard.js';
import { AppThrottlerGuard } from '../src/common/throttler.guard.js';
import { ENV } from '../src/config/env.js';
import { TEST_ENV } from './auth-harness.js';

type Row = Record<string, unknown> & { day: string };

/** Just what the audience service uses: an upserting `$inc`, and `find` on `day >= x`. */
function fakeDays() {
  const rows: Row[] = [];
  return {
    rows,
    async updateOne(
      filter: { day: string },
      update: { $inc: Record<string, number>; $setOnInsert: Record<string, unknown> },
      options: { upsert?: boolean },
    ) {
      let row = rows.find((candidate) => candidate.day === filter.day);
      if (!row && options.upsert) {
        row = { day: filter.day, ...update.$setOnInsert };
        rows.push(row);
      }
      if (!row) return;
      for (const [path, by] of Object.entries(update.$inc)) {
        const [head, leaf] = path.split('.') as [string, string | undefined];
        if (leaf === undefined) {
          row[head] = ((row[head] as number | undefined) ?? 0) + by;
        } else {
          const group = (row[head] ??= {}) as Record<string, number>;
          group[leaf] = (group[leaf] ?? 0) + by;
        }
      }
    },
    find(filter: { day: { $gte: string } }) {
      return { lean: async () => rows.filter((row) => row.day >= filter.day.$gte) };
    },
  };
}

const BROWSER =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';

describe('audience counters', () => {
  let app: INestApplication;
  let days: ReturnType<typeof fakeDays>;
  let cookie: string[];

  beforeAll(async () => {
    days = fakeDays();
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({}), ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1000 }])],
      controllers: [AudienceController],
      providers: [
        AudienceService,
        TokenService,
        JwtAuthGuard,
        { provide: ENV, useValue: TEST_ENV },
        { provide: getModelToken(AUDIENCE_MODEL), useValue: days },
        { provide: APP_GUARD, useClass: AppThrottlerGuard },
        { provide: APP_GUARD, useClass: OriginGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app, TEST_ENV);
    await app.init();
    cookie = [`access_token=${await app.get(TokenService).signAccess('64b7f0c2a1b2c3d4e5f60718')}`];
  });

  afterAll(() => app.close());
  beforeEach(() => days.rows.splice(0));

  const hit = (body: object, userAgent = BROWSER) =>
    request(app.getHttpServer()).post('/api/stats/hit').set('User-Agent', userAgent).send(body);

  it('counts a visit, its page, language and source in today’s document', async () => {
    const res = await hit({ kind: 'view', name: 'cv', lang: 'fr', source: 'linkedin' }).expect(204);
    expect(res.headers['cache-control']).toBe('no-store');
    await hit({ kind: 'view', name: 'match', lang: 'fr' }).expect(204);
    await hit({ kind: 'action', name: 'galaxy', lang: 'fr' }).expect(204);

    expect(days.rows).toHaveLength(1);
    const [row] = days.rows;
    expect(row).toMatchObject({
      day: utcDay(new Date()),
      visits: 1,
      views: { cv: 1, match: 1 },
      actions: { galaxy: 1 },
      sources: { linkedin: 1 },
      langs: { fr: 2 },
    });
    const kept = (row!['expiresAt'] as Date).getTime() - Date.now();
    expect(Math.round(kept / 86_400_000)).toBe(AUDIENCE_RETENTION_DAYS);
  });

  it('stores nothing about the caller', async () => {
    await hit({ kind: 'view', name: 'home', lang: 'ar', source: 'direct' }).expect(204);
    const stored = JSON.stringify(days.rows);
    expect(stored).not.toContain('Mozilla');
    expect(stored).not.toMatch(/127\.0\.0\.1|::1|::ffff/);
    const allowed = ['actions', 'day', 'expiresAt', 'langs', 'sources', 'views', 'visits'];
    for (const key of Object.keys(days.rows[0]!)) expect(allowed).toContain(key);
  });

  it('rejects names, kinds, languages and fields outside the fixed lists', async () => {
    await hit({ kind: 'view', name: 'galaxy', lang: 'fr' }).expect(400);
    await hit({ kind: 'action', name: 'cv', lang: 'fr' }).expect(400);
    await hit({ kind: 'view', name: '$where', lang: 'fr' }).expect(400);
    await hit({ kind: 'view', name: 'home', lang: 'de' }).expect(400);
    await hit({ kind: 'view', name: 'home', lang: 'fr', source: 'evil.example' }).expect(400);
    await hit({ kind: 'view', name: 'home', lang: 'fr', offer: 'pasted text' }).expect(400);
    expect(days.rows).toHaveLength(0);
  });

  it('answers 204 but counts nothing for crawlers, test browsers and clients without a user agent', async () => {
    await hit({ kind: 'view', name: 'home', lang: 'en' }, 'Googlebot/2.1').expect(204);
    await hit({ kind: 'view', name: 'home', lang: 'en' }, 'Mozilla/5.0 HeadlessChrome/140').expect(
      204,
    );
    await request(app.getHttpServer())
      .post('/api/stats/hit')
      .unset('User-Agent')
      .send({ kind: 'view', name: 'home', lang: 'en' })
      .expect(204);
    expect(days.rows).toHaveLength(0);
    expect(isAutomated('Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537.36')).toBe(
      false,
    );
    expect(isAutomated('LinkedInBot/1.0')).toBe(true);
  });

  it('refuses hits sent from another site', async () => {
    await hit({ kind: 'view', name: 'home', lang: 'en' })
      .set('Origin', 'https://elsewhere.example')
      .expect(403);
  });

  it('reports the last days to the signed-in admin only, oldest first with empty days', async () => {
    await request(app.getHttpServer()).get('/api/admin/stats').expect(401);

    await hit({ kind: 'view', name: 'home', lang: 'en', source: 'google' }).expect(204);
    const res = await request(app.getHttpServer())
      .get('/api/admin/stats?days=7')
      .set('Cookie', cookie)
      .expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.days).toHaveLength(7);
    expect(res.body.days[0]).toEqual({
      day: utcDay(new Date(Date.now() - 6 * 86_400_000)),
      visits: 0,
      views: {},
      actions: {},
      sources: {},
      langs: {},
    });
    expect(res.body.days[6]).toMatchObject({
      visits: 1,
      views: { home: 1 },
      sources: { google: 1 },
    });

    const capped = await request(app.getHttpServer())
      .get('/api/admin/stats?days=5000')
      .set('Cookie', cookie)
      .expect(200);
    expect(capped.body.days).toHaveLength(365);
    await request(app.getHttpServer())
      .get('/api/admin/stats?days=abc')
      .set('Cookie', cookie)
      .expect(400);
  });
});
