// Shared test helpers, not tests themselves: node:test runs *.test.ts, Karma only test/unit/**/*.spec.ts.
import cytoscape from "cytoscape";
import type { Core, ElementDefinition, NodeSingular } from "cytoscape";
import type { GraphNode, Point } from "../src";
import type { EdgeSegmentStyle } from "../src/cytoscape-adapter/route-style";

/** An axis-aligned rectangle given by its edges, x1 <= x2 and y1 <= y2. */
export interface Rect
{
    /** The left edge. */
    x1: number;
    /** The right edge. */
    x2: number;
    /** The top edge. */
    y1: number;
    /** The bottom edge. */
    y2: number;
}

/** The bounding box of a node, with padding added on every side. */
export const box = (node: GraphNode, padding = 0): Rect => ({
    x1: node.x - node.width / 2 - padding,
    x2: node.x + node.width / 2 + padding,
    y1: node.y - node.height / 2 - padding,
    y2: node.y + node.height / 2 + padding,
});

/** Does the axis-aligned segment a-b cross the open interior of r? */
export function segmentHitsRect(a: Point, b: Point, r: Rect): boolean
{
    const x1 = Math.min(a.x, b.x);
    const x2 = Math.max(a.x, b.x);
    const y1 = Math.min(a.y, b.y);
    const y2 = Math.max(a.y, b.y);
    return x1 < r.x2 && x2 > r.x1 && y1 < r.y2 && y2 > r.y1;
}

/** A headless Cytoscape graph with 40 x 40 px nodes and 3 px taxi edges. */
export function createCy(elements: ElementDefinition[]): Core
{
    return cytoscape({
        headless: true,
        styleEnabled: true,
        layout: { name: "preset" }, // the default 'null' layout would move every node to (0, 0)
        elements,
        style: [
            { selector: "node", style: { width: 40, height: 40, shape: "rectangle" } },
            { selector: "edge", style: { width: 3, "curve-style": "taxi" } },
        ],
    });
}

/** Two nodes a and b with an obstacle c between them, edge ab. */
export const obstacleElements = (): ElementDefinition[] => [
    { data: { id: "a" }, position: { x: 0, y: 0 } },
    { data: { id: "b" }, position: { x: 300, y: 0 } },
    { data: { id: "c" }, position: { x: 150, y: 0 } },
    { data: { id: "ab", source: "a", target: "b" } },
];

/**
 * Headless Cytoscape has no mouse, so grabbing is simulated through the private
 * flag and the `grab` event the renderer fires. Releasing fires no `free`, the
 * tests emit it themselves where the release matters.
 */
export function setGrabbed(node: NodeSingular, grabbed: boolean): void
{
    (node as unknown as { _private: { grabbed: boolean; }; })._private.grabbed = grabbed;
    if (grabbed)
    {
        node.emit("grab");
    }
}

/** Resolves after ms milliseconds, to let debounced routing run. */
export const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Counts the `avoidrouted` events of a graph. */
export function countRoutes(cy: Core): { readonly count: number; reset(): void; }
{
    let count = 0;
    cy.on("avoidrouted", () => count++);
    return {
        get count()
        {
            return count;
        },
        reset()
        {
            count = 0;
        },
    };
}

/**
 * Where Cytoscape draws an edge with this `segments` style: the absolute points of
 * the line, from the source end to the target end. The inverse of segmentStyleFor(),
 * to check that the style draws the route it was made from.
 */
export function pointsDrawnBy(
    style: Pick<EdgeSegmentStyle, "source-endpoint" | "target-endpoint" | "segment-weights" | "segment-distances">,
    sourceCentre: Point,
    targetCentre: Point,
): Point[]
{
    const numbers = (value: string): number[] => value.split(/\s+/).map(parseFloat);
    const [startX = 0, startY = 0] = numbers(style["source-endpoint"]);
    const [endX = 0, endY = 0] = numbers(style["target-endpoint"]);
    const start = { x: sourceCentre.x + startX, y: sourceCentre.y + startY };
    const end = { x: targetCentre.x + endX, y: targetCentre.y + endY };
    const along = { x: end.x - start.x, y: end.y - start.y };
    const length = Math.hypot(along.x, along.y);
    const normal = { x: -along.y / length, y: along.x / length };
    const distances = numbers(style["segment-distances"]);
    const segmentPoints = numbers(style["segment-weights"]).map((weight, i) =>
    {
        const distance = distances[i] ?? 0;
        return { x: start.x + weight * along.x + distance * normal.x, y: start.y + weight * along.y + distance * normal.y };
    });
    return [start, ...segmentPoints, end];
}

/**
 * `items.at(index)` (negative counts from the end), failing the test if there is no
 * such item: instead of `items[index]!`, which only fails later with an obscure error.
 */
export function at<T>(items: readonly T[], index: number): T
{
    const item = items.at(index);
    if (item === undefined)
    {
        throw new Error(`no item ${index} of ${items.length}`);
    }
    return item;
}

/** `map.get(key)`, failing the test if the key is missing: instead of `map.get(key)!`. */
export function get<K, V>(map: ReadonlyMap<K, V>, key: K): V
{
    const value = map.get(key);
    if (value === undefined)
    {
        throw new Error(`no entry ${String(key)}`);
    }
    return value;
}

/**
 * A value the test relies on, failing it if the value is null or undefined: instead
 * of `value!`.
 */
export function must<T>(value: T | null | undefined, what: string = "value"): T
{
    if (value === null || value === undefined)
    {
        throw new Error(`${what} is missing`);
    }
    return value;
}
