/** Misst Routen, um verschiedene Routings desselben Modells zu vergleichen. */

import type { Point } from "../shared/geometry";
import type { GraphModel } from "../shared/graph";
import { RouteGeometry } from "./route-geometry";

/** Wie gut ein Satz Routen ist: von allem ist weniger besser. */
export interface RouteQuality
{
    /** Länge, auf der Striche verschiedener Kanten übereinanderliegen (px). */
    overlapLength: number;
    /** Kreuzungen von Segmenten verschiedener Kanten. */
    crossings: number;
    /** Gesamtlänge der Routen (px). */
    length: number;
}

/**
 * Misst die orthogonalen Routen einer Geometrie.
 *
 * @param geometry die zu messenden Routen; sie werden nicht geändert
 * @returns ihre Überlappungen, Kreuzungen und Länge
 */
export function measureGeometry(geometry: RouteGeometry): RouteQuality
{
    let overlapLength: number = 0;
    let crossings: number = 0;
    let length: number = 0;
    for (const segment of geometry.segments)
    {
        length += segment.length;
        for (const near of geometry.overlapping(segment))
        {
            overlapLength += segment.overlapLength(near) / 2; // jedes Paar wird zweimal gesehen
        }
        if (segment.positionAxis === "x")
        {
            const [from, to]: [number, number] = segment.span;
            for (const horizontal of geometry.segmentsBetween("y", from, to))
            {
                if (segment.crosses(horizontal))
                {
                    crossings++;
                }
            }
        }
    }
    return { overlapLength, crossings, length };
}

/**
 * {@link measureGeometry} für einfache Routen.
 *
 * @param routes Kanten-ID -> Routenpunkte
 * @param model  der Graph, zu dem die Routen gehören, für Kantenbreiten und Knoten
 * @returns ihre Überlappungen, Kreuzungen und Länge
 */
export function measureRoutes(routes: ReadonlyMap<string, readonly Point[]>, model: GraphModel): RouteQuality
{
    return measureGeometry(new RouteGeometry(routes, model));
}
