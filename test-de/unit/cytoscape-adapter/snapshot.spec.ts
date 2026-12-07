import type { Core } from "cytoscape";
import { DEFAULT_OPTIONS } from "../../../src/cytoscape-adapter/options";
import { readModel, takeSnapshot } from "../../../src/cytoscape-adapter/snapshot";
import { createCy } from "../../test-helpers.spec";

describe("snapshot", () =>
{
    let cy: Core;

    beforeEach(() =>
    {
        // a im Compound-Knoten p, h ist ausgeblendet
        cy = createCy([
            { data: { id: "p" } },
            { data: { id: "a", parent: "p" }, position: { x: 0, y: 0 } },
            { data: { id: "b" }, position: { x: 200, y: 50 } },
            { data: { id: "h" }, position: { x: 100, y: 0 } },
            { data: { id: "ab", source: "a", target: "b" } },
            { data: { id: "pb", source: "p", target: "b" } },
            { data: { id: "pa", source: "p", target: "a" } },
            { data: { id: "hb", source: "h", target: "b" } },
        ]);
        cy.getElementById("h").style("display", "none");
    });

    afterEach(() => cy.destroy());

    describe("readModel", () =>
    {
        it("reads the visible childless nodes as obstacles, with their bounding boxes", () =>
        {
            const model = readModel(cy, DEFAULT_OPTIONS);
            // Knoten von 40 x 40. Die Bounding Box von Cytoscape legt auf jeder Seite 1 px dazu
            expect(model.nodes.filter((node) => node.obstacle !== false)).toEqual([
                { id: "a", x: 0, y: 0, width: 42, height: 42 },
                { id: "b", x: 200, y: 50, width: 42, height: 42 },
            ]);
        });

        it("adds the ends of routable edges that are no obstacles, marked obstacle: false", () =>
        {
            const compound = readModel(cy, DEFAULT_OPTIONS).nodes.find((node) => node.id === "p");
            expect(compound?.obstacle).toBeFalse();
        });

        it("skips edges to hidden nodes and between a compound node and its children", () =>
        {
            expect(readModel(cy, DEFAULT_OPTIONS).edges).toEqual([
                { id: "ab", source: "a", target: "b", width: 3 },
                { id: "pb", source: "p", target: "b", width: 3 },
            ]);
        });

        it("only routes the edges and obstacles the selectors pick", () =>
        {
            const model = readModel(cy, { ...DEFAULT_OPTIONS, edges: "#ab", obstacles: "#b" });
            expect(model.edges.map((edge) => edge.id)).toEqual(["ab"]);
            expect(model.nodes.map((node) => [node.id, node.obstacle])).toEqual([["b", undefined], ["a", false]]);
        });

        it("uses edgeWidth for the widths, 0 if it gives no number", () =>
        {
            const model = readModel(cy, { ...DEFAULT_OPTIONS, edgeWidth: (edge) => (edge.id() === "ab" ? 7 : NaN) });
            expect(model.edges.map((edge) => edge.width)).toEqual([7, 0]);
        });

        it("keeps only real side restrictions from edgeSides", () =>
        {
            const model = readModel(cy, {
                ...DEFAULT_OPTIONS,
                edgeSides: (edge) =>
                    edge.id() === "ab" ?
                        { source: ["left", "left"], target: ["top", "right", "bottom", "left"] } :
                        { source: "bottom" },
            });
            const [ab, pb] = model.edges;
            expect(ab?.sourceSides).toEqual(["left"]);
            expect(ab && "targetSides" in ab).toBeFalse(); // alle vier Seiten = keine Einschränkung
            expect(pb?.sourceSides).toEqual(["bottom"]);
        });
    });

    describe("takeSnapshot", () =>
    {
        it("records the node positions, the draft flag and the serialised model", () =>
        {
            const snapshot = takeSnapshot(cy, DEFAULT_OPTIONS, true);
            expect(snapshot.draft).toBeTrue();
            expect(snapshot.modelKey).toBe(JSON.stringify(snapshot.model));
            expect(snapshot.nodePositions.get("b")).toEqual({ x: 200, y: 50 });
            expect(snapshot.nodePositions.has("h")).toBeFalse();
        });

        it("gives the same key until something moves", () =>
        {
            const before = takeSnapshot(cy, DEFAULT_OPTIONS, false).modelKey;
            expect(takeSnapshot(cy, DEFAULT_OPTIONS, false).modelKey).toBe(before);
            cy.getElementById("b").position({ x: 210, y: 50 });
            expect(takeSnapshot(cy, DEFAULT_OPTIONS, false).modelKey).not.toBe(before);
        });
    });
});
