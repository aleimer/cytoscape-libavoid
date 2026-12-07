import { NODE_MARGIN, Segment } from "../../../src/postprocess/segment";
import type { Point } from "../../../src/shared/geometry";
import type { GraphModel } from "../../../src/shared/graph";
import { at } from "../../test-helpers.spec";

/** Eine Route als neues Array von Punkten, aus x/y-Paaren. */
function route(...xy: number[]): Point[]
{
    const points: Point[] = [];
    for (let i = 0; i < xy.length; i += 2)
    {
        points.push({ x: at(xy, i), y: at(xy, i + 1) });
    }
    return points;
}

// a bei (0, 0) und b bei (200, 100), beide 40 x 40
const model: GraphModel = {
    nodes: [
        { id: "a", x: 0, y: 0, width: 40, height: 40 },
        { id: "b", x: 200, y: 100, width: 40, height: 40 },
    ],
    edges: [{ id: "ab", source: "a", target: "b", width: 4 }],
};
/** a -> rechts -> runter -> rechts -> b, beginnt und endet auf den Rändern der Knoten. */
const zigzag = (): Point[] => route(20, 0, 100, 0, 100, 100, 180, 100);

describe("Segment", () =>
{
    describe("geometry", () =>
    {
        it("puts a vertical segment on x with a span on y, in either direction", () =>
        {
            const segment = new Segment("e", route(5, 30, 5, 10), 0, "x", 2);
            expect(segment.position).toBe(5);
            expect(segment.span).toEqual([10, 30]);
            expect(segment.length).toBe(20);
        });

        it("puts a horizontal segment on y with a span on x", () =>
        {
            const segment = new Segment("e", route(0, 0, 0, 7, 40, 7), 1, "y", 2);
            expect(segment.position).toBe(7);
            expect(segment.span).toEqual([0, 40]);
        });
    });

    describe("splitRoutes", () =>
    {
        it("splits a route into its segments, with the ends on the end nodes", () =>
        {
            const ab = zigzag();
            const segments = Segment.splitRoutes(new Map([["ab", ab]]), model);
            expect(segments.map((s) => [s.startIndex, s.positionAxis])).toEqual([[0, "y"], [1, "x"], [2, "y"]]);
            expect(segments.every((s) => s.route === ab && s.width === 4 && s.movable)).toBeTrue();
            expect(at(segments, 0).ends.map((end) => [end.node.id, end.pointIndex])).toEqual([["a", 0]]);
            expect(at(segments, 1).ends).toEqual([]);
            expect(at(segments, 2).ends.map((end) => [end.node.id, end.pointIndex])).toEqual([["b", 3]]);
        });

        it("gives a single segment both ends", () =>
        {
            const level: GraphModel = { ...model, nodes: [at(model.nodes, 0), { ...at(model.nodes, 1), y: 0 }] };
            const segment = at(Segment.splitRoutes(new Map([["ab", route(20, 0, 180, 0)]]), level), 0);
            expect(segment.ends.map((end) => end.node.id)).toEqual(["a", "b"]);
        });

        it("skips diagonal segments", () =>
        {
            const segments = Segment.splitRoutes(new Map([["ab", route(20, 0, 100, 50, 100, 100, 180, 100)]]), model);
            expect(segments.map((s) => s.startIndex)).toEqual([1, 2]);
        });

        it("pins the end segments of an unknown edge, with width 0", () =>
        {
            const segments = Segment.splitRoutes(new Map([["other", route(20, 0, 100, 0, 100, 100)]]), model);
            expect(segments.map((s) => [s.movable, s.width])).toEqual([[false, 0], [false, 0]]);
        });

        it("pins an end segment whose end is not on a node side", () =>
        {
            // beginnt in der Mitte von a statt an seinem Rand
            const first = at(Segment.splitRoutes(new Map([["ab", route(0, 0, 100, 0, 100, 100, 180, 100)]]), model), 0);
            expect(first.movable).toBeFalse();
        });
    });

    describe("sideInterval", () =>
    {
        it("is the node side minus half the stroke and the margin", () =>
        {
            const first = at(Segment.splitRoutes(new Map([["ab", zigzag()]]), model), 0);
            const reach = 20 - 2 - NODE_MARGIN; // halbe Seite - halber Strich - Abstand
            expect(first.sideInterval(at(first.ends, 0))).toEqual([-reach, reach]);
        });

        it("is undefined when the stroke is wider than the side", () =>
        {
            const wide: GraphModel = { ...model, edges: [{ ...at(model.edges, 0), width: 50 }] };
            const first = at(Segment.splitRoutes(new Map([["ab", zigzag()]]), wide), 0);
            expect(first.sideInterval(at(first.ends, 0))).toBeUndefined();
            expect(first.movable).toBeFalse();
        });
    });

    describe("overlapLength", () =>
    {
        const horizontal = (edgeId: string, y: number, x1: number, x2: number): Segment =>
            new Segment(edgeId, route(x1, y, x2, y), 0, "y", 4);

        it("is the shared length of parallel strokes that touch", () =>
        {
            expect(horizontal("a", 0, 0, 100).overlapLength(horizontal("b", 3, 40, 200))).toBe(60);
        });

        it("is 0 once the strokes are half their widths apart", () =>
        {
            expect(horizontal("a", 0, 0, 100).overlapLength(horizontal("b", 4, 0, 100))).toBe(0);
        });

        it("is 0 for the same edge, perpendicular segments and ends that only touch", () =>
        {
            const vertical = new Segment("b", route(50, -10, 50, 10), 0, "x", 4);
            expect(horizontal("a", 0, 0, 100).overlapLength(horizontal("a", 0, 0, 100))).toBe(0);
            expect(horizontal("a", 0, 0, 100).overlapLength(vertical)).toBe(0);
            expect(horizontal("a", 0, 0, 100).overlapLength(horizontal("b", 0, 99.5, 200))).toBe(0);
        });
    });

    describe("crosses", () =>
    {
        const horizontal = new Segment("a", route(0, 0, 100, 0), 0, "y", 2);

        it("is true for a perpendicular segment of another edge crossing in an X", () =>
        {
            expect(horizontal.crosses(new Segment("b", route(50, -10, 50, 10), 0, "x", 2))).toBeTrue();
        });

        it("is false for touching ends, the same edge and parallel segments", () =>
        {
            expect(horizontal.crosses(new Segment("b", route(50, 0, 50, 10), 0, "x", 2))).toBeFalse();
            expect(horizontal.crosses(new Segment("b", route(100, -10, 100, 10), 0, "x", 2))).toBeFalse();
            expect(horizontal.crosses(new Segment("a", route(50, -10, 50, 10), 0, "x", 2))).toBeFalse();
            expect(horizontal.crosses(new Segment("b", route(0, 0, 100, 0), 0, "y", 2))).toBeFalse();
        });
    });
});
