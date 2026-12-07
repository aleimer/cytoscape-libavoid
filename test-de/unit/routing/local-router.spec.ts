import type { Avoid } from "../../../src/libavoid/api";
import { LocalRouter } from "../../../src/routing/local-router";
import { DEFAULT_ROUTING_OPTIONS } from "../../../src/routing/options";
import type { GraphModel } from "../../../src/shared/graph";

const model: GraphModel = { nodes: [], edges: [] };

// Das Routing selbst braucht das WebAssembly von libavoid und wird in routing.test.ts getestet.
// diese Specs decken nur das Warten und das Freigeben ab.
describe("LocalRouter", () =>
{
    it("rejects when libavoid fails to load", async () =>
    {
        const router = new LocalRouter(Promise.reject(new Error("no wasm")));
        await expectAsync(router.route(model, DEFAULT_ROUTING_OPTIONS)).toBeRejectedWithError("no wasm");
    });

    it("rejects requests still waiting for libavoid once disposed", async () =>
    {
        let loaded!: (avoid: Avoid) => void;
        const router = new LocalRouter(new Promise<Avoid>((resolve) => (loaded = resolve)));
        const request = router.route(model, DEFAULT_ROUTING_OPTIONS);
        router.dispose();
        loaded({} as Avoid);
        await expectAsync(request).toBeRejectedWithError(/router disposed/);
    });

    it("rejects later requests once disposed", async () =>
    {
        const router = new LocalRouter({} as Avoid);
        router.dispose();
        await expectAsync(router.route(model, DEFAULT_ROUTING_OPTIONS)).toBeRejectedWithError(/router disposed/);
    });
});
