import { extentOf, halfSize, isSide, otherAxis, sideCentre, sideFacing, SIDES } from "../../../src/shared/geometry";
import type { Rect } from "../../../src/shared/geometry";

// 100 x 40, zentriert auf (10, 20): x -40..60, y 0..40
const rect: Rect = { x: 10, y: 20, width: 100, height: 40 };

describe("isSide", () =>
{
    it("accepts the four sides", () =>
    {
        for (const side of SIDES)
        {
            expect(isSide(side)).withContext(side).toBeTrue();
        }
    });

    it("rejects anything else", () =>
    {
        for (const value of ["Top", "middle", "", undefined, null, 0, {}])
        {
            expect(isSide(value)).withContext(String(value)).toBeFalse();
        }
    });
});

describe("otherAxis", () =>
{
    it("swaps x and y", () =>
    {
        expect(otherAxis("x")).toBe("y");
        expect(otherAxis("y")).toBe("x");
    });
});

describe("halfSize", () =>
{
    it("is half the width on x and half the height on y", () =>
    {
        expect(halfSize(rect, "x")).toBe(50);
        expect(halfSize(rect, "y")).toBe(20);
    });
});

describe("extentOf", () =>
{
    it("spans the rectangle around its centre", () =>
    {
        expect(extentOf(rect, "x")).toEqual([-40, 60]);
        expect(extentOf(rect, "y")).toEqual([0, 40]);
    });

    it("widens by a margin and narrows by a negative one", () =>
    {
        expect(extentOf(rect, "x", 5)).toEqual([-45, 65]);
        expect(extentOf(rect, "y", -5)).toEqual([5, 35]);
    });
});

describe("sideCentre", () =>
{
    it("is the middle of each side", () =>
    {
        expect(sideCentre(rect, "top")).toEqual({ x: 10, y: 0 });
        expect(sideCentre(rect, "right")).toEqual({ x: 60, y: 20 });
        expect(sideCentre(rect, "bottom")).toEqual({ x: 10, y: 40 });
        expect(sideCentre(rect, "left")).toEqual({ x: -40, y: 20 });
    });
});

describe("sideFacing", () =>
{
    it("picks the side towards a point straight off each side", () =>
    {
        expect(sideFacing(rect, { x: 10, y: -500 })).toBe("top");
        expect(sideFacing(rect, { x: 500, y: 20 })).toBe("right");
        expect(sideFacing(rect, { x: 10, y: 500 })).toBe("bottom");
        expect(sideFacing(rect, { x: -500, y: 20 })).toBe("left");
    });

    it("measures relative to the size: a wide node faces a diagonal point with its long side", () =>
    {
        // 60 px nach rechts = 1,2 halbe Breiten, 30 px nach unten = 1,5 halbe Höhen
        expect(sideFacing(rect, { x: 70, y: 50 })).toBe("bottom");
    });

    it("only picks allowed sides", () =>
    {
        expect(sideFacing(rect, { x: 500, y: 20 }, ["top", "bottom"])).toBe("top");
        expect(sideFacing(rect, { x: 500, y: 30 }, ["top", "bottom"])).toBe("bottom");
        expect(sideFacing(rect, { x: 500, y: 20 }, ["left"])).toBe("left");
    });

    it("does not divide by zero for a node without size", () =>
    {
        expect(sideFacing({ x: 0, y: 0, width: 0, height: 0 }, { x: 5, y: 1 })).toBe("right");
    });
});
