import { Injectable, inject, signal } from '@angular/core';
import { AudienceService } from './audience';

/**
 * Career galaxy (ADR 28): the experience timeline drawn as a spiral galaxy. The education entry is
 * the core, every mission is a star along one arm (oldest inside, current outside, bigger when it
 * lasted longer) and its technologies orbit it as planets. This file holds the service only:
 * the model (`galaxy-model.ts`) and the drawing (`layout/galaxy-scene.ts`) load with the view.
 */

@Injectable({ providedIn: 'root' })
export class GalaxyService {
  private readonly audience = inject(AudienceService);
  readonly open = signal(false);
  /** Latches on the first opening, so the lazy view stays loaded afterwards. */
  readonly requested = signal(false);

  show(): void {
    this.requested.set(true);
    if (!this.open()) this.audience.action('galaxy');
    this.open.set(true);
  }

  hide(): void {
    this.open.set(false);
  }
}
