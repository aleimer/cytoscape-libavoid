// Gemeinsame Test-Hilfen, selbst keine Tests: node:test führt *.test.ts aus, Karma nur test/unit/**/*.spec.ts.
import cytoscape from "cytoscape";
import type { Core, ElementDefinition, NodeSingular } from "cytoscape";
import type { GraphNode, Point } from "../src";
import type { EdgeSegmentStyle } from "../src/cytoscape-adapter/route-style";

/** Ein achsenparalleles Rechteck, gegeben durch seine Ränder, x1 <= x2 und y1 <= y2. */
export interface Rect
{
    /** Der linke Rand. */
    x1: number;
    /** Der rechte Rand. */
    x2: number;
    /** Der obere Rand. */
    y1: number;
    /** Der untere Rand. */
    y2: number;
}

/** Die Bounding Box eines Knotens, auf jeder Seite um padding erweitert. */
export const box = (node: GraphNode, padding = 0): Rect => ({
    x1: node.x - node.width / 2 - padding,
    x2: node.x + node.width / 2 + padding,
    y1: node.y - node.height / 2 - padding,
    y2: node.y + node.height / 2 + padding,
});

/** Kreuzt das achsenparallele Segment a-b das offene Innere von r? */
export function segmentHitsRect(a: Point, b: Point, r: Rect): boolean
{
    const x1 = Math.min(a.x, b.x);
    const x2 = Math.max(a.x, b.x);
    const y1 = Math.min(a.y, b.y);
    const y2 = Math.max(a.y, b.y);
    return x1 < r.x2 && x2 > r.x1 && y1 < r.y2 && y2 > r.y1;
}

/** Ein Headless-Cytoscape-Graph mit Knoten von 40 x 40 px und Taxi-Kanten von 3 px. */
export function createCy(elements: ElementDefinition[]): Core
{
    return cytoscape({
        headless: true,
        styleEnabled: true,
        layout: { name: "preset" }, // das Standard-Layout 'null' würde jeden Knoten auf (0, 0) setzen
        elements,
        style: [
            { selector: "node", style: { width: 40, height: 40, shape: "rectangle" } },
            { selector: "edge", style: { width: 3, "curve-style": "taxi" } },
        ],
    });
}

/** Zwei Knoten a und b mit einem Hindernis c dazwischen, Kante ab. */
export const obstacleElements = (): ElementDefinition[] => [
    { data: { id: "a" }, position: { x: 0, y: 0 } },
    { data: { id: "b" }, position: { x: 300, y: 0 } },
    { data: { id: "c" }, position: { x: 150, y: 0 } },
    { data: { id: "ab", source: "a", target: "b" } },
];

/**
 * Headless-Cytoscape hat keine Maus, daher wird das Greifen über das private Flag
 * und das `grab`-Event nachgestellt, das der Renderer auslöst. Loslassen löst kein
 * `free` aus. Die Tests senden es selbst, wo es auf das Loslassen ankommt.
 */
export function setGrabbed(node: NodeSingular, grabbed: boolean): void
{
    (node as unknown as { _private: { grabbed: boolean; }; })._private.grabbed = grabbed;
    if (grabbed)
    {
        node.emit("grab");
    }
}

/** Erfüllt sich nach ms Millisekunden, damit verzögertes Routing laufen kann. */
export const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Zählt die `avoidrouted`-Events eines Graphen. */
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
 * Wo Cytoscape eine Kante mit diesem `segments`-Style zeichnet: die absoluten Punkte
 * der Linie, vom Quell- zum Zielende. Die Umkehrung von segmentStyleFor(), um zu
 * prüfen, dass der Style die Route zeichnet, aus der er entstanden ist.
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
 * `items.at(index)` (negative Werte zählen vom Ende), lässt den Test scheitern, wenn es das
 * Element nicht gibt: statt `items[index]!`, das erst später mit einem unklaren Fehler scheitert.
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

/** `map.get(key)`, lässt den Test scheitern, wenn der Schlüssel fehlt: statt `map.get(key)!`. */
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
 * Ein Wert, auf den sich der Test verlässt. Lässt ihn scheitern, wenn der Wert null oder
 * undefined ist: statt `value!`.
 */
export function must<T>(value: T | null | undefined, what: string = "value"): T
{
    if (value === null || value === undefined)
    {
        throw new Error(`${what} is missing`);
    }
    return value;
}
