import { DEFAULT_OPTIONS, resolveOptions } from "../../../src/cytoscape-adapter/options";
import type { LibavoidOptions } from "../../../src/cytoscape-adapter/options";

/** Optionen, wie eine Anwendung ohne Typen sie übergeben könnte. */
const untyped = (options: Record<string, unknown>): Partial<LibavoidOptions> => options as Partial<LibavoidOptions>;

describe("resolveOptions", () =>
{
    it("returns the defaults, frozen, for no options", () =>
    {
        const resolved = resolveOptions({});
        expect(resolved).toEqual(DEFAULT_OPTIONS);
        expect(Object.isFrozen(resolved)).toBeTrue();
        expect(Object.isFrozen(DEFAULT_OPTIONS)).toBeTrue();
    });

    it("keeps the given values", () =>
    {
        const edgeSides = (): { source: "left"; } => ({ source: "left" });
        const resolved = resolveOptions({ cornerRadius: 6, dragRouteInterval: 0, labelPosition: "longest-segment", edgeSides });
        expect(resolved.cornerRadius).toBe(6);
        expect(resolved.dragRouteInterval).toBe(0);
        expect(resolved.labelPosition).toBe("longest-segment");
        expect(resolved.edgeSides).toBe(edgeSides);
    });

    it("rejects negative times and radii", () =>
    {
        expect(() => resolveOptions({ cornerRadius: -1 })).toThrowError(/cornerRadius/);
        expect(() => resolveOptions({ dragRouteDelay: -1 })).toThrowError(/dragRouteDelay/);
        expect(() => resolveOptions({ dragRouteInterval: -1 })).toThrowError(/dragRouteInterval/);
    });

    it("rejects an unknown labelPosition", () =>
    {
        expect(() => resolveOptions(untyped({ labelPosition: "start" }))).toThrowError(/labelPosition must be one of/);
    });

    it("rejects selectors and callbacks of the wrong type", () =>
    {
        expect(() => resolveOptions(untyped({ edges: 1 }))).toThrowError(/edges must be a selector string/);
        expect(() => resolveOptions(untyped({ obstacles: null }))).toThrowError(/obstacles must be a selector string/);
        expect(() => resolveOptions(untyped({ edgeWidth: 3 }))).toThrowError(/edgeWidth must be a function/);
        expect(() => resolveOptions(untyped({ edgeSides: "left" }))).toThrowError(/edgeSides must be a function/);
    });

    it("checks the routing options too", () =>
    {
        expect(() => resolveOptions({ edgeSpacing: -1 })).toThrowError(/edgeSpacing/);
    });
});
