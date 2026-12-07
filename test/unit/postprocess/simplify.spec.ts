import { roundCoordinate, simplify } from "../../../src/postprocess/simplify";
import { at } from "../../test-helpers.spec";

describe("roundCoordinate", () =>
{
    it("rounds to three decimals", () =>
    {
        expect(roundCoordinate(1.23449)).toBe(1.234);
        expect(roundCoordinate(1.2345)).toBe(1.235);
        expect(roundCoordinate(0.0004)).toBe(0);
        expect(roundCoordinate(7)).toBe(7);
    });
});

describe("simplify", () =>
{
    it("keeps the corners of an orthogonal route", () =>
    {
        const route = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
        expect(simplify(route)).toEqual(route);
    });

    it("drops repeated points and points in the middle of a straight run", () =>
    {
        const route = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
        expect(simplify(route)).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]);
    });

    it("treats points that differ by rounding noise as equal", () =>
    {
        const route = [{ x: 0, y: 0 }, { x: 4.99999, y: 0.00001 }, { x: 10, y: 0 }];
        expect(simplify(route)).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }]);
    });

    it("keeps a turn back on the same line", () =>
    {
        const route = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }];
        expect(simplify(route)).toEqual(route);
    });

    it("leaves its input alone and returns new points", () =>
    {
        const route = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }];
        const result = simplify(route);
        expect(route.length).toBe(3);
        expect(result[0]).not.toBe(at(route, 0));
    });

    it("handles empty and single-point routes", () =>
    {
        expect(simplify([])).toEqual([]);
        expect(simplify([{ x: 1, y: 2 }])).toEqual([{ x: 1, y: 2 }]);
    });
});
