import cytoscape from "cytoscape";
import type { Core } from "cytoscape";
import { segmentStyleFor } from "../../../src/cytoscape-adapter/route-style";
import type { Point } from "../../../src/shared/geometry";
import { must } from "../../test-helpers.spec";

/**
 * segmentStyleFor() gegen den eigenen Renderer von Cytoscape: Die Node-Tests prüfen es
 * nur gegen pointsDrawnBy(), das dieselbe Formel umkehrt.
 */
describe("segmentStyleFor in Cytoscape", () =>
{
    let container: HTMLDivElement;
    let cy: Core;

    beforeEach(() =>
    {
        container = document.createElement("div");
        container.style.width = "800px";
        container.style.height = "600px";
        document.body.appendChild(container);
    });

    afterEach(() =>
    {
        cy.destroy();
        container.remove();
    });

    /**
     * Gibt jeder Kante den Style ihrer Route und gibt zurück, wo Cytoscape sie zeichnet.
     *
     * @param nodes   Knoten-ID -> Position
     * @param routes  Kanten-ID -> [Quell-ID, Ziel-ID, Route]
     * @returns Kanten-ID -> die gezeichneten Punkte, vom Quell- zum Zielende
     */
    function drawn(
        nodes: Record<string, Point>,
        routes: Record<string, [source: string, target: string, route: Point[]]>,
    ): Map<string, Point[]>
    {
        cy = cytoscape({
            container,
            layout: { name: "preset" },
            elements: [
                ...Object.entries(nodes).map(([id, position]) => ({ data: { id }, position })),
                ...Object.entries(routes).map(([id, [source, target]]) => ({ data: { id, source, target } })),
            ],
            style: [{ selector: "node", style: { width: 40, height: 40, shape: "rectangle" } }],
        });
        const result = new Map<string, Point[]>();
        for (const [id, [source, target, route]] of Object.entries(routes))
        {
            const style = segmentStyleFor(route, must(nodes[source]), must(nodes[target]));
            expect(style).not.toBeNull();
            cy.getElementById(id).style(style as never);
        }
        for (const id of Object.keys(routes))
        {
            const edge = cy.getElementById(id);
            result.set(id, [edge.sourceEndpoint(), ...edge.segmentPoints(), edge.targetEndpoint()]);
        }
        return result;
    }

    function expectClose(actual: Point[] | undefined, expected: Point[], tolerance: number): void
    {
        expect(actual?.length).toBe(expected.length);
        expected.forEach((point, i) =>
        {
            expect(actual?.[i]?.x).toBeCloseTo(point.x, tolerance);
            expect(actual?.[i]?.y).toBeCloseTo(point.y, tolerance);
        });
    }

    it("draws the route, also for an edge whose source id sorts after its target and for opposite edges", () =>
    {
        // Cytoscape bündelt Kanten zwischen denselben Knoten und berechnet sie in einer Richtung
        const routes: Record<string, [string, string, Point[]]> = {
            az: ["a", "z", [{ x: 20, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 100 }, { x: 280, y: 100 }]],
            za: ["z", "a", [{ x: 280, y: 110 }, { x: 140, y: 110 }, { x: 140, y: 10 }, { x: 20, y: 10 }]],
            za2: ["z", "a", [{ x: 300, y: 120 }, { x: 300, y: 200 }, { x: 0, y: 200 }, { x: 0, y: 20 }]],
        };
        const result = drawn({ a: { x: 0, y: 0 }, z: { x: 300, y: 100 } }, routes);
        for (const [id, [, , route]] of Object.entries(routes))
        {
            expectClose(result.get(id), route, 2);
        }
    });

    it("draws long edges exactly", () =>
    {
        const route = [{ x: 20, y: 0 }, { x: 3000.3, y: 0 }, { x: 3000.3, y: 2000 }, { x: 5980, y: 2000 }];
        const result = drawn({ a: { x: 0, y: 0 }, b: { x: 6000, y: 2000 } }, { ab: ["a", "b", route] });
        expectClose(result.get("ab"), route, 2);
    });
});
