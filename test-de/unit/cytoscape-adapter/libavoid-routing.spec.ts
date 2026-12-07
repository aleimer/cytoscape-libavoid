import type { Core } from "cytoscape";
import { LibavoidRouting, SCRATCH_KEY } from "../../../src/cytoscape-adapter/libavoid-routing";
import { fakeLibavoid } from "../../fake-libavoid.spec";
import type { FakeLibavoid } from "../../fake-libavoid.spec";
import { at, createCy, must } from "../../test-helpers.spec";

describe("LibavoidRouting", () =>
{
    let fake: FakeLibavoid;
    let cy: Core;
    /** Wird mit den Argumenten des nächsten Ereignisses dieses Namens erfüllt. */
    const next = (events: string): Promise<unknown[]> =>
        new Promise((resolve) => cy.one(events, (_event, ...args: unknown[]) => resolve(args)));

    beforeEach(() =>
    {
        fake = fakeLibavoid();
        cy = createCy([
            { data: { id: "a" }, position: { x: 0, y: 0 } },
            { data: { id: "b" }, position: { x: 200, y: 0 } },
            { data: { id: "ab", source: "a", target: "b" } },
        ]);
    });

    afterEach(() => cy.destroy());

    it("routes once ready and draws the routes", async () =>
    {
        const routing = await new LibavoidRouting(cy, { libavoid: fake.avoid }).ready;
        // das Modell nimmt Cytoscapes Bounding Box, auf jeder Seite 1 px größer als der 40 x 40 Knoten
        const route = [{ x: 21, y: 0 }, { x: 179, y: 0 }];
        expect(routing.getRoute("ab")).toEqual(route);
        expect(routing.getRoute(cy.getElementById("ab"))).toEqual(route);
        expect([...routing.routes.keys()]).toEqual(["ab"]);
        expect(cy.getElementById("ab").style("curve-style")).toBe("segments");
    });

    it("reads the model from the graph on every call", async () =>
    {
        const routing = await new LibavoidRouting(cy, { libavoid: fake.avoid, live: false }).ready;
        cy.getElementById("b").position({ x: 300, y: 50 });
        const b = must(routing.model().nodes.find((node) => node.id === "b"));
        expect([b.x, b.y, b.width, b.height]).toEqual([300, 50, 42, 42]);
        expect(routing.model().edges).toEqual([jasmine.objectContaining({ id: "ab", source: "a", target: "b", width: 3 })]);
    });

    it("changes options, keeps the others and routes again with them", async () =>
    {
        const routing = await new LibavoidRouting(cy, { libavoid: fake.avoid, cornerRadius: 4 }).ready;
        const routed = next("avoidrouted");
        routing.setOptions({ routingParameters: { crossingPenalty: 50 } });
        await routed;
        expect(routing.options.cornerRadius).toBe(4);
        expect(Object.isFrozen(routing.options)).toBeTrue();
        expect(at(fake.routers, -1).parameters.get(fake.avoid.RoutingParameter.crossingPenalty)).toBe(50);
    });

    it("re-routes on its own when the graph changes", async () =>
    {
        const routing = await new LibavoidRouting(cy, { libavoid: fake.avoid }).ready;
        const routed = next("avoidrouted");
        cy.add({ data: { id: "ba", source: "b", target: "a" } });
        await routed;
        expect(routing.getRoute("ba")).toBeDefined();
    });

    it("lets refresh() wait for the run in flight, then route once more", async () =>
    {
        const routing = await new LibavoidRouting(cy, { libavoid: fake.avoid, live: false }).ready;
        const ends: number[] = [];
        cy.on("avoidrouted", () => ends.push(routing.getRoute("ab")?.at(-1)?.x ?? NaN));
        routing.setOptions({ edgeSpacing: 3 }); // startet einen Lauf für b bei x = 200
        cy.getElementById("b").position({ x: 300, y: 0 });
        const refreshed = await routing.refresh();
        expect(ends).toEqual([179, 279]);
        expect(refreshed.get("ab")).toEqual([{ x: 21, y: 0 }, { x: 279, y: 0 }]);
    });

    it("rejects ready when the first run fails", async () =>
    {
        fake.failure = new Error("libavoid failed");
        await expectAsync(new LibavoidRouting(cy, { libavoid: fake.avoid }).ready).toBeRejectedWithError("libavoid failed");
    });

    it("reports a failed re-route as an avoiderror event", async () =>
    {
        const routing = await new LibavoidRouting(cy, { libavoid: fake.avoid }).ready;
        spyOn(console, "error");
        fake.failure = new Error("libavoid failed");
        const failed = next("avoiderror");
        routing.setOptions({ edgeSpacing: 4 });
        expect(await failed).toEqual([fake.failure]);
        expect(routing.getRoute("ab")).toBeDefined(); // die Routen des letzten erfolgreichen Laufs bleiben
    });

    it("gives the edges their own style back on destroy", async () =>
    {
        const routing = await new LibavoidRouting(cy, { libavoid: fake.avoid }).ready;
        cy.scratch(SCRATCH_KEY, routing);
        routing.destroy();
        expect(cy.getElementById("ab").style("curve-style")).toBe("taxi");
        expect(routing.routes.size).toBe(0);
        expect(cy.scratch(SCRATCH_KEY)).toBeUndefined();
    });

    it("rejects invalid options at once", () =>
    {
        expect(() => new LibavoidRouting(cy, { libavoid: fake.avoid, cornerRadius: -1 })).toThrowError(/cornerRadius/);
    });
});
