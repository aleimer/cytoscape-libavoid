import cytoscape from "cytoscape";
import type { Core } from "cytoscape";
import register from "../../src";
import * as plugin from "../../src";
import { fakeLibavoid } from "../fake-libavoid.spec";
import type { FakeLibavoid } from "../fake-libavoid.spec";
import { createCy } from "../test-helpers.spec";

describe("cytoscape-libavoid", () =>
{
    let fake: FakeLibavoid;
    let cy: Core;

    beforeAll(() =>
    {
        cytoscape.use(register);
    });

    beforeEach(() =>
    {
        fake = fakeLibavoid();
        cy = createCy([{ data: { id: "a" } }]);
    });

    afterEach(() => cy.destroy());

    it("exports only the public API", () =>
    {
        expect(Object.keys(plugin).sort()).toEqual([
            "DEFAULT_OPTIONS",
            "DEFAULT_ROUTING_OPTIONS",
            "EdgeRouter",
            "default",
            "loadLibavoid",
            "measureRoutes",
        ]);
    });

    it("adds cy.libavoid(), which returns the current instance without options", async () =>
    {
        const routing = cy.libavoid({ libavoid: fake.avoid });
        expect(cy.libavoid()).toBe(routing);
        await routing.ready;
    });

    it("replaces the instance when called with options", async () =>
    {
        const first = cy.libavoid({ libavoid: fake.avoid });
        const second = cy.libavoid({ libavoid: fake.avoid, cornerRadius: 4 });
        expect(second).not.toBe(first);
        expect(cy.libavoid()).toBe(second);
        expect(second.options.cornerRadius).toBe(4);
        await second.ready;
        expect(first.routes.size).toBe(0); // destroyed
    });
});
