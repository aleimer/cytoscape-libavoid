import { separateOverlaps } from "../../../src/postprocess/overlap-separator";
import { RouteGeometry } from "../../../src/postprocess/route-geometry";
import { measureRoutes } from "../../../src/postprocess/route-quality";
import type { Point } from "../../../src/shared/geometry";
import type { GraphModel } from "../../../src/shared/graph";
import { at, get } from "../../test-helpers.spec";

/** a und b, 40 x 40, an gegenüberliegenden Ecken, mit drei 6 px breiten Kanten von a nach b. */
const model: GraphModel = {
    nodes: [
        { id: "a", x: 0, y: 5, width: 40, height: 40 },
        { id: "b", x: 300, y: 195, width: 40, height: 40 },
    ],
    edges: ["e1", "e2", "e3"].map((id) => ({ id, source: "a", target: "b", width: 6 })),
};

/** Von der rechten Seite von a bei y zur linken Seite von b, abwärts bei x. */
const zRoute = (y: number, x: number = 150): Point[] => [{ x: 20, y }, { x, y }, { x, y: 200 - y }, { x: 280, y: 200 - y }];

/** separateOverlaps() mit 2 px Abstand auf einer Geometrie dieser Routen. */
function separated(routes: Map<string, Point[]>, graph: GraphModel = model): Map<string, Point[]>
{
    const geometry = new RouteGeometry(routes, graph);
    separateOverlaps(geometry, 2);
    return geometry.routes;
}

/** Das x des senkrechten mittleren Segments jeder Route. */
const middleXs = (routes: Map<string, Point[]>): number[] => [...routes.values()].map((route) => at(route, 1).x);

describe("separateOverlaps", () =>
{
    it("spreads stacked segments apart by their strokes and the spacing", () =>
    {
        const result = separated(new Map([["e1", zRoute(0)], ["e2", zRoute(10)]]));
        const [x1 = 0, x2 = 0] = middleXs(result);
        expect(Math.abs(x1 - x2)).toBeGreaterThanOrEqual(6 + 2 - 1e-9);
        expect(measureRoutes(result, model).overlapLength).toBe(0);
    });

    it("keeps the routes orthogonal and their ends where they were", () =>
    {
        const routes = new Map([["e1", zRoute(0)], ["e2", zRoute(10)]]);
        const result = separated(routes);
        for (const [id, route] of result)
        {
            expect(at(route, 0)).toEqual(at(get(routes, id), 0));
            expect(at(route, -1)).toEqual(at(get(routes, id), -1));
            for (let i = 1; i < route.length; i++)
            {
                const [a, b] = [at(route, i - 1), at(route, i)];
                expect(a.x === b.x || a.y === b.y).withContext(JSON.stringify(route)).toBeTrue();
            }
        }
    });

    it("leaves segments alone that do not overlap", () =>
    {
        const routes = new Map([["e1", zRoute(0)], ["e2", zRoute(10, 100)]]);
        expect(separated(routes)).toEqual(routes);
    });

    it("squeezes into a narrow gap without entering the nodes beside it", () =>
    {
        const narrow: GraphModel = {
            ...model,
            nodes: [
                ...model.nodes,
                { id: "left", x: 130, y: 100, width: 20, height: 60 }, // rechter Rand bei 140
                { id: "right", x: 170, y: 100, width: 20, height: 60 }, // linker Rand bei 160
            ],
        };
        const result = separated(new Map([["e1", zRoute(0)], ["e2", zRoute(5)], ["e3", zRoute(10)]]), narrow);
        const xs = middleXs(result);
        expect(new Set(xs).size).toBe(3);
        for (const x of xs)
        {
            expect(x - 3).toBeGreaterThanOrEqual(140);
            expect(x + 3).toBeLessThanOrEqual(160);
        }
    });

    it("fans end segments out along the node side they share", () =>
    {
        const result = separated(new Map([["e1", zRoute(5)], ["e2", zRoute(5)]]));
        const [y1 = 0, y2 = 0] = [...result.values()].map((route) => at(route, 0).y);
        expect(Math.abs(y1 - y2)).toBeGreaterThanOrEqual(6 + 2 - 1e-9);
        for (const route of result.values())
        {
            expect(at(route, 0).x).toBe(20); // noch auf der rechten Seite von a
            expect(at(route, 0).y - 3).toBeGreaterThanOrEqual(-15);
            expect(at(route, 0).y + 3).toBeLessThanOrEqual(25);
        }
    });
});
