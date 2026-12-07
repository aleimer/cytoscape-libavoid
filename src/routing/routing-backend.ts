/**
 * Where a graph is routed: the interface LibavoidRouting routes through,
 * implemented by LocalRouter.
 */

import type { Point } from "../shared/geometry";
import type { GraphModel } from "../shared/graph";
import type { RoutingOptions } from "./options";

/** The routes of one run. */
export interface RouteResult
{
    /** Edge id -> route points, from the source end to the target end. */
    routes: Map<string, Point[]>;
    /**
     * How long EdgeRouter took (ms): libavoid plus the post-processing. Without
     * waiting for libavoid to load.
     */
    routingMs: number;
}

/** Routes graph models, one request after another. */
export interface RoutingBackend
{
    /**
     * Routes a graph model.
     *
     * @param model   the graph to route
     * @param options may be a larger object, e.g. the plugin's options. Only the
     *   {@link RoutingOptions} are used
     * @returns the routes and how long routing took. Rejects if routing fails or the
     *   backend is disposed
     */
    route(model: GraphModel, options: RoutingOptions): Promise<RouteResult>;
    /** Rejects the requests in flight and all later ones. */
    dispose(): void;
}
