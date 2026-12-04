/**
 * Öffentliche API: registriert `cy.libavoid()` und exportiert, was eine Anwendung braucht.
 * Andere Bausteine werden aus ihren Dateien importiert.
 *
 *   cytoscape-adapter/   der einzige Ordner, der Cytoscape kennt: LibavoidRouting,
 *                        Optionen, Kanten-Styles, Zeitplanung
 *   routing/             EdgeRouter: Graphmodell -> Routen; LocalRouter und das
 *                        RoutingBackend-Interface, das er umsetzt
 *   postprocess/         Trennen überlappender Kanten, Umwege, Routenqualität
 *   libavoid/            Laden von libavoid-js und Kapseln seiner API
 *   shared/              Geometrie, das einfache Graphmodell, Meldungen und
 *                        Optionsprüfungen; von allen Ordnern genutzt, importiert nichts sonst
 *
 * Jeder Ordner importiert nur aus den Ordnern unter ihm (npm run deps:check).
 */

import type cytoscapeFactory from "cytoscape";
import type { Core } from "cytoscape";
import { LibavoidRouting, SCRATCH_KEY } from "./cytoscape-adapter/libavoid-routing";
import type { LibavoidOptions } from "./cytoscape-adapter/options";

// das Plugin
export { LibavoidRouting } from "./cytoscape-adapter/libavoid-routing";
export { DEFAULT_OPTIONS } from "./cytoscape-adapter/options";
export type { EdgeSides, LibavoidOptions, RoutedEventInfo } from "./cytoscape-adapter/options";
// Routing ohne Cytoscape
export type { Avoid, RoutingOptionName, RoutingParameterName } from "./libavoid/api";
export { loadLibavoid } from "./libavoid/load";
export { measureRoutes } from "./postprocess/route-quality";
export type { RouteQuality } from "./postprocess/route-quality";
export { EdgeRouter } from "./routing/edge-router";
export { DEFAULT_ROUTING_OPTIONS } from "./routing/options";
export type { PluginRoutingOptions, RawLibavoidOptions, RoutingOptions } from "./routing/options";
export type { RouteResult, RoutingBackend } from "./routing/routing-backend";
export type { Point, Side } from "./shared/geometry";
export type { GraphEdge, GraphModel, GraphNode } from "./shared/graph";

declare module "cytoscape"
{
    /** Die Graph-Instanz von Cytoscape (`cy`), von {@link register} um `cy.libavoid()` erweitert. */
    interface Core
    {
        /**
         * Mit Optionen: erzeugt eine neue Routing-Instanz (ersetzt die vorige).
         * Ohne Optionen: gibt die aktuelle Instanz zurück und erzeugt sie bei Bedarf mit den Vorgaben.
         *
         * @param options die zu ändernden Optionen, siehe {@link LibavoidOptions}
         * @returns die Routing-Instanz dieses Graphen
         * @throws {Error} bei ungültigen Optionen
         */
        libavoid(options?: Partial<LibavoidOptions>): LibavoidRouting;
    }
}

/**
 * Einstiegspunkt der Cytoscape-Erweiterung: `cytoscape.use(cytoscapeLibavoid)` fügt `cy.libavoid()` hinzu.
 *
 * @param cytoscape die Cytoscape-Factory, bei der die Erweiterung registriert wird
 */
export default function register(cytoscape: typeof cytoscapeFactory): void
{
    cytoscape("core", "libavoid", function(this: Core, options?: Partial<LibavoidOptions>): LibavoidRouting
    {
        const stored: unknown = this.scratch(SCRATCH_KEY);
        const current: LibavoidRouting | undefined = stored instanceof LibavoidRouting ? stored : undefined;
        if (current && !options)
        {
            return current;
        }
        current?.destroy();
        const routing: LibavoidRouting = new LibavoidRouting(this, options);
        this.scratch(SCRATCH_KEY, routing);
        return routing;
    });
}
