import { Segment } from "../../../src/postprocess/segment";
import { SegmentIndex } from "../../../src/postprocess/segment-index";

const horizontal = (edgeId: string, y: number, width = 4): Segment =>
    new Segment(edgeId, [{ x: 0, y }, { x: 100, y }], 0, "y", width);
const vertical = (edgeId: string, x: number): Segment => new Segment(edgeId, [{ x, y: 0 }, { x, y: 100 }], 0, "x", 4);

describe("SegmentIndex", () =>
{
    it("knows the widest stroke", () =>
    {
        expect(new SegmentIndex([horizontal("a", 0, 2), horizontal("b", 0, 9)]).widestStroke).toBe(9);
        expect(new SegmentIndex([]).widestStroke).toBe(0);
    });

    it("finds the segments of one axis in a range, maybe a few more, never fewer", () =>
    {
        const near = horizontal("a", 10);
        const far = horizontal("b", 500);
        const otherAxis = vertical("c", 10);
        const found = new SegmentIndex([near, far, otherAxis]).segmentsBetween("y", 0, 20);
        expect(found).toContain(near);
        expect(found).not.toContain(far);
        expect(found).not.toContain(otherAxis);
    });

    it("finds the overlapping segments of other edges only", () =>
    {
        const a = horizontal("a", 0);
        const b = horizontal("b", 3); // Striche berühren sich
        const c = horizontal("c", 4); // knapp auseinander
        const ownEdge = new Segment("a", [{ x: 0, y: 1 }, { x: 100, y: 1 }], 0, "y", 4);
        expect(new SegmentIndex([a, b, c, ownEdge]).overlapping(a)).toEqual([b]);
    });

    it("moves both points of a segment, rounded, and finds it at its new place", () =>
    {
        const a = horizontal("a", 0);
        const b = horizontal("b", 50);
        const index = new SegmentIndex([a, b]);
        expect(index.overlapping(b)).toEqual([]);
        index.move(a, 49.00004);
        expect(a.route).toEqual([{ x: 0, y: 49 }, { x: 100, y: 49 }]);
        expect(index.overlapping(b)).toEqual([a]);
        expect(index.segmentsBetween("y", -1, 1)).not.toContain(a);
    });
});
