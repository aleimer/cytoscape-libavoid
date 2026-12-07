import assert from "node:assert/strict";
import { test } from "node:test";
import { EdgeRouter, loadLibavoid } from "../src";
import type { GraphModel } from "../src";
import type { Router } from "../src/libavoid/api";

/** 6 x 5 Knoten, jeder mit zwei Knoten der nächsten Spalte verbunden. */
function gridModel(): GraphModel
{
    const model: GraphModel = { nodes: [], edges: [] };
    for (let col = 0; col < 6; col++)
    {
        for (let row = 0; row < 5; row++)
        {
            model.nodes.push({ id: `n${col}_${row}`, x: col * 200, y: row * 100, width: 60, height: 40 });
        }
    }
    for (let col = 0; col < 5; col++)
    {
        for (let row = 0; row < 5; row++)
        {
            for (const next of [row, (row + 2) % 5])
            {
                const id = `e${col}_${row}_${next}`;
                model.edges.push({ id, source: `n${col}_${row}`, target: `n${col + 1}_${next}`, width: 4 });
            }
        }
    }
    return model;
}

/**
 * Der Router von libavoid besitzt die Shapes, Pins und Connectors, die ihm hinzugefügt
 * werden. Sie bleiben im WebAssembly-Speicher, bis der Router gelöscht wird. Dies hängt
 * sich in Router.processTransaction() ein, um jeden Router zu sammeln, den ein Lauf verwendet.
 */
function collectRouters(routerPrototype: Router): Router[]
{
    const routers: Router[] = [];
    const processTransaction = routerPrototype.processTransaction;
    routerPrototype.processTransaction = function(this: Router)
    {
        routers.push(this);
        return processTransaction.call(this);
    };
    return routers;
}

test("every router a run creates is freed, with all it owns", async () =>
{
    const avoid = await loadLibavoid();
    const prototype = avoid.Router.prototype;
    const original = prototype.processTransaction;
    const routers = collectRouters(prototype);
    try
    {
        new EdgeRouter(avoid).route(gridModel());
        assert.ok(routers.length > 0, "libavoid was used");
        assert.ok(routers.every((router) => router.isDeleted()), "routers left in WebAssembly memory");
    }
    finally
    {
        prototype.processTransaction = original;
    }
});
