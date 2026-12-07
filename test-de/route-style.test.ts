import assert from "node:assert/strict";
import { test } from "node:test";
import { EdgeStyler } from "../src/cytoscape-adapter/edge-styler";
import { labelOffset, segmentStyleFor } from "../src/cytoscape-adapter/route-style";
import { at, createCy, obstacleElements, pointsDrawnBy } from "./test-helpers.spec";

test("route -> cytoscape segment style round trip is exact", () =>
{
    const points = [
        { x: 30, y: -12 },
        { x: 71, y: -12 },
        { x: 71, y: -154 },
        { x: 270, y: -154 },
    ];
    const style = segmentStyleFor(points, { x: 0, y: 0 }, { x: 300, y: -150 });
    assert.ok(style);
    assert.equal(style["curve-style"], "segments");
    assert.equal(style["source-endpoint"], "30px -12px");
    const back = pointsDrawnBy(style, { x: 0, y: 0 }, { x: 300, y: -150 });
    back.forEach((p, i) =>
    {
        assert.ok(
            Math.abs(p.x - points[i].x) < 0.01 && Math.abs(p.y - points[i].y) < 0.01,
            `point ${i}: ${JSON.stringify(p)}`,
        );
    });
});

test("straight routes still produce a valid segments style", () =>
{
    const straight = [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
    ];
    const style = segmentStyleFor(straight, { x: -10, y: 0 }, { x: 110, y: 0 }, { cornerRadius: 5 });
    assert.ok(style);
    assert.equal(style["curve-style"], "round-segments");
    assert.equal(style["segment-weights"], "0.5");
    assert.equal(style["segment-distances"], "0");
});

test("degenerate routes produce no style", () =>
{
    assert.equal(segmentStyleFor(undefined, { x: 0, y: 0 }, { x: 0, y: 0 }), null);
    assert.equal(segmentStyleFor([{ x: 5, y: 5 }], { x: 0, y: 0 }, { x: 0, y: 0 }), null);
    const zeroLength = [
        { x: 5, y: 5 },
        { x: 5, y: 5 },
    ];
    assert.equal(segmentStyleFor(zeroLength, { x: 0, y: 0 }, { x: 0, y: 0 }), null);
});

test("long edges are drawn as exactly as short ones", () =>
{
    // Segmentgewichte sind Bruchteile der Länge: zu grob gerundet verschieben sie die Punkte auf langen Kanten
    for (const length of [300, 6000, 60000])
    {
        const target = { x: length, y: length / 3 };
        const points = [{ x: 0, y: 0 }, { x: length / 2 + 0.3, y: 0 }, { x: length / 2 + 0.3, y: target.y }, target];
        const style = segmentStyleFor(points, { x: 0, y: 0 }, target);
        assert.ok(style);
        pointsDrawnBy(style, { x: 0, y: 0 }, target).forEach((p, i) =>
        {
            const error = Math.hypot(p.x - at(points, i).x, p.y - at(points, i).y);
            assert.ok(error < 0.001, `length ${length}, point ${i}: ${error.toFixed(4)} px off`);
        });
    }
});

test("EdgeStyler drops the previous route when the new one has no style", () =>
{
    const cy = createCy(obstacleElements());
    const styler = new EdgeStyler(cy);
    const edge = cy.$id("ab");
    try
    {
        styler.setRoutes(new Map([["ab", [{ x: 20, y: 0 }, { x: 150, y: -40 }, { x: 280, y: 0 }]]]));
        assert.equal(edge.style("curve-style"), "segments");

        // z. B. die Route aus einem Punkt, die libavoid zwischen überlappenden Knoten liefert
        styler.setRoutes(new Map([["ab", [{ x: 20, y: 0 }]]]));
        assert.equal(edge.style("curve-style"), "taxi", "the stylesheet's look, not the old route");
        assert.equal(edge.style("source-endpoint"), "outside-to-node");
    }
    finally
    {
        cy.destroy();
    }
});

test("EdgeStyler applies routes, drops rounded corners and restores edges", () =>
{
    const cy = createCy(obstacleElements());
    const styler = new EdgeStyler(cy);
    const edge = cy.$id("ab");
    const route = [
        { x: 20, y: 0 },
        { x: 60, y: 0 },
        { x: 60, y: -50 },
        { x: 280, y: -50 },
        { x: 280, y: 0 },
    ];
    try
    {
        styler.setRoutes(new Map([["ab", route]]), { cornerRadius: 8 });
        assert.equal(edge.style("curve-style"), "round-segments");

        styler.setRoutes(new Map([["ab", route]]), { cornerRadius: 0 });
        assert.equal(edge.style("curve-style"), "segments", "switching back to sharp corners");
        assert.equal(edge.style("radius-type"), "arc-radius", "stylesheet default again, not the bypass");

        styler.setRoutes(new Map());
        assert.equal(edge.style("curve-style"), "taxi", "edges that are no longer routed are restored");

        styler.setRoutes(new Map([["ab", route]]));
        styler.reset();
        assert.equal(edge.style("curve-style"), "taxi", "reset() restores everything");
    }
    finally
    {
        cy.destroy();
    }
});

test("labelOffset moves the label from the middle segment point to the longest horizontal segment", () =>
{
    // innere Punkte: (60,0) (60,-50) (280,-50) -> Cytoscape setzt das Label auf den mittleren, (60,-50)
    const route = [
        { x: 20, y: 0 },
        { x: 60, y: 0 },
        { x: 60, y: -50 },
        { x: 280, y: -50 },
        { x: 280, y: 0 },
    ];
    assert.deepEqual(labelOffset(route, route.slice(1, -1)), { x: 170 - 60, y: 0 });
    // eine gerade Anzahl innerer Punkte: die Mitte zwischen den beiden mittleren
    const even = [
        { x: 0, y: 0 },
        { x: 0, y: 100 },
        { x: 40, y: 100 },
        { x: 40, y: 400 },
    ];
    assert.deepEqual(
        labelOffset(even, even.slice(1, -1)),
        { x: 40 - 20, y: 250 - 100 },
        "the vertical one is much longer",
    );
});

test("labelPosition 'longest-segment' sets the label margin, switching back removes it", () =>
{
    const cy = createCy(obstacleElements());
    const styler = new EdgeStyler(cy);
    const edge = cy.$id("ab");
    const route = [
        { x: 20, y: 0 },
        { x: 60, y: 0 },
        { x: 60, y: -50 },
        { x: 280, y: -50 },
        { x: 280, y: 0 },
    ];
    try
    {
        styler.setRoutes(new Map([["ab", route]]), { labelPosition: "longest-segment" });
        assert.equal(edge.numericStyle("text-margin-x"), 110);
        styler.setRoutes(new Map([["ab", route]]), { labelPosition: "middle" });
        assert.equal(edge.numericStyle("text-margin-x"), 0, "the bypass is gone");
    }
    finally
    {
        cy.destroy();
    }
});
