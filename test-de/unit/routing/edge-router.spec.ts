import type { RoutingOptionName, RoutingParameterName } from "../../../src/libavoid/api";
import { EdgeRouter } from "../../../src/routing/edge-router";
import type { GraphModel } from "../../../src/shared/graph";
import { FAKE_DIRECTIONS, fakeLibavoid } from "../../fake-libavoid.spec";
import type { FakeLibavoid, FakeRouter } from "../../fake-libavoid.spec";
import { at, get } from "../../test-helpers.spec";

/** Zwei 40 x 40 Knoten nebeneinander und eine 4 px breite Kante dazwischen. */
const model = (): GraphModel => ({
    nodes: [
        { id: "a", x: 0, y: 0, width: 40, height: 40 },
        { id: "b", x: 200, y: 0, width: 40, height: 40 },
    ],
    edges: [{ id: "ab", source: "a", target: "b", width: 4 }],
});

describe("EdgeRouter", () =>
{
    let fake: FakeLibavoid;
    /** Der Wert, den ein Router für einen Parameter bekam, nach Namen. */
    const parameter = (router: FakeRouter, name: RoutingParameterName): number | undefined =>
        router.parameters.get(fake.avoid.RoutingParameter[name]);
    /** Der Wert, den ein Router für eine Option bekam, nach Namen. */
    const option = (router: FakeRouter, name: RoutingOptionName): boolean | undefined =>
        router.options.get(fake.avoid.RoutingOption[name]);

    beforeEach(() =>
    {
        fake = fakeLibavoid();
    });

    it("routes every edge from node border to node border", () =>
    {
        const routes = new EdgeRouter(fake.avoid).route(model());
        expect(get(routes, "ab")).toEqual([{ x: 20, y: 0 }, { x: 180, y: 0 }]);
    });

    it("resolves its options onto the defaults", () =>
    {
        const router = new EdgeRouter(fake.avoid, { edgeSpacing: 5 });
        expect(router.options.edgeSpacing).toBe(5);
        expect(router.options.shapeBufferDistance).toBe(12);
        expect(Object.isFrozen(router.options)).toBeTrue();
    });

    it("passes its options to libavoid, nudging by the widest edge plus spacing", () =>
    {
        new EdgeRouter(fake.avoid, { shapeBufferDistance: 9, edgeSpacing: 3, nudgeConnectedSegments: false }).route(model());
        const router = at(fake.routers, 0);
        expect(parameter(router, "shapeBufferDistance")).toBe(9);
        expect(parameter(router, "idealNudgingDistance")).toBe(4 + 3);
        expect(option(router, "nudgeOrthogonalSegmentsConnectedToShapes")).toBeFalse();
        expect(option(router, "performUnifyingNudgingPreprocessingStep")).toBeFalse();
    });

    it("applies the raw libavoid values last, so they win", () =>
    {
        new EdgeRouter(fake.avoid, {
            shapeBufferDistance: 9,
            routingParameters: { shapeBufferDistance: 1, crossingPenalty: 200 },
            routingOptions: { performUnifyingNudgingPreprocessingStep: true },
        }).route(model());
        const router = at(fake.routers, 0);
        expect(parameter(router, "shapeBufferDistance")).toBe(1);
        expect(parameter(router, "crossingPenalty")).toBe(200);
        expect(option(router, "performUnifyingNudgingPreprocessingStep")).toBeTrue();
    });

    it("adds pins only on the sides an edge may use", () =>
    {
        const graph = model();
        graph.edges = [{ id: "ab", source: "a", target: "b", sourceSides: ["bottom"], targetSides: ["top", "left"] }];
        new EdgeRouter(fake.avoid).route(graph);
        const [a, b] = at(fake.routers, 0).shapes;
        expect(a?.pins.map((pin) => pin.directions)).toEqual([FAKE_DIRECTIONS.ConnDirDown]);
        expect(b?.pins.map((pin) => pin.directions)).toEqual([FAKE_DIRECTIONS.ConnDirUp, FAKE_DIRECTIONS.ConnDirLeft]);
    });

    it("ends edges at the centre of the facing side of a node that is no obstacle", () =>
    {
        const graph = model();
        graph.nodes = [...graph.nodes, { id: "group", x: 100, y: 200, width: 100, height: 100, obstacle: false }];
        graph.edges = [{ id: "ag", source: "a", target: "group" }];
        const routes = new EdgeRouter(fake.avoid).route(graph);
        expect(at(fake.routers, 0).shapes.length).toBe(2);
        expect(at(get(routes, "ag"), -1)).toEqual({ x: 100, y: 150 }); // die obere Seite von group
    });

    it("skips self loops and edges to missing nodes", () =>
    {
        const graph = model();
        graph.edges.push({ id: "aa", source: "a", target: "a" }, { id: "ax", source: "a", target: "x" });
        expect([...new EdgeRouter(fake.avoid).route(graph).keys()]).toEqual(["ab"]);
    });

    it("frees libavoid's router also when routing fails", () =>
    {
        fake.failure = new Error("libavoid failed");
        expect(() => new EdgeRouter(fake.avoid).route(model())).toThrowError("libavoid failed");
        expect(fake.routers.every((router) => router.deleted)).toBeTrue();
    });
});
