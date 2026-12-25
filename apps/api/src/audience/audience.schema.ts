import { Schema } from 'mongoose';

/** Days are kept for about thirteen months, then MongoDB removes them on its own. */
export const AUDIENCE_RETENTION_DAYS = 400;

/**
 * One document per UTC day holding plain counters (ADR 29). There is deliberately no field that
 * could hold an identifier, an address or free text: the keys come from the fixed lists in
 * `@asa/shared` and the values are numbers.
 */
export const audienceDaySchema = new Schema(
  {
    day: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    // No defaults: on insert they would be written next to the `$inc` of the same paths, which
    // MongoDB refuses as a conflict. Missing counters are read as zero.
    visits: { type: Number },
    views: { type: Schema.Types.Mixed },
    actions: { type: Schema.Types.Mixed },
    sources: { type: Schema.Types.Mixed },
    langs: { type: Schema.Types.Mixed },
  },
  { collection: 'audience_days', versionKey: false },
);
audienceDaySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AUDIENCE_MODEL = 'AudienceDay';
