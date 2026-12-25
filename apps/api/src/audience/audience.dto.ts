import {
  AUDIENCE_ACTIONS,
  AUDIENCE_PAGES,
  AUDIENCE_SOURCES,
  LOCALES,
  type AudienceSource,
  type Locale,
} from '@asa/shared';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

const NAMES = [...AUDIENCE_PAGES, ...AUDIENCE_ACTIONS];

/** Only names from fixed lists are accepted, so a counter key can never be chosen by a caller. */
export class AudienceHitDto {
  @ApiProperty({ enum: ['view', 'action'] })
  @IsIn(['view', 'action'])
  kind!: 'view' | 'action';

  @ApiProperty({ enum: NAMES })
  @IsIn(NAMES)
  name!: string;

  @ApiProperty({ enum: LOCALES })
  @IsIn(LOCALES)
  lang!: Locale;

  @ApiPropertyOptional({ enum: AUDIENCE_SOURCES, description: 'Only on the first page of a visit' })
  @IsOptional()
  @IsIn(AUDIENCE_SOURCES)
  source?: AudienceSource;
}
