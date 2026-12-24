import { Injectable, signal } from '@angular/core';

/**
 * X-ray mode (ADR 26): a quiet overlay that peels the first screen into its three layers
 * (content, components, design) and explains each in one plain sentence.
 */

export const XRAY_LAYERS = ['content', 'components', 'design'] as const;
export type XrayLayer = (typeof XRAY_LAYERS)[number];

const ADR_BASE = 'https://github.com/SofienAbdeddaim/asa-portfolio/blob/main/docs/adr/';

/** The written decision behind each layer. */
export const XRAY_ADRS: Record<XrayLayer, string> = {
  content: `${ADR_BASE}0009-content-api-shape.md`,
  components: `${ADR_BASE}0018-hardening.md`,
  design: `${ADR_BASE}0020-quiet-editorial-identity.md`,
};

/**
 * Figures about the code base, shown as proof. `scripts/xray-facts.test.mjs` fails when they drift:
 * `adrs` must equal the number of files in `docs/adr/`, and the repository must hold at least
 * `tests` unit and end-to-end test cases.
 */
export const XRAY_FACTS = { tests: 300, adrs: 26 } as const;

@Injectable({ providedIn: 'root' })
export class XrayService {
  readonly open = signal(false);

  show(): void {
    this.open.set(true);
  }

  hide(): void {
    this.open.set(false);
  }
}
