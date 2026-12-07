import { RouteGeometry } from "../../../src/postprocess/route-geometry";
import { measureRoutes } from "../../../src/postprocess/route-quality";
import { centreWidestEdges } from "../../../src/postprocess/widest-edge-centring";
import type { Point } from "../../../src/shared/geometry";
import type { GraphModel } from "../../../src/shared/graph";
import { at, get } from "../../test-helpers.spec";

/** Zwei 40 x 40 Knoten nebeneinander, die Kanten von der rechten Seite von s zur linken Seite von t. */
const model: GraphModel = {
    nodes: [
        { id: "s", x: 0, y: 0, width: 40, height: 40 },
        { id: "t", x: 300, y: 0, width: 40, height: 40 },
    ],
    edges: [
        { id: "thin1", source: "s", target: "t", width: 2 },
        { id: "thin2", source: "s", target: "t", width: 2 },
        { id: "wide", source: "s", target: "t", width: 8 },
    ],
};

/** Eine gerade Route bei y, von Seite zu Seite. */
const straight = (y: number): Point[] => [{ x: 20, y }, { x: 280, y }];

/** centreWidestEdges() mit 2 px Abstand auf einer Geometrie dieser Routen. */
function centred(routes: Map<string, Point[]>): Map<string, Point[]>
{
    const geometry = new RouteGeometry(routes, model);
    centreWidestEdges(geometry, 2);
    return geometry.routes;
}

/** Das y jedes Endes der Route einer Kante. */
const endYs = (routes: Map<string, Point[]>, id: string): number[] =>
{
    const route = get(routes, id);
    return [at(route, 0).y, at(route, -1).y];
};

describe("centreWidestEdges", () =>
{
    it("moves the widest of three edges on a side to its centre, the others keep their order", () =>
    {
        const result = centred(new Map([["thin1", straight(-10)], ["thin2", straight(0)], ["wide", straight(10)]]));
        expect(endYs(result, "wide")).toEqual([0, 0]);
        // dicht um sie gepackt: halber breiter Strich, Abstand und halber dünner Strich auseinander
        expect(endYs(result, "thin1")).toEqual([-7, -7]);
        expect(endYs(result, "thin2")).toEqual([7, 7]);
        expect(measureRoutes(result, model).overlapLength).toBe(0);
    });

    it("packs the fan around a widest edge already in the centre", () =>
    {
        const result = centred(new Map([["thin1", straight(-10)], ["wide", straight(0)], ["thin2", straight(10)]]));
        expect(endYs(result, "thin1")).toEqual([-7, -7]);
        expect(endYs(result, "wide")).toEqual([0, 0]);
        expect(endYs(result, "thin2")).toEqual([7, 7]);
    });

    it("keeps the fan of a side with only two edges", () =>
    {
        const routes = new Map([["thin1", straight(-10)], ["wide", straight(10)]]);
        expect(centred(routes)).toEqual(routes);
    });
});
