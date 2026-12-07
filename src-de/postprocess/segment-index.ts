/** Räumlicher Index von Segmenten, damit benachbarte Segmente gefunden werden, ohne alle Paare zu vergleichen. */

import { itemAt } from "../shared/errors";
import type { Axis } from "../shared/geometry";
import type { Segment } from "./segment";
import { roundCoordinate } from "./simplify";

/**
 * Segmente, nach Achse und Position in Fächer einsortiert, damit die Segmente nahe einer
 * Position gefunden werden, ohne alle Paare zu vergleichen. Segmente werden nur über den
 * Index verschoben, sodass er nie veraltet.
 */
export class SegmentIndex
{
    /**
     * Der breiteste Strich: Segmente, die weiter auseinanderliegen als seine halbe plus ihre eigene halbe Breite, können sich
     * nicht berühren.
     */
    readonly widestStroke: number;
    /** Fachbreite (px): breiter als jeder Strich, sodass eine Suche nach Überlappungen nur wenige Fächer ansieht. */
    private readonly bucketSize: number;
    /** Fachschlüssel (Achse und Fachnummer, siehe {@link SegmentIndex.key}) -> die Segmente darin. */
    private readonly buckets: Map<string, Set<Segment>> = new Map<string, Set<Segment>>();

    /** @param segments alle zu indexierenden Segmente. Sie werden nur über {@link SegmentIndex.move} verschoben */
    constructor(segments: readonly Segment[])
    {
        this.widestStroke = segments.reduce((max: number, segment: Segment) => Math.max(max, segment.width), 0);
        this.bucketSize = this.widestStroke + 1;
        for (const segment of segments)
        {
            this.add(segment);
        }
    }

    /**
     * Segmente auf einer Achse, die zwischen zwei Koordinaten liegen. Es werden ganze Fächer
     * zurückgegeben, daher liegen manche bis zu einem Fach außerhalb: Aufrufer prüfen genau.
     *
     * @param axis die {@link Segment.positionAxis} der gesuchten Segmente
     * @param low  die kleinste Position
     * @param high die größte Position
     * @returns die Segmente, in keiner bestimmten Reihenfolge
     */
    segmentsBetween(axis: Axis, low: number, high: number): Segment[]
    {
        const found: Segment[] = [];
        const last: number = this.bucketOf(high);
        for (let bucket: number = this.bucketOf(low); bucket <= last; bucket++)
        {
            for (const segment of this.buckets.get(`${axis}${bucket}`) ?? [])
            {
                found.push(segment);
            }
        }
        return found;
    }

    /**
     * Segmente anderer Kanten, deren Striche ein Segment überlappen, siehe {@link Segment.overlapLength}.
     *
     * @param segment das Segment, mit dem verglichen wird
     * @returns die überlappenden Segmente, ohne `segment` selbst
     */
    overlapping(segment: Segment): Segment[]
    {
        const reach: number = (segment.width + this.widestStroke) / 2;
        const { position }: Segment = segment;
        return this.segmentsBetween(segment.positionAxis, position - reach, position + reach).filter(
            (near: Segment) => segment.overlapLength(near) > 0,
        );
    }

    /**
     * Verschiebt ein Segment auf eine neue Position auf seiner Achse, gerundet mit {@link roundCoordinate}.
     * Beide Punkte bewegen sich, sodass sich die Nachbarsegmente entsprechend dehnen.
     *
     * @param segment  ein indexiertes Segment
     * @param position die neue Position auf der {@link Segment.positionAxis}
     */
    move(segment: Segment, position: number): void
    {
        this.remove(segment);
        const { route, startIndex, positionAxis }: Segment = segment;
        const rounded: number = roundCoordinate(position);
        route[startIndex] = { ...itemAt(route, startIndex), [positionAxis]: rounded };
        route[startIndex + 1] = { ...itemAt(route, startIndex + 1), [positionAxis]: rounded };
        this.add(segment);
    }

    /**
     * @param position eine Position auf einer beliebigen Achse
     * @returns die Nummer des Fachs, in das sie fällt
     */
    private bucketOf(position: number): number
    {
        return Math.floor(position / this.bucketSize);
    }

    /**
     * @param segment ein indexiertes Segment
     * @returns der Schlüssel des Fachs, in dem es jetzt liegt, z. B. `x12`
     */
    private key(segment: Segment): string
    {
        return `${segment.positionAxis}${this.bucketOf(segment.position)}`;
    }

    /** @param segment wird in das Fach seiner aktuellen Position gelegt */
    private add(segment: Segment): void
    {
        const key: string = this.key(segment);
        let bucket: Set<Segment> | undefined = this.buckets.get(key);
        if (!bucket)
        {
            this.buckets.set(key, bucket = new Set());
        }
        bucket.add(segment);
    }

    /** @param segment wird aus dem Fach seiner aktuellen Position genommen, bevor es sich bewegt */
    private remove(segment: Segment): void
    {
        this.buckets.get(this.key(segment))?.delete(segment);
    }
}
