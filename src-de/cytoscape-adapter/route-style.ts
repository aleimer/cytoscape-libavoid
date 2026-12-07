/**
 * Macht aus Routen `segments`-Kanten-Styles von Cytoscape.
 *
 * Mit `edge-distances: endpoints` und manuellem `source-endpoint` /
 * `target-endpoint` setzt Cytoscape Segmentpunkt i auf
 *   S + w_i * (T - S) + d_i * n,   n = (-(T-S).y, (T-S).x) / |T-S|
 * wobei S / T die manuellen Endpunkte sind (unten start / end). segmentStyleFor()
 * kehrt genau das um: Gewicht w_i und Abstand d_i jedes Segmentpunkts (der
 * Routenpunkte zwischen den Endpunkten).
 */

import { itemAt } from "../shared/errors";
import type { Point } from "../shared/geometry";

/** Der Style-Bypass, mit dem Cytoscape eine Kante entlang einer Route zeichnet. */
export interface EdgeSegmentStyle
{
    /** `round-segments` mit Eckenradius, `segments` ohne. */
    "curve-style": "segments" | "round-segments";
    /** Gewichte und Abstände werden zwischen den manuellen Endpunkten gemessen, nicht zwischen den Knotenmitten. */
    "edge-distances": "endpoints";
    /** Wo die Linie beginnt, relativ zur Mitte des Quellknotens, z. B. `20px -15px`. */
    "source-endpoint": string;
    /** Wo die Linie endet, relativ zur Mitte des Zielknotens. */
    "target-endpoint": string;
    /**
     * Für jeden Segmentpunkt: wie weit er entlang der Linie vom Anfang zum Ende liegt (0 bis 1), durch Leerzeichen getrennt.
     */
    "segment-weights": string;
    /** Für jeden Segmentpunkt: wie weit er neben dieser Linie liegt (px), durch Leerzeichen getrennt. */
    "segment-distances": string;
    /** Der Eckenradius (px), mit `round-segments`. */
    "segment-radii"?: number;
    /** Ecken sind Bögen mit `segment-radii`. */
    "radius-type"?: "arc-radius";
    /** Verschiebt das Label von dort, wo Cytoscape es hinsetzt, siehe `labelPosition`. */
    "text-margin-x"?: number;
    /** Verschiebt das Label von dort, wo Cytoscape es hinsetzt, siehe `labelPosition`. */
    "text-margin-y"?: number;
}

/** Jede Eigenschaft, die {@link segmentStyleFor} setzen kann, um sie wieder zu entfernen. */
export const SEGMENT_STYLE_PROPERTIES: ReadonlyArray<keyof EdgeSegmentStyle> = [
    "curve-style",
    "edge-distances",
    "source-endpoint",
    "target-endpoint",
    "segment-weights",
    "segment-distances",
    "segment-radii",
    "radius-type",
    "text-margin-x",
    "text-margin-y",
];

/** Wie Routen gezeichnet werden: die gleichnamigen Optionen von `cy.libavoid()`. */
export interface EdgeStyleOptions
{
    /** 0 = spitze Ecken, > 0 = abgerundete Ecken mit diesem Radius (px). */
    cornerRadius: number;
    /**
     * `'middle'`: wo Cytoscape Labels von Segment-Kanten hinsetzt, bei Routen mit ungerader
     * Zahl von Knicken eine Ecke. `'longest-segment'`: die Mitte des längsten Segments, ein
     * waagrechtes, wenn es mindestens halb so lang ist. Ersetzt `text-margin-x` / `-y`.
     */
    labelPosition: "middle" | "longest-segment";
}

/** Gilt für die Optionen, die {@link segmentStyleFor} nicht bekommt. */
const DEFAULT_STYLE_OPTIONS: EdgeStyleOptions = { cornerRadius: 0, labelPosition: "middle" };

/** Style-Werte in px werden auf 1/STYLE_PRECISION px gerundet. */
const STYLE_PRECISION: number = 10000;
/** Routen, deren Anfang und Ende näher beieinander liegen (quadriert, px²), lassen sich nicht als Segmente ausdrücken. */
const MIN_LENGTH_SQUARED: number = 1e-6;

/**
 * Eine Zahl als Text für einen Style-Wert.
 *
 * @param value     eine beliebige Zahl
 * @param precision die Zahl wird auf 1/precision gerundet
 * @returns die gerundete Zahl als Text
 */
const formatNumber: (value: number, precision?: number) => string = (
    value: number,
    precision: number = STYLE_PRECISION,
): string => String(Math.round(value * precision) / precision);

/**
 * Der `segments`-Style, mit dem Cytoscape eine Kante entlang `route` zeichnet: Die
 * Endpunkte werden zu `source-endpoint` / `target-endpoint` relativ zu den Knotenmitten,
 * die Punkte dazwischen zu Segment-Gewichten und -Abständen (siehe Anfang dieser Datei).
 * Setzt nur, wo die Linie verläuft (und mit den Optionen ihre Ecken und die
 * Label-Position). Farbe, Breite und Pfeile bleiben die des Stylesheets.
 *
 * @param route        Routenpunkte inkl. beider Endpunkte, in Modellkoordinaten
 * @param sourceCentre Position des Quellknotens
 * @param targetCentre Position des Zielknotens
 * @param options      Eckenradius und Label-Position, fehlende nutzen {@link DEFAULT_STYLE_OPTIONS}
 * @returns Style-Bypass oder null, wenn die Route weniger als zwei Punkte hat oder Anfang und Ende zusammenfallen
 */
export function segmentStyleFor(
    route: readonly Point[] | null | undefined,
    sourceCentre: Point,
    targetCentre: Point,
    options: Partial<EdgeStyleOptions> = {},
): EdgeSegmentStyle | null
{
    const { cornerRadius, labelPosition }: EdgeStyleOptions = { ...DEFAULT_STYLE_OPTIONS, ...options };
    const start: Point | undefined = route?.[0];
    const end: Point | undefined = route?.[route.length - 1];
    if (!route || !start || !end || route.length < 2)
    {
        return null;
    }
    const along: Point = { x: end.x - start.x, y: end.y - start.y };
    const lengthSquared: number = along.x * along.x + along.y * along.y;
    if (lengthSquared < MIN_LENGTH_SQUARED)
    {
        return null;
    }
    const length: number = Math.sqrt(lengthSquared);
    const normal: Point = { x: -along.y / length, y: along.x / length };
    /**
     * ein Gewicht ist ein Bruchteil der Länge. Auf 1/p gerundet, verschiebt es den Punkt also um bis
     * zu Länge/(2p) px: eine Zehnerpotenz >= Länge * STYLE_PRECISION hält das innerhalb der
     * Rundung der px-Werte, auch bei langen Kanten
     */
    const weightPrecision: number = 10 ** Math.ceil(Math.log10(length * STYLE_PRECISION));

    // Cytoscape braucht mindestens einen Segmentpunkt, also bekommt eine gerade Route einen in der Mitte
    const segmentPoints: Point[] = route.length > 2 ?
        route.slice(1, -1) :
        [{ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }];
    const weights: string[] = [];
    const distances: string[] = [];
    for (const point of segmentPoints)
    {
        const fromStart: Point = { x: point.x - start.x, y: point.y - start.y };
        weights.push(formatNumber((fromStart.x * along.x + fromStart.y * along.y) / lengthSquared, weightPrecision));
        distances.push(formatNumber(fromStart.x * normal.x + fromStart.y * normal.y));
    }

    const style: EdgeSegmentStyle = {
        "curve-style": cornerRadius > 0 ? "round-segments" : "segments",
        "edge-distances": "endpoints",
        "source-endpoint": `${formatNumber(start.x - sourceCentre.x)}px ${formatNumber(start.y - sourceCentre.y)}px`,
        "target-endpoint": `${formatNumber(end.x - targetCentre.x)}px ${formatNumber(end.y - targetCentre.y)}px`,
        "segment-weights": weights.join(" "),
        "segment-distances": distances.join(" "),
    };
    if (cornerRadius > 0)
    {
        style["segment-radii"] = cornerRadius;
        style["radius-type"] = "arc-radius";
    }
    if (labelPosition === "longest-segment")
    {
        const offset: Point = labelOffset(route, segmentPoints);
        style["text-margin-x"] = Math.round(offset.x * 100) / 100;
        style["text-margin-y"] = Math.round(offset.y * 100) / 100;
    }
    return style;
}

/**
 * Von dort, wo Cytoscape das Label einer Segment-Kante hinsetzt, zur Mitte des längsten
 * Segments der Route (ein waagrechtes, wenn es mindestens halb so lang ist). Cytoscape
 * nimmt den mittleren Segmentpunkt, bei gerader Anzahl die Mitte zwischen den beiden
 * mittleren (bei abgerundeten Ecken einen Punkt auf dem Bogen in der Nähe, was hier
 * ignoriert wird).
 *
 * @param points        die ganze Route, inkl. beider Endpunkte
 * @param segmentPoints die Punkte zwischen den Endpunkten, wie Cytoscape sie setzt
 * @returns der Versatz für `text-margin-x` / `-y`, (0, 0), wenn nichts zu verschieben ist
 */
export function labelOffset(points: readonly Point[], segmentPoints: readonly Point[]): Point
{
    const count: number = segmentPoints.length;
    const a: Point | undefined = segmentPoints[Math.floor((count - 1) / 2)];
    const b: Point | undefined = segmentPoints[Math.floor(count / 2)];
    if (!a || !b)
    {
        return { x: 0, y: 0 };
    }
    const cytoscapeLabelPoint: Point = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

    let longest: [Point, Point] | undefined = undefined;
    let longestHorizontal: [Point, Point] | undefined = undefined;
    const lengthOf: (segment: [Point, Point] | undefined) => number = (segment: [Point, Point] | undefined): number =>
        segment ? Math.hypot(segment[1].x - segment[0].x, segment[1].y - segment[0].y) : 0;
    for (let i: number = 1; i < points.length; i++)
    {
        const segment: [Point, Point] = [itemAt(points, i - 1), itemAt(points, i)];
        if (lengthOf(segment) > lengthOf(longest))
        {
            longest = segment;
        }
        if (segment[0].y === segment[1].y && lengthOf(segment) > lengthOf(longestHorizontal))
        {
            longestHorizontal = segment;
        }
    }
    const chosen: [Point, Point] | undefined = lengthOf(longestHorizontal) >= lengthOf(longest) / 2 ?
        longestHorizontal :
        longest;
    if (!chosen)
    {
        return { x: 0, y: 0 };
    }
    const centre: Point = { x: (chosen[0].x + chosen[1].x) / 2, y: (chosen[0].y + chosen[1].y) / 2 };
    return { x: centre.x - cytoscapeLabelPoint.x, y: centre.y - cytoscapeLabelPoint.y };
}
