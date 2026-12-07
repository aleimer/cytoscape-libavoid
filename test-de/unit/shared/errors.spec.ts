import { checkNonNegative, checkOneOf, defined, itemAt, pluginError, pluginMessage } from "../../../src/shared/errors";

describe("pluginMessage / pluginError", () =>
{
    it("prefix the message with the plugin name once", () =>
    {
        expect(pluginMessage("boom")).toBe("cytoscape-libavoid: boom");
        expect(pluginMessage(pluginMessage("boom"))).toBe("cytoscape-libavoid: boom");
        const error = pluginError("boom");
        expect(error).toBeInstanceOf(Error);
        expect(error.message).toBe("cytoscape-libavoid: boom");
    });
});

describe("checkNonNegative", () =>
{
    it("accepts finite numbers >= 0", () =>
    {
        for (const value of [0, 1, 0.5, 1e9])
        {
            expect(() => checkNonNegative("x", value)).not.toThrow();
        }
    });

    it("rejects negative, infinite, NaN and non-numbers, naming the option", () =>
    {
        for (const value of [-1, -0.001, Infinity, NaN, "1", undefined, null])
        {
            expect(() => checkNonNegative("gap", value))
                .withContext(String(value))
                .toThrowError(/option gap must be a number >= 0/);
        }
    });
});

describe("checkOneOf", () =>
{
    it("accepts the allowed values and lists them otherwise", () =>
    {
        expect(() => checkOneOf("pos", "a", ["a", "b"])).not.toThrow();
        expect(() => checkOneOf("pos", "c", ["a", "b"])).toThrowError(/option pos must be one of "a", "b"/);
    });
});

describe("itemAt", () =>
{
    it("returns the item, also falsy ones", () =>
    {
        expect(itemAt([1, 0, 3], 1)).toBe(0);
        expect(itemAt(["", "x"], 0)).toBe("");
    });

    it("throws for an index out of range", () =>
    {
        expect(() => itemAt([1, 2], 2)).toThrowError(/internal error: no item 2 of 2/);
        expect(() => itemAt([1, 2], -1)).toThrowError(/internal error/);
    });
});

describe("defined", () =>
{
    it("passes values through, also null and 0", () =>
    {
        expect(defined(0, "x")).toBe(0);
        expect(defined(null, "x")).toBeNull();
    });

    it("throws for undefined, naming what is missing", () =>
    {
        expect(() => defined(undefined, "node a")).toThrowError(/internal error: node a is missing/);
    });
});
