/**
 * Wo ein Graph geroutet wird: die Schnittstelle, über die LibavoidRouting routet,
 * umgesetzt von LocalRouter.
 */

import type { Point } from "../shared/geometry";
import type { GraphModel } from "../shared/graph";
import type { RoutingOptions } from "./options";

/** Die Routen eines Laufs. */
export interface RouteResult
{
    /** Kanten-ID -> Routenpunkte, vom Quell- zum Zielende. */
    routes: Map<string, Point[]>;
    /**
     * Wie lange EdgeRouter gebraucht hat (ms): libavoid plus die Nachbearbeitung. Ohne
     * das Warten auf das Laden von libavoid.
     */
    routingMs: number;
}

/** Routet Graphmodelle, eine Anfrage nach der anderen. */
export interface RoutingBackend
{
    /**
     * Routet ein Graphmodell.
     *
     * @param model   der zu routende Graph
     * @param options darf ein größeres Objekt sein, z. B. die Optionen des Plugins. Nur die
     *   {@link RoutingOptions} werden verwendet
     * @returns die Routen und wie lange das Routing gedauert hat. Wird abgelehnt, wenn das
     *   Routing fehlschlägt oder das Backend freigegeben ist
     */
    route(model: GraphModel, options: RoutingOptions): Promise<RouteResult>;
    /** Lehnt die laufenden Anfragen und alle späteren ab. */
    dispose(): void;
}
