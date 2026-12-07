import { measureRoutes } from "../../../src/postprocess/route-quality";
import type { Point } from "../../../src/shared/geometry";
import type { GraphModel } from "../../../src/shared/graph";

const model: GraphModel = {
    nodes: [],
    edges: [
        { id: "h1", source: "x", target: "y", width: 4 },
        { id: "h2", source: "x", target: "y", width: 4 },
        { id: "v", source: "x", target: "y", width: 4 },
    ],
};

describe("measureRoutes", () =>
{
    it("adds up the length of all routes", () =>
    {
        const routes = new Map<string, Point[]>([["h1", [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }]]]);
        expect(measureRoutes(routes, model)).toEqual({ overlapLength: 0, crossings: 0, length: 150 });
    });

    it("counts each overlapping pair once", () =>
    {
        const routes = new Map<string, Point[]>([
            ["h1", [{ x: 0, y: 0 }, { x: 100, y: 0 }]],
            ["h2", [{ x: 40, y: 2 }, { x: 200, y: 2 }]],
        ]);
        expect(measureRoutes(routes, model).overlapLength).toBe(60);
    });

    it("counts crossings in an X, not touching ends", () =>
    {
        const routes = new Map<string, Point[]>([
            ["h1", [{ x: 0, y: 0 }, { x: 100, y: 0 }]],
            ["h2", [{ x: 0, y: 50 }, { x: 100, y: 50 }]],
            ["v", [{ x: 50, y: -10 }, { x: 50, y: 50 }]], // kreuzt h1, endet auf h2
        ]);
        expect(measureRoutes(routes, model).crossings).toBe(1);
    });

    it("leaves the routes it measures alone", () =>
    {
        const h1 = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
        const before = structuredClone(h1);
        measureRoutes(new Map([["h1", h1]]), model);
        expect(h1).toEqual(before);
    });
});
