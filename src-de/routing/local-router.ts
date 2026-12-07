/** Routing in diesem Thread, hinter der Schnittstelle RoutingBackend. */

import type { Avoid } from "../libavoid/api";
import { pluginError } from "../shared/errors";
import type { Point } from "../shared/geometry";
import type { GraphModel } from "../shared/graph";
import { EdgeRouter } from "./edge-router";
import type { RoutingOptions } from "./options";
import type { RouteResult, RoutingBackend } from "./routing-backend";

/** Routet mit {@link EdgeRouter} in diesem Thread, sobald libavoid geladen ist. */
export class LocalRouter implements RoutingBackend
{
    /** libavoid, sobald geladen. */
    private readonly avoid: Promise<Avoid>;
    /** Gesetzt von {@link LocalRouter.dispose}. Spätere Anfragen werden abgelehnt. */
    private disposed: boolean = false;

    /** @param avoid libavoid oder das Promise darauf, siehe `loadLibavoid()` */
    constructor(avoid: Avoid | Promise<Avoid>)
    {
        this.avoid = Promise.resolve(avoid);
    }

    /**
     * Routet mit {@link EdgeRouter}, sobald libavoid geladen ist.
     *
     * @param model   der zu routende Graph
     * @param options die Routing-Optionen, andere Felder werden ignoriert
     * @returns die Routen und wie lange das Routing gedauert hat. Wird abgelehnt, wenn das
     *   Routing fehlschlägt oder nach {@link LocalRouter.dispose}
     */
    async route(model: GraphModel, options: RoutingOptions): Promise<RouteResult>
    {
        const avoid: Avoid = await this.avoid;
        if (this.disposed)
        {
            throw pluginError("router disposed");
        }
        const start: number = performance.now();
        const routes: Map<string, Point[]> = new EdgeRouter(avoid, options).route(model);
        return { routes, routingMs: performance.now() - start };
    }

    /**
     * Spätere Anfragen werden abgelehnt, ebenso die, die noch auf das Laden von libavoid warten.
     * Ein begonnener Lauf lässt sich nicht anhalten: Er ist synchron.
     */
    dispose(): void
    {
        this.disposed = true;
    }
}
