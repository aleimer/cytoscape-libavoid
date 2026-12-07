import { RouteGeometry } from "../../../src/postprocess/route-geometry";
import type { Segment } from "../../../src/postprocess/segment";
import type { Point } from "../../../src/shared/geometry";
import type { GraphModel } from "../../../src/shared/graph";
import { at, get } from "../../test-helpers.spec";

/** a and b, 40 x 40, at opposite corners, with two 6 px edges from a to b. */
const model: GraphModel = {
    nodes: [
        { id: "a", x: 0, y: 5, width: 40, height: 40 },
        { id: "b", x: 300, y: 195, width: 40, height: 40 },
    ],
    edges: [
        { id: "e1", source: "a", target: "b", width: 6 },
        { id: "e2", source: "a", target: "b", width: 6 },
    ],
};

/** From the right side of a at y to the left side of b at 190 + y, down at x. */
const zRoute = (x: number, y: number = 5): Point[] => [{ x: 20, y }, { x, y }, { x, y: 190 + y }, { x: 280, y: 190 + y }];

/** The vertical middle segment of an edge's route. */
const middleOf = (geometry: RouteGeometry, edgeId: string): Segment =>
    at(geometry.segments.filter((segment) => segment.edgeId === edgeId && segment.startIndex === 1), 0);

describe("RouteGeometry", () =>
{
    it("works on a copy of the routes", () =>
    {
        const routes = new Map([["e1", zRoute(150)]]);
        const geometry = new RouteGeometry(routes, model);
        geometry.move(middleOf(geometry, "e1"), 100);
        expect(at(get(geometry.routes, "e1"), 1).x).toBe(100);
        expect(at(get(routes, "e1"), 1).x).toBe(150);
    });

    it("splits every route into its segments", () =>
    {
        const geometry = new RouteGeometry(new Map([["e1", zRoute(150)], ["e2", zRoute(100)]]), model);
        expect(geometry.segments.length).toBe(6);
        expect(middleOf(geometry, "e1").positionAxis).toBe("x");
    });

    it("finds the segments of other edges a segment overlaps, and their overlap length", () =>
    {
        const geometry = new RouteGeometry(new Map([["e1", zRoute(150)], ["e2", zRoute(152, 15)]]), model);
        const e1 = middleOf(geometry, "e1");
        expect(geometry.overlapping(e1)).toEqual([middleOf(geometry, "e2")]);
        // 15..195 overlaps, counted once for each of the two segments. The horizontal ones are 10 px apart
        expect(geometry.overlapLengthOf([e1, middleOf(geometry, "e2")])).toBe(2 * 180);
        expect(geometry.overlappingBundles()).toEqual([jasmine.arrayWithExactContents([e1, middleOf(geometry, "e2")])]);
    });

    it("finds no bundles where nothing overlaps", () =>
    {
        const geometry = new RouteGeometry(new Map([["e1", zRoute(150)], ["e2", zRoute(100, 15)]]), model);
        expect(geometry.overlappingBundles()).toEqual([]);
    });

    it("adds the neighbouring segments of the same route", () =>
    {
        const geometry = new RouteGeometry(new Map([["e1", zRoute(150)], ["e2", zRoute(100)]]), model);
        const affected = geometry.withRouteNeighbours([middleOf(geometry, "e1")]);
        expect([...affected].map((segment) => `${segment.edgeId}:${segment.startIndex}`).sort()).toEqual([
            "e1:0",
            "e1:1",
            "e1:2",
        ]);
    });

    it("moves a segment by stretching its neighbours and keeps the index up to date", () =>
    {
        const geometry = new RouteGeometry(new Map([["e1", zRoute(150)], ["e2", zRoute(100, 15)]]), model);
        const e1 = middleOf(geometry, "e1");
        geometry.move(e1, 100);
        expect(get(geometry.routes, "e1")).toEqual(zRoute(100));
        expect(geometry.overlapping(e1)).toEqual([middleOf(geometry, "e2")]);
        expect(geometry.segmentsBetween("x", 99, 101)).toContain(e1);
    });

    it("finds the obstacles beside a segment, not the ones marked as no obstacle", () =>
    {
        const withNodes: GraphModel = {
            ...model,
            nodes: [
                ...model.nodes,
                { id: "beside", x: 200, y: 100, width: 20, height: 20 },
                { id: "below", x: 200, y: 400, width: 20, height: 20 },
                { id: "group", x: 150, y: 100, width: 400, height: 400, obstacle: false },
            ],
        };
        const geometry = new RouteGeometry(new Map([["e1", zRoute(150)]]), withNodes);
        expect(geometry.obstaclesBeside(middleOf(geometry, "e1"), 0).map((node) => node.id).sort()).toEqual([
            "a",
            "b",
            "beside",
        ]);
    });

    it("limits where a segment may go by its neighbours and the nodes beside it", () =>
    {
        const geometry = new RouteGeometry(new Map([["e1", zRoute(150)]]), model);
        // a reaches to x = 20 and b from x = 280, plus half the stroke and the 2 px margin
        expect(geometry.freeInterval(middleOf(geometry, "e1"))).toEqual([25, 275]);
    });

    it("keeps an end segment on the side of its node", () =>
    {
        const geometry = new RouteGeometry(new Map([["e1", zRoute(150)]]), model);
        const [low, high] = geometry.freeInterval(at(geometry.segments, 0));
        // the right side of a runs from y = -15 to 25
        expect(low).toBeGreaterThanOrEqual(-15);
        expect(high).toBeLessThanOrEqual(25);
        expect(low).toBeLessThan(5);
        expect(high).toBeGreaterThan(5);
    });

    it("does not move a segment between two collinear neighbours", () =>
    {
        // the neighbours at x = 150 on both ends: any move would reverse one
        const route = [{ x: 20, y: 5 }, { x: 150, y: 5 }, { x: 150, y: 100 }, { x: 150, y: 195 }, { x: 280, y: 195 }];
        const geometry = new RouteGeometry(new Map([["e1", route]]), model);
        const middle = at(geometry.segments.filter((segment) => segment.startIndex === 1), 0);
        expect(geometry.freeInterval(middle)).toEqual([middle.position, middle.position]);
    });
});
