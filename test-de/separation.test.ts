import assert from "node:assert/strict";
import { before, test } from "node:test";
import { COLLAPSIBLE_GROUPS, plantModel, plantView } from "../demo/plant-graph";
import { twModel } from "../demo/tw-graph";
import { EdgeRouter, loadLibavoid, measureRoutes } from "../src";
import type { Avoid, GraphModel, Point } from "../src";
import { separateOverlaps } from "../src/postprocess/overlap-separator";
import { RouteGeometry } from "../src/postprocess/route-geometry";
import { at, box, get, must, segmentHitsRect } from "./test-helpers.spec";

let avoid: Avoid;
before(async () =>
{
    avoid = await loadLibavoid();
});

/** separateOverlaps() auf Kopien einfacher Routen. */
function separatedRoutes(
    routes: ReadonlyMap<string, readonly Point[]>,
    model: GraphModel,
    spacing: number,
): Map<string, Point[]>
{
    const geometry = new RouteGeometry(routes, model);
    separateOverlaps(geometry, spacing);
    return geometry.routes;
}

const segmentsOf = (route: readonly Point[]): Array<[Point, Point]> => route.slice(1).map((point, i) => [at(route, i), point]);

function assertOrthogonal(route: readonly Point[]): void
{
    for (const [a, b] of segmentsOf(route))
    {
        assert.ok(a.x === b.x || a.y === b.y, `not orthogonal: ${JSON.stringify(route)}`);
    }
}

function assertNoNodeHits(model: GraphModel, routes: ReadonlyMap<string, readonly Point[]>): void
{
    for (const edge of model.edges)
    {
        for (const [a, b] of segmentsOf(routes.get(edge.id) ?? []))
        {
            for (const node of model.nodes)
            {
                if (node.id === edge.source || node.id === edge.target)
                {
                    continue;
                }
                assert.ok(!segmentHitsRect(a, b, box(node, -0.5)), `${edge.id} runs through ${node.id}`);
            }
        }
    }
}

const twoEdges: GraphModel = {
    nodes: [
        { id: "a", x: 0, y: 5, width: 40, height: 40 },
        { id: "b", x: 300, y: 195, width: 40, height: 40 },
    ],
    edges: [
        { id: "e1", source: "a", target: "b", width: 6 },
        { id: "e2", source: "a", target: "b", width: 6 },
    ],
};

test("separatedRoutes spreads stacked segments apart and leaves ends alone that do not overlap", () =>
{
    const routes = new Map([
        [
            "e1",
            [
                { x: 20, y: 0 },
                { x: 150, y: 0 },
                { x: 150, y: 200 },
                { x: 280, y: 200 },
            ],
        ],
        [
            "e2",
            [
                { x: 20, y: 10 },
                { x: 150, y: 10 },
                { x: 150, y: 190 },
                { x: 280, y: 190 },
            ],
        ],
    ]);
    const separated = separatedRoutes(routes, twoEdges, 2);
    const [e1, e2] = [get(separated, "e1"), get(separated, "e2")];
    assert.ok(Math.abs(at(e1, 1).x - at(e2, 1).x) >= 6 + 2 - 1e-9, "strokes plus spacing apart");
    assert.deepEqual(
        [e1[0], e1[3], e2[0], e2[3]],
        [get(routes, "e1")[0], get(routes, "e1")[3], get(routes, "e2")[0], get(routes, "e2")[3]],
    );
    assertOrthogonal(e1);
    assertOrthogonal(e2);
    assert.equal(measureRoutes(separated, twoEdges).overlapLength, 0);
    assert.equal(at(get(routes, "e1"), 1).x, 150, "the input is not changed");
});

test("separatedRoutes squeezes into a narrow gap without entering the nodes beside it", () =>
{
    const model: GraphModel = {
        nodes: [
            ...twoEdges.nodes,
            { id: "left", x: 130, y: 100, width: 20, height: 60 }, // Rand bei 140
            { id: "right", x: 170, y: 100, width: 20, height: 60 }, // Rand bei 160
        ],
        edges: [...twoEdges.edges, { id: "e3", source: "a", target: "b", width: 6 }],
    };
    const routes = new Map(
        ["e1", "e2", "e3"].map((id, i) => [
            id,
            [
                { x: 20, y: i * 5 },
                { x: 150, y: i * 5 },
                { x: 150, y: 200 - i * 5 },
                { x: 280, y: 200 - i * 5 },
            ],
        ]),
    );
    const separated = separatedRoutes(routes, model, 2);
    const xs = ["e1", "e2", "e3"].map((id) => at(get(separated, id), 1).x);
    assert.equal(new Set(xs).size, 3, `spread: ${xs}`);
    for (const x of xs)
    {
        assert.ok(x - 3 >= 140 && x + 3 <= 160, `stroke at ${x} stays between the nodes`);
    }
    assertNoNodeHits(model, separated);
});

test("separatedRoutes slides end segments along the node side they end at", () =>
{
    // beide verlassen a am Pin in der Mitte seiner rechten Seite (x = 20, Seite von y = -15 bis 25)
    const route = [
        { x: 20, y: 5 },
        { x: 150, y: 5 },
        { x: 150, y: 195 },
        { x: 280, y: 195 },
    ];
    const routes = new Map([
        ["e1", route],
        ["e2", route],
    ]);
    const separated = separatedRoutes(routes, twoEdges, 2);
    const [e1, e2] = [get(separated, "e1"), get(separated, "e2")];
    assert.ok(Math.abs(at(e1, 0).y - at(e2, 0).y) >= 6 + 2 - 1e-9, `fanned out at a: ${at(e1, 0).y} / ${at(e2, 0).y}`);
    for (const r of [e1, e2])
    {
        assert.equal(at(r, 0).x, 20, "starts on the right side of a");
        assert.ok(at(r, 0).y - 3 >= -15 && at(r, 0).y + 3 <= 25, `stroke at y = ${at(r, 0).y} stays on the side`);
        assert.equal(at(r, 3).x, 280, "ends on the left side of b");
        assert.ok(at(r, 3).y - 3 >= 175 && at(r, 3).y + 3 <= 215, `stroke at y = ${at(r, 3).y} stays on the side`);
        assertOrthogonal(r);
    }
    assert.equal(measureRoutes(separated, twoEdges).overlapLength, 0);
});

test("separatedRoutes leaves end segments alone that do not end on a node side", () =>
{
    // der letzte Punkt (150, 175) liegt nicht auf dem Rand von b
    const route = [
        { x: 20, y: 5 },
        { x: 150, y: 5 },
        { x: 150, y: 175 },
    ];
    const routes = new Map([
        ["e1", route],
        ["e2", route],
    ]);
    const separated = separatedRoutes(routes, twoEdges, 2);
    assert.deepEqual([get(separated, "e1")[2], get(separated, "e2")[2]], [route[2], route[2]]);
});

/**
 * Zwei Stufen aus 2 x 2-Gruppen, übereinander gestapelt, mit fluchtenden Spalten: Die schmalen
 * Lücken zwischen den Spalten bilden eine Gasse durch die ganze Stufe, die libavoid
 * mit weit mehr Kanten füllt, als hineinpassen (wie der Graph der Angular-Bench).
 */
function crowdedModel(): GraphModel
{
    const model: GraphModel = { nodes: [], edges: [] };
    const stages: string[][] = [[], []];
    for (let stage = 0; stage < 2; stage++)
    {
        for (let group = 0; group < 3; group++)
        {
            for (let i = 0; i < 4; i++)
            {
                const id = `n${stage}_${group}_${i}`;
                const x = stage * 520 + (i % 2) * 160 + 60;
                const y = group * 248 + Math.floor(i / 2) * 104 + 32;
                model.nodes.push({ id, x, y, width: 120, height: 64 });
                at(stages, stage).push(id);
            }
        }
    }
    at(stages, 0).forEach((source, i) =>
    {
        for (const offset of [5, 7])
        {
            const target = at(at(stages, 1), (i + offset) % 12);
            model.edges.push({ id: `${source}-${target}`, source, target, width: 4 + (i % 5) });
        }
    });
    return model;
}

test("separation and detours reduce overlaps in crowded areas", () =>
{
    const model = crowdedModel();
    const plain = new EdgeRouter(avoid, { separateOverlaps: false, detourCrowdedAreas: false }).route(model);
    const improved = new EdgeRouter(avoid).route(model);
    const before = measureRoutes(plain, model);
    const after = measureRoutes(improved, model);
    assert.ok(before.overlapLength > 0, "the test graph has overlaps to begin with");
    assert.ok(
        after.overlapLength < 0.5 * before.overlapLength,
        `overlap ${before.overlapLength} -> ${after.overlapLength}`,
    );
    assert.ok(after.crossings < 1.5 * before.crossings + 5, `crossings ${before.crossings} -> ${after.crossings}`);
    for (const route of improved.values())
    {
        assertOrthogonal(route);
    }
    assertNoNodeHits(model, improved);
});

test("steel plant: crowded gaps between nodes one grid step apart", () =>
{
    const model = plantModel();
    const plain = new EdgeRouter(avoid, { separateOverlaps: false, detourCrowdedAreas: false }).route(model);
    const improved = new EdgeRouter(avoid).route(model);
    assert.equal(improved.size, model.edges.length, "every flow is routed");
    const before = measureRoutes(plain, model);
    const after = measureRoutes(improved, model);
    // libavoid allein stapelt ~70.000 px übereinander. Ein paar kurze Segmente in den engsten Lücken bleiben übrig
    assert.ok(
        after.overlapLength < 0.01 * before.overlapLength,
        `overlap ${before.overlapLength} -> ${after.overlapLength}`,
    );
    for (const route of improved.values())
    {
        assertOrthogonal(route);
    }
    assertNoNodeHits(model, improved);
});

test("steel plant with collapsed groups: edges end at the groups and avoid every node", () =>
{
    const collapsed = new Set(COLLAPSIBLE_GROUPS);
    const model = plantModel({}, collapsed);
    const ids = new Set(model.nodes.map((node) => node.id));
    for (const group of collapsed)
    {
        assert.ok(ids.has(group), `${group} is a node`);
    }
    assert.ok(!ids.has("HoA"), "members of collapsed groups are gone");
    assert.ok(
        model.edges.some((edge) => edge.source === "Ho-ABC" && edge.target === "RE-123"),
        "edges between members end at their groups",
    );
    const routes = new EdgeRouter(avoid).route(model);
    assert.equal(routes.size, model.edges.length);
    assertNoNodeHits(model, routes);
});

test("plantView: only groups with a parent collapse; nested members follow the outermost one", () =>
{
    const view = plantView(new Set(["TS", "SGA-1234"]));
    assert.ok(
        view.groups.some((group) => group.id === "TS"),
        "a visual group stays expanded",
    );
    assert.ok(view.nodes.some((node) => node.id === "SGA-1234" && node.collapsed && node.parent === "TS"));
    assert.ok(!view.nodes.some((node) => node.id === "SGA1"));
    assert.ok(view.edges.every((edge) => edge.source !== edge.target));
});

test("steel plant: edges into the same node side fan out along it", () =>
{
    const model = plantModel();
    const routes = new EdgeRouter(avoid).route(model);
    const ends = ["VSH-V4->CUST", "VSH-U1->CUST", "OV-Y->CUST"].map((id) => at(get(routes, id), -1));
    assert.equal(new Set(ends.map((end) => end.y)).size, 3, `ends: ${JSON.stringify(ends)}`);
});

/**
 * Ein Hub mit Kanten zu Knoten darüber, daneben und darunter, alle an seiner rechten
 * Seite angebunden. `into[i]` lässt Kante i am Hub enden, statt dort zu beginnen.
 */
function hubModel(widths: number[], into: boolean[] = [], hubHeight = 120): GraphModel
{
    const ys = [-150, 0, 150, 300].slice(0, widths.length);
    return {
        nodes: [
            { id: "hub", x: 0, y: 0, width: 80, height: hubHeight },
            ...ys.map((y, i) => ({ id: `t${i}`, x: 300, y, width: 60, height: 40 })),
        ],
        edges: widths.map((width, i) =>
            into[i] ?
                { id: `e${i}`, source: `t${i}`, target: "hub", width, targetSides: ["right"] } :
                { id: `e${i}`, source: "hub", target: `t${i}`, width, sourceSides: ["right"] }
        ),
    };
}

/** Wo jede Kante eines hubModel() am Hub ansetzt. */
const hubEnds = (model: GraphModel, routes: ReadonlyMap<string, readonly Point[]>): Map<string, Point> =>
    new Map(
        model.edges.map((edge) =>
        {
            const route = get(routes, edge.id);
            return [edge.id, edge.source === "hub" ? at(route, 0) : at(route, -1)];
        }),
    );

test("the widest edge on a side with three or more edges moves to its centre, starting or ending there", () =>
{
    const cases: Array<[label: string, model: GraphModel]> = [
        ["starting at the hub", hubModel([2, 3, 8, 5])],
        ["ending at the hub", hubModel([2, 3, 8, 5], [true, true, true, true])],
        ["on a short side, squeezed", hubModel([2, 3, 8, 5], [], 44)],
    ];
    for (const [label, model] of cases)
    {
        const routes = new EdgeRouter(avoid).route(model);
        const ends = hubEnds(model, routes);
        assert.equal(get(ends, "e2").y, 0, `${label}: the widest (e2) at the centre`);
        const ys = [...ends.values()].map((end) => end.y);
        assert.equal(new Set(ys).size, ys.length, `${label}: ends stay apart: ${ys.join(", ")}`);
        for (const route of routes.values())
        {
            assertOrthogonal(route);
        }
        assertNoNodeHits(model, routes);
    }
});

test("where the middle slot adds crossings, the widest edge goes to the centre with the others on one side", () =>
{
    // die breiteste Kante biegt nach oben ab. In der Mitte des Fächers würde sie die gerade laufende dünne Kante kreuzen
    const hub = hubModel([8, 2, 3]);
    const hubRoutes = new EdgeRouter(avoid).route(hub);
    const ends = hubEnds(hub, hubRoutes);
    assert.equal(get(ends, "e0").y, 0);
    assert.ok(get(ends, "e1").y > 0 && get(ends, "e2").y > get(ends, "e1").y, `others below: ${[...ends.values()]}`);
    assert.equal(measureRoutes(hubRoutes, hub).crossings, 0);

    // aus einem Screenshot: die breiten WBB-Kanten kommen dort an, wo die dünnen Kanten TW-FL <-> TW-D abgehen
    const tw = twModel();
    const twRoutes = new EdgeRouter(avoid).route(tw);
    assert.equal(at(get(twRoutes, "WBB->TW-FL"), -1).x, 600, "wide edge at the centre of TW-FL");
    assert.equal(at(get(twRoutes, "WBB->TW-D"), -1).x, 600, "wide edge at the centre of TW-D");
    assert.equal(measureRoutes(twRoutes, tw).crossings, 0);
    // und die dünnen Kanten direkt daneben, nicht über die Seite verteilt, wie libavoid sie legt
    const strokes = ["WBB->TW-D", "TW-FL->TW-D", "TW-D->TW-FL"].map((id) => ({
        x: at(get(twRoutes, id), -1).x,
        width: must(must(tw.edges.find((edge) => edge.id === id)).width),
    }));
    for (const [a, b] of [[at(strokes, 0), at(strokes, 1)], [at(strokes, 1), at(strokes, 2)]] as const)
    {
        const gap = Math.abs(b.x - a.x) - (a.width + b.width) / 2;
        assert.ok(gap <= 3, `gap between neighbouring strokes: ${gap} px`);
    }
});

test("the order of nodes and edges does not change the routes", () =>
{
    // aus der Demo: mit den WBB-Kanten hinter den dünnen TW-FL <-> TW-D-Kanten wurden die dünnen Kanten
    // an TW-FL um WBB->TW-FL gepackt und ragten an TW-D in die breitere Kante WBB->TW-D hinein
    for (const [label, model] of [["tw", twModel()], ["plant", plantModel()]] as const)
    {
        const routes = new EdgeRouter(avoid).route(model);
        const reversed = new EdgeRouter(avoid).route({
            nodes: [...model.nodes].reverse(),
            edges: [...model.edges].reverse(),
        });
        assert.deepEqual(reversed, routes, label);
    }
    assert.equal(measureRoutes(new EdgeRouter(avoid).route(twModel()), twModel()).overlapLength, 0);
});

test("three edges between two offset nodes are packed around the widest, also mixed directions", () =>
{
    // libavoid verteilt die Enden über die Seite. Die breiteste bog in den Knoten
    // direkt darunter (zu nah, um sie zu verschieben) oder lag ganz außen, wo der gepackte Fächer
    // mit ihr in der Mitte nicht hineinpasst
    const cases: Array<[widths: number[], reversed: boolean[], maxOffCentre: number]> = [
        [[4, 4, 40], [false, false, false], 0],
        [[4, 40, 4], [false, true, true], 0],
        [[40, 10, 20], [false, false, false], 10],
        [[20, 10, 40], [true, false, true], 10],
    ];
    for (const [widths, reversed, maxOffCentre] of cases)
    {
        const model: GraphModel = {
            nodes: [
                { id: "A", x: 0, y: 0, width: 200, height: 200 },
                { id: "B", x: 600, y: 150, width: 200, height: 200 },
            ],
            edges: widths.map((width, i) => ({
                id: `e${i}`,
                source: reversed[i] ? "B" : "A",
                target: reversed[i] ? "A" : "B",
                width,
            })),
        };
        const routes = new EdgeRouter(avoid).route(model);
        const ends = model.edges
            .map((edge) =>
            {
                const route = get(routes, edge.id);
                return { y: (edge.source === "A" ? at(route, 0) : at(route, -1)).y, width: must(edge.width) };
            })
            .sort((a, b) => a.y - b.y);
        const label = `widths ${widths}`;
        const widest = must(ends.find((end) => end.width === Math.max(...widths)));
        assert.ok(Math.abs(widest.y) <= maxOffCentre, `${label}: widest at ${widest.y}`);
        for (let i = 1; i < ends.length; i++)
        {
            const gap = at(ends, i).y - at(ends, i - 1).y - (at(ends, i).width + at(ends, i - 1).width) / 2;
            assert.ok(gap >= 0 && gap <= 3, `${label}: gap between neighbouring strokes: ${gap} px`);
        }
        assert.equal(measureRoutes(routes, model).crossings, 0, label);
    }
});

test("centring the widest edge pushes no thin edge across wide ones", () =>
{
    // aus einem Screenshot: das Zentrieren der breiten WBB-Kanten schob eine dünne Kante über beide hinweg
    const plant: GraphModel = {
        nodes: [
            { id: "WBB", x: 200, y: 790, width: 290, height: 290 },
            { id: "TW-FL", x: 1033, y: 245, width: 280, height: 280 },
            { id: "TW-D", x: 1020, y: 1310, width: 260, height: 260 },
            { id: "KW-X", x: 1820, y: 810, width: 240, height: 240 },
        ],
        edges: [
            { id: "WBB-FL", source: "WBB", target: "TW-FL", width: 32 },
            { id: "WBB-D", source: "WBB", target: "TW-D", width: 40 },
            { id: "FL-D", source: "TW-FL", target: "TW-D", width: 2 },
            { id: "D-FL", source: "TW-D", target: "TW-FL", width: 3 },
            { id: "FL-KW", source: "TW-FL", target: "KW-X", width: 28 },
            { id: "D-KW", source: "TW-D", target: "KW-X", width: 28 },
        ],
    };
    assert.ok(measureRoutes(new EdgeRouter(avoid).route(plant), plant).crossings <= 1);
});

test("two edges on a node side keep libavoid's fan", () =>
{
    const model = hubModel([8, 2]);
    const routes = new EdgeRouter(avoid).route(model);
    assert.notEqual(get(hubEnds(model, routes), "e0").y, 0);
});
