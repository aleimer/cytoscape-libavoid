import type { RoutingOptionEnum, RoutingParameterEnum } from "libavoid-js";
import { ROUTING_OPTION_NAMES, ROUTING_PARAMETER_NAMES } from "../../../src/libavoid/api";
import type { RoutingOptionName, RoutingParameterName } from "../../../src/libavoid/api";

/** Compiles only if A and B are the same union of names. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** Checked by the type check (`npm run typecheck`): the names are the ones of libavoid-js's enums. */
const PARAMETERS_MATCH: Same<RoutingParameterName, keyof RoutingParameterEnum> = true;
/** See {@link PARAMETERS_MATCH}. */
const OPTIONS_MATCH: Same<RoutingOptionName, keyof RoutingOptionEnum> = true;

describe("libavoid names", () =>
{
    it("match libavoid-js's enums", () =>
    {
        expect(PARAMETERS_MATCH && OPTIONS_MATCH).toBeTrue();
    });

    it("list every routing parameter once", () =>
    {
        const all: Record<RoutingParameterName, true> = {
            segmentPenalty: true,
            anglePenalty: true,
            crossingPenalty: true,
            clusterCrossingPenalty: true,
            fixedSharedPathPenalty: true,
            portDirectionPenalty: true,
            shapeBufferDistance: true,
            idealNudgingDistance: true,
            reverseDirectionPenalty: true,
        };
        expect<string[]>([...ROUTING_PARAMETER_NAMES].sort()).toEqual(Object.keys(all).sort());
    });

    it("list every routing option once", () =>
    {
        const all: Record<RoutingOptionName, true> = {
            nudgeOrthogonalSegmentsConnectedToShapes: true,
            improveHyperedgeRoutesMovingJunctions: true,
            penaliseOrthogonalSharedPathsAtConnEnds: true,
            nudgeOrthogonalTouchingColinearSegments: true,
            performUnifyingNudgingPreprocessingStep: true,
            improveHyperedgeRoutesMovingAddingAndDeletingJunctions: true,
            nudgeSharedPathsWithCommonEndPoint: true,
        };
        expect<string[]>([...ROUTING_OPTION_NAMES].sort()).toEqual(Object.keys(all).sort());
    });
});
