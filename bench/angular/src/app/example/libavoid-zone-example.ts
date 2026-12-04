/**
 * cytoscape-libavoid in an Angular app that uses zone.js.
 *
 * Cytoscape and the plugin run outside the Angular zone: their mouse, timer
 * and animation-frame callbacks then trigger no change detection. Only
 * what the template shows goes back into the zone, through NgZone.run().
 *
 * Open the bench app with ?example to see it (main.ts).
 */
import {
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import cytoscape, { type Core, type ElementDefinition } from 'cytoscape';
import cytoscapeLibavoid, { type RoutedEventInfo } from '../cytoscape-libavoid';

cytoscape.use(cytoscapeLibavoid); // once, at startup

/** A few boxes; drag them around to see the edges re-routed. */
const ELEMENTS: ElementDefinition[] = [
  { data: { id: 'source' }, position: { x: 0, y: 100 } },
  { data: { id: 'mixer' }, position: { x: 200, y: 0 } },
  { data: { id: 'oven' }, position: { x: 200, y: 200 } },
  { data: { id: 'blocker' }, position: { x: 300, y: 100 } },
  { data: { id: 'sink' }, position: { x: 420, y: 100 } },
  { data: { id: 'a', source: 'source', target: 'mixer' } },
  { data: { id: 'b', source: 'source', target: 'oven' } },
  { data: { id: 'c', source: 'mixer', target: 'sink' } },
  { data: { id: 'd', source: 'oven', target: 'sink' } },
  { data: { id: 'e', source: 'source', target: 'sink' } },
];

@Component({
  selector: 'app-root', // bootstrapped in place of the bench app, see main.ts
  template: `
    <p>{{ status() }}</p>
    <p>Selected: {{ selected() ?? 'nothing' }}</p>
    <div #cy class="cy"></div>
  `,
  styles: `
    :host {
      display: block;
      font:
        14px system-ui,
        sans-serif;
      padding: 16px;
    }
    .cy {
      height: 400px;
      border: 1px solid #d0d7de;
    }
  `,
})
export class LibavoidZoneExample {
  private readonly ngZone = inject(NgZone);
  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('cy');

  readonly status = signal('loading libavoid…');
  readonly selected = signal<string | undefined>(undefined);

  private cy?: Core;

  constructor() {
    // the container exists only after the first render
    afterNextRender(() => this.ngZone.runOutsideAngular(() => this.start()));
    // cy.destroy() also ends the routing, so no re-route runs after the component is gone
    inject(DestroyRef).onDestroy(() => this.cy?.destroy());
  }

  /** Runs outside the Angular zone, and so does everything Cytoscape and the plugin schedule from here. */
  private async start(): Promise<void> {
    const cy = cytoscape({
      container: this.container().nativeElement,
      elements: ELEMENTS,
      layout: { name: 'preset' },
      style: [
        {
          selector: 'node',
          style: { shape: 'rectangle', width: 60, height: 40, label: 'data(id)' },
        },
        { selector: 'edge', style: { width: 2, 'target-arrow-shape': 'triangle' } },
      ],
    });
    this.cy = cy;

    // Back into the zone only for what the template shows. These handlers fire
    // outside the zone even when registered from inside it, because Cytoscape's
    // own DOM listeners were registered out here.
    cy.on('avoidrouted', (_event, info: RoutedEventInfo) =>
      this.inAngular(() =>
        this.status.set(`${info.edgeCount} edges routed in ${info.routingMs.toFixed(1)} ms`),
      ),
    );
    cy.on('avoiderror', (_event, error: unknown) =>
      this.inAngular(() => this.status.set(`routing failed: ${String(error)}`)),
    );
    cy.on('select unselect', 'node', () =>
      this.inAngular(() => this.selected.set(cy.$('node:selected').id() || undefined)),
    );

    const routing = cy.libavoid({ wasmUrl: 'libavoid.wasm', cornerRadius: 6 });
    try {
      await routing.ready; // the first routes; later changes are re-routed on their own
      cy.fit(undefined, 30);
    } catch (error) {
      this.inAngular(() => this.status.set(`libavoid failed to load: ${String(error)}`));
    }
  }

  /** Runs `update` in the Angular zone, so the change is rendered. */
  private inAngular(update: () => void): void {
    this.ngZone.run(update);
  }
}
