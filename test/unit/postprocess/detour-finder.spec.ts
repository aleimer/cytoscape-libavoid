import { findDetours } from "../../../src/postprocess/detour-finder";
import type { DetourOptions } from "../../../src/postprocess/detour-finder";
import { RouteGeometry } from "../../../src/postprocess/route-geometry";
import type { Point } from "../../../src/shared/geometry";
import type { GraphModel, GraphNode } from "../../../src/shared/graph";
import { get } from "../../test-helpers.spec";

/** a and b, 40 x 40, at opposite corners. */
const ENDS: GraphNode[] = [
    { id: "a", x: 0, y: 5, width: 40, height: 40 },
    { id: "b", x: 300, y: 195, width: 40, height: 40 },
];

/** Two nodes with a 20 px gap between them at x = 140..160, y = 70..130. */
const NARROW_GAP: GraphNode[] = [
    { id: "left", x: 130, y: 100, width: 20, height: 60 },
    { id: "right", x: 170, y: 100, width: 20, height: 60 },
];

/** Three 6 px edges from a to b, among these nodes. */
const modelWith = (nodes: GraphNode[]): GraphModel => ({
    nodes: [...ENDS, ...nodes],
    edges: ["e1", "e2", "e3"].map((id) => ({ id, source: "a", target: "b", width: 6 })),
});

/** From the right side of a at y to the left side of b, down at x = 150. Larger y = shorter. */
const zRoute = (y: number): Point[] => [{ x: 20, y }, { x: 150, y }, { x: 150, y: 200 - y }, { x: 280, y: 200 - y }];

/** All three edges down through x = 150. */
const STACKED: Map<string, Point[]> = new Map([["e1", zRoute(0)], ["e2", zRoute(5)], ["e3", zRoute(10)]]);

/** libavoid's clearance and the plugin's spacing, at most 10 detours. */
const OPTIONS: DetourOptions = { spacing: 2, clearance: 12, maxDetours: 10 };

describe("findDetours", () =>
{
    it("sends the edges that do not fit through a crowded gap to the nearest wide one", () =>
    {
        const detours = findDetours(new RouteGeometry(STACKED, modelWith(NARROW_GAP)), OPTIONS);
        // the gap fits one 6 px stroke: the shortest edge stays
        expect([...detours.keys()].sort()).toEqual(["e1", "e2"]);
        for (const point of detours.values())
        {
            expect(point.x).toBeLessThan(140 - 12); // in the gap between a and the left node
            expect(point.x).toBeGreaterThan(20 + 12);
            expect(point.y).toBe(100); // the centre of the vertical segment
        }
        expect(get(detours, "e1").x).not.toBe(get(detours, "e2").x); // lined up, not on top of each other
    });

    it("detours the longest edges first, at most maxDetours", () =>
    {
        const detours = findDetours(new RouteGeometry(STACKED, modelWith(NARROW_GAP)), { ...OPTIONS, maxDetours: 1 });
        expect([...detours.keys()]).toEqual(["e1"]);
    });

    it("finds no detours where the edges fit", () =>
    {
        expect(findDetours(new RouteGeometry(STACKED, modelWith([])), OPTIONS).size).toBe(0);
    });

    it("does not change the routes", () =>
    {
        const geometry = new RouteGeometry(STACKED, modelWith(NARROW_GAP));
        const before = JSON.stringify([...geometry.routes]);
        findDetours(geometry, OPTIONS);
        expect(JSON.stringify([...geometry.routes])).toBe(before);
    });
});
