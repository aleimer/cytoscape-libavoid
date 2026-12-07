import { findDetours } from "../../../src/postprocess/detour-finder";
import type { DetourOptions } from "../../../src/postprocess/detour-finder";
import { RouteGeometry } from "../../../src/postprocess/route-geometry";
import type { Point } from "../../../src/shared/geometry";
import type { GraphModel, GraphNode } from "../../../src/shared/graph";
import { get } from "../../test-helpers.spec";

/** a und b, 40 x 40, an gegenüberliegenden Ecken. */
const ENDS: GraphNode[] = [
    { id: "a", x: 0, y: 5, width: 40, height: 40 },
    { id: "b", x: 300, y: 195, width: 40, height: 40 },
];

/** Zwei Knoten mit einer 20 px breiten Lücke dazwischen bei x = 140..160, y = 70..130. */
const NARROW_GAP: GraphNode[] = [
    { id: "left", x: 130, y: 100, width: 20, height: 60 },
    { id: "right", x: 170, y: 100, width: 20, height: 60 },
];

/** Drei 6 px breite Kanten von a nach b, zwischen diesen Knoten. */
const modelWith = (nodes: GraphNode[]): GraphModel => ({
    nodes: [...ENDS, ...nodes],
    edges: ["e1", "e2", "e3"].map((id) => ({ id, source: "a", target: "b", width: 6 })),
});

/** Von der rechten Seite von a bei y zur linken Seite von b, abwärts bei x = 150. Größeres y = kürzer. */
const zRoute = (y: number): Point[] => [{ x: 20, y }, { x: 150, y }, { x: 150, y: 200 - y }, { x: 280, y: 200 - y }];

/** Alle drei Kanten abwärts durch x = 150. */
const STACKED: Map<string, Point[]> = new Map([["e1", zRoute(0)], ["e2", zRoute(5)], ["e3", zRoute(10)]]);

/** Der Abstand von libavoid zu den Knoten und der Kantenabstand des Plugins, höchstens 10 Umwege. */
const OPTIONS: DetourOptions = { spacing: 2, clearance: 12, maxDetours: 10 };

describe("findDetours", () =>
{
    it("sends the edges that do not fit through a crowded gap to the nearest wide one", () =>
    {
        const detours = findDetours(new RouteGeometry(STACKED, modelWith(NARROW_GAP)), OPTIONS);
        // die Lücke fasst einen 6 px breiten Strich: die kürzeste Kante bleibt
        expect([...detours.keys()].sort()).toEqual(["e1", "e2"]);
        for (const point of detours.values())
        {
            expect(point.x).toBeLessThan(140 - 12); // in der Lücke zwischen a und dem linken Knoten
            expect(point.x).toBeGreaterThan(20 + 12);
            expect(point.y).toBe(100); // die Mitte des senkrechten Segments
        }
        expect(get(detours, "e1").x).not.toBe(get(detours, "e2").x); // aufgereiht, nicht übereinander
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
