import type { RoutingOptionEnum, RoutingParameterEnum } from "libavoid-js";
import { ROUTING_OPTION_NAMES, ROUTING_PARAMETER_NAMES } from "../../../src/libavoid/api";
import type { RoutingOptionName, RoutingParameterName } from "../../../src/libavoid/api";

/** Kompiliert nur, wenn A und B dieselbe Vereinigung von Namen sind. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** Von der Typprüfung (`npm run typecheck`) geprüft: die Namen sind die der Enums von libavoid-js. */
const PARAMETERS_MATCH: Same<RoutingParameterName, keyof RoutingParameterEnum> = true;
/** Siehe {@link PARAMETERS_MATCH}. */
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
