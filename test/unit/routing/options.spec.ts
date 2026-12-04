import { DEFAULT_ROUTING_OPTIONS, resolveRoutingOptions } from "../../../src/routing/options";
import type { RoutingOptions } from "../../../src/routing/options";

const resolve = (options: Partial<RoutingOptions>): Readonly<RoutingOptions> =>
    resolveRoutingOptions(DEFAULT_ROUTING_OPTIONS, options);

describe("DEFAULT_ROUTING_OPTIONS", () =>
{
    it("is frozen, also its nested objects", () =>
    {
        expect(Object.isFrozen(DEFAULT_ROUTING_OPTIONS)).toBeTrue();
        expect(Object.isFrozen(DEFAULT_ROUTING_OPTIONS.routingParameters)).toBeTrue();
        expect(Object.isFrozen(DEFAULT_ROUTING_OPTIONS.routingOptions)).toBeTrue();
    });
});

describe("resolveRoutingOptions", () =>
{
    it("merges the options onto the defaults", () =>
    {
        const resolved = resolve({ edgeSpacing: 5 });
        expect(resolved).toEqual({ ...DEFAULT_ROUTING_OPTIONS, edgeSpacing: 5 });
        expect(Object.isFrozen(resolved)).toBeTrue();
    });

    it("copies and freezes the nested objects, so the caller's stay writable and unshared", () =>
    {
        const routingParameters = { crossingPenalty: 200 };
        const resolved = resolve({ routingParameters });
        expect(resolved.routingParameters).toEqual(routingParameters);
        expect(resolved.routingParameters).not.toBe(routingParameters);
        expect(Object.isFrozen(resolved.routingParameters)).toBeTrue();
        expect(Object.isFrozen(routingParameters)).toBeFalse();
        expect(resolve({}).routingOptions).not.toBe(DEFAULT_ROUTING_OPTIONS.routingOptions);
    });

    it("accepts 'auto' and numbers >= 0 for idealNudgingDistance", () =>
    {
        expect(resolve({ idealNudgingDistance: "auto" }).idealNudgingDistance).toBe("auto");
        expect(resolve({ idealNudgingDistance: 0 }).idealNudgingDistance).toBe(0);
    });

    it("rejects negative or non-numeric distances", () =>
    {
        expect(() => resolve({ edgeSpacing: -1 })).toThrowError(/edgeSpacing/);
        expect(() => resolve({ shapeBufferDistance: NaN })).toThrowError(/shapeBufferDistance/);
        expect(() => resolve({ idealNudgingDistance: -2 })).toThrowError(/idealNudgingDistance/);
    });

    it("rejects unknown libavoid names and values of the wrong type", () =>
    {
        const raw = (options: Record<string, unknown>): Partial<RoutingOptions> => options as Partial<RoutingOptions>;
        expect(() => resolve(raw({ routingParameters: { crossingPenalty: "high" } })))
            .toThrowError(/routing parameter "crossingPenalty" must be a number/);
        expect(() => resolve(raw({ routingParameters: { noSuchParameter: 1 } })))
            .toThrowError(/unknown routing parameter "noSuchParameter"/);
        expect(() => resolve(raw({ routingOptions: { nudgeOrthogonalSegmentsConnectedToShapes: 1 } })))
            .toThrowError(/must be a boolean/);
        expect(() => resolve(raw({ routingOptions: { noSuchOption: true } })))
            .toThrowError(/unknown routing option "noSuchOption"/);
    });
});
