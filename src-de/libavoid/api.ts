/**
 * Die libavoid-js-Typen, die dieses Paket nutzt, aus den eigenen Typings von libavoid-js,
 * und die Namen der Routing-Parameter und -Optionen von libavoid, damit Optionen geprüft
 * werden können, bevor libavoid geladen ist.
 */

export type { Avoid, ConnEndLike, ConnRef, Router, RoutingOptionValue, RoutingParameterValue, ShapeRef } from "libavoid-js";

/** Ein RoutingParameter-Name von libavoid. Mit {@link ROUTING_PARAMETER_NAMES} abgleichen. */
export type RoutingParameterName =
    | "segmentPenalty"
    | "anglePenalty"
    | "crossingPenalty"
    | "clusterCrossingPenalty"
    | "fixedSharedPathPenalty"
    | "portDirectionPenalty"
    | "shapeBufferDistance"
    | "idealNudgingDistance"
    | "reverseDirectionPenalty";

/** Alle {@link RoutingParameterName}s, damit Optionen geprüft werden können, bevor libavoid geladen ist. */
export const ROUTING_PARAMETER_NAMES: readonly RoutingParameterName[] = [
    "segmentPenalty",
    "anglePenalty",
    "crossingPenalty",
    "clusterCrossingPenalty",
    "fixedSharedPathPenalty",
    "portDirectionPenalty",
    "shapeBufferDistance",
    "idealNudgingDistance",
    "reverseDirectionPenalty",
];

/** Ein RoutingOption-Name von libavoid. Mit {@link ROUTING_OPTION_NAMES} abgleichen. */
export type RoutingOptionName =
    | "nudgeOrthogonalSegmentsConnectedToShapes"
    | "improveHyperedgeRoutesMovingJunctions"
    | "penaliseOrthogonalSharedPathsAtConnEnds"
    | "nudgeOrthogonalTouchingColinearSegments"
    | "performUnifyingNudgingPreprocessingStep"
    | "improveHyperedgeRoutesMovingAddingAndDeletingJunctions"
    | "nudgeSharedPathsWithCommonEndPoint";

/** Alle {@link RoutingOptionName}s, damit Optionen geprüft werden können, bevor libavoid geladen ist. */
export const ROUTING_OPTION_NAMES: readonly RoutingOptionName[] = [
    "nudgeOrthogonalSegmentsConnectedToShapes",
    "improveHyperedgeRoutesMovingJunctions",
    "penaliseOrthogonalSharedPathsAtConnEnds",
    "nudgeOrthogonalTouchingColinearSegments",
    "performUnifyingNudgingPreprocessingStep",
    "improveHyperedgeRoutesMovingAddingAndDeletingJunctions",
    "nudgeSharedPathsWithCommonEndPoint",
];
