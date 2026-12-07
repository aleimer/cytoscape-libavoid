/**
 * The libavoid-js types this package uses, from libavoid-js's own typings, and
 * the names of libavoid's routing parameters and options, so options can be
 * checked before libavoid is loaded.
 */

export type { Avoid, ConnEndLike, ConnRef, Router, RoutingOptionValue, RoutingParameterValue, ShapeRef } from "libavoid-js";

/** A libavoid RoutingParameter name. Keep in step with {@link ROUTING_PARAMETER_NAMES}. */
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

/** All {@link RoutingParameterName}s, so options can be checked before libavoid is loaded. */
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

/** A libavoid RoutingOption name. Keep in step with {@link ROUTING_OPTION_NAMES}. */
export type RoutingOptionName =
    | "nudgeOrthogonalSegmentsConnectedToShapes"
    | "improveHyperedgeRoutesMovingJunctions"
    | "penaliseOrthogonalSharedPathsAtConnEnds"
    | "nudgeOrthogonalTouchingColinearSegments"
    | "performUnifyingNudgingPreprocessingStep"
    | "improveHyperedgeRoutesMovingAddingAndDeletingJunctions"
    | "nudgeSharedPathsWithCommonEndPoint";

/** All {@link RoutingOptionName}s, so options can be checked before libavoid is loaded. */
export const ROUTING_OPTION_NAMES: readonly RoutingOptionName[] = [
    "nudgeOrthogonalSegmentsConnectedToShapes",
    "improveHyperedgeRoutesMovingJunctions",
    "penaliseOrthogonalSharedPathsAtConnEnds",
    "nudgeOrthogonalTouchingColinearSegments",
    "performUnifyingNudgingPreprocessingStep",
    "improveHyperedgeRoutesMovingAddingAndDeletingJunctions",
    "nudgeSharedPathsWithCommonEndPoint",
];
