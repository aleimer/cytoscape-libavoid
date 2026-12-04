import { isObstacle, nodesById, routableEdges } from "../../../src/shared/graph";
import type { GraphModel, GraphNode } from "../../../src/shared/graph";

const node = (id: string, obstacle?: boolean): GraphNode => ({ id, x: 0, y: 0, width: 10, height: 10, obstacle });

describe("isObstacle", () =>
{
    it("treats nodes as obstacles unless they are marked obstacle: false", () =>
    {
        expect(isObstacle(node("a"))).toBeTrue();
        expect(isObstacle(node("a", true))).toBeTrue();
        expect(isObstacle(node("a", false))).toBeFalse();
    });
});

describe("nodesById", () =>
{
    it("maps every node by its id", () =>
    {
        const a = node("a");
        const b = node("b");
        const byId = nodesById({ nodes: [a, b], edges: [] });
        expect(byId.size).toBe(2);
        expect(byId.get("a")).toBe(a);
        expect(byId.get("b")).toBe(b);
    });
});

describe("routableEdges", () =>
{
    it("drops self-loops and edges to missing nodes, and keeps the order of the rest", () =>
    {
        const model: GraphModel = {
            nodes: [node("a"), node("b"), node("c", false)],
            edges: [
                { id: "ab", source: "a", target: "b" },
                { id: "aa", source: "a", target: "a" },
                { id: "ax", source: "a", target: "missing" },
                { id: "xb", source: "missing", target: "b" },
                { id: "cb", source: "c", target: "b" },
            ],
        };
        expect(routableEdges(model).map((edge) => edge.id)).toEqual(["ab", "cb"]);
    });
});
