/** Findet Umwege für Kanten, die nicht in eine dichte Lücke passen, siehe route-geometry.ts. */

import { extentOf } from "../shared/geometry";
import type { Point } from "../shared/geometry";
import type { GraphNode } from "../shared/graph";
import type { RouteGeometry } from "./route-geometry";
import type { Segment } from "./segment";

/** Die Lücke eines Umwegs ist mindestens um diesen Faktor breiter als die dichte... */
const MIN_WIDENING: number = 2;
/** ...und hat Platz für mindestens so viele Striche des Segments. */
const MIN_GAP_STROKES: number = 4;
/** Die unbegrenzten Bereiche außerhalb der äußersten Knoten zählen als so viele Striche breit. */
const OUTER_GAP_STROKES: number = 10;

/** Was {@link findDetours} über die Routen hinaus wissen muss. */
export interface DetourOptions
{
    /** Abstand zwischen benachbarten Strichen (px). */
    spacing: number;
    /** shapeBufferDistance von libavoid; die Umweg-Lücke hält ihn zu den Knoten ein. */
    clearance: number;
    /**
     * Höchstens so viele Umwege, die Segmente mit der längsten Durchfahrt zuerst:
     * Jeder Checkpoint macht den zweiten libavoid-Lauf langsamer.
     */
    maxDetours: number;
}

/** Eine Lücke zwischen Knoten quer zur Achse eines Segments. */
interface Gap
{
    /** Wo die Lücke auf der {@link Segment.positionAxis} des Segments beginnt; kann -Infinity sein. */
    low: number;
    /** Wo sie endet; kann Infinity sein. */
    high: number;
}

/** Ein Segment, das nicht in seine dichte Lücke passt. */
interface Evicted
{
    /** Das Segment, das einen Umweg bekommt. */
    segment: Segment;
    /** Wie breit die dichte Lücke ist (px). */
    room: number;
}

/**
 * Findet Lücken zwischen Knoten, die mehr parallele Kanten nutzen, als hineinpassen. In
 * einer solchen Lücke bleiben die kurzen, lokalen Segmente; für jedes der übrigen wird
 * ein Punkt in der nächsten Lücke gewählt, die über die ganze Länge des Segments frei von
 * Knoten und deutlich breiter ist. Erneutes Routen mit diesen Punkten als Checkpoints
 * verlegt die Kanten dorthin.
 *
 * @param geometry die Routen eines libavoid-Laufs, bevor sie getrennt werden; unverändert
 * @param options  Abstand, Freiraum und die Höchstzahl an Umwegen
 * @returns Kanten-ID -> Checkpoint
 */
export function findDetours(geometry: RouteGeometry, options: DetourOptions): Map<string, Point>
{
    return new DetourFinder(geometry, options).find();
}

/** Die Suche hinter {@link findDetours}, mit der Buchführung über die Lücken, die schon Umwege bekommen haben. */
class DetourFinder
{
    /** Die zu durchsuchenden Routen; werden nie geändert. */
    private readonly geometry: RouteGeometry;
    /** Siehe {@link findDetours}. */
    private readonly options: DetourOptions;
    /** Wie viele Umwege jede Lücke bisher bekommen hat, um sie aufzureihen; Schlüssel aus Achse und Lückengrenzen. */
    private readonly sentToGap: Map<string, number> = new Map<string, number>();

    /**
     * @param geometry die zu durchsuchenden Routen
     * @param options  Abstand, Freiraum und die Höchstzahl an Umwegen
     */
    constructor(geometry: RouteGeometry, options: DetourOptions)
    {
        this.geometry = geometry;
        this.options = options;
    }

    /**
     * Wählt einen Checkpoint für jede Kante, die nicht in ihre Lücke passt: die längsten
     * Segmente zuerst, höchstens `maxDetours`, nur wo eine deutlich breitere Lücke nahe ist.
     *
     * @returns Kanten-ID -> Checkpoint
     */
    find(): Map<string, Point>
    {
        const detours: Map<string, Point> = new Map<string, Point>();
        const evicted: Evicted[] = this.evictedSegments().sort((a: Evicted, b: Evicted) => b.segment.length - a.segment.length);
        for (const { segment, room } of evicted)
        {
            if (detours.size >= this.options.maxDetours)
            {
                break;
            }
            if (detours.has(segment.edgeId))
            {
                continue;
            }
            const gap: Gap | undefined = this.nearestWideGap(segment, room);
            if (!gap)
            {
                continue;
            }
            const position: number = this.takePosition(segment, gap);
            const [from, to]: [number, number] = segment.span;
            const spanCentre: number = (from + to) / 2;
            detours.set(
                segment.edgeId,
                segment.positionAxis === "x" ? { x: position, y: spanCentre } : { x: spanCentre, y: position },
            );
        }
        return detours;
    }

    /**
     * Die nächste freie Position in einer Lücke für einen Umweg, die danach als belegt zählt:
     * Umwege in dieselbe Lücke reihen sich von ihrer Seite zur dichten Lücke hin auf, aber nicht
     * über ihre Mitte hinaus.
     *
     * @param segment das Segment, das einen Umweg bekommt; seine Breite bestimmt den Schritt
     * @param gap     die Lücke, in die es geht, siehe {@link DetourFinder.nearestWideGap}
     * @returns die Position auf der {@link Segment.positionAxis} des Segments
     */
    private takePosition(segment: Segment, gap: Gap): number
    {
        const key: string = `${segment.positionAxis}:${gap.low}:${gap.high}`;
        const count: number = (this.sentToGap.get(key) ?? 0) + 1;
        this.sentToGap.set(key, count);
        const step: number = segment.width + this.options.spacing;
        const centre: number = (gap.low + gap.high) / 2;
        return gap.low > segment.position ?
            Math.min(centre, gap.low + count * step) :
            Math.max(centre, gap.high - count * step);
    }

    /**
     * Die Segmente, die nicht in ihre Lücke passen. Pro Bündel überlappender innerer Segmente
     * bleiben die kürzesten, solange Platz ist; die übrigen werden verdrängt.
     *
     * @returns die verdrängten Segmente mit dem Platz ihrer Lücke, unsortiert
     */
    private evictedSegments(): Evicted[]
    {
        const evicted: Evicted[] = [];
        for (const bundle of this.geometry.overlappingBundles())
        {
            // End-Segmente können ihren Knoten nicht verlassen, daher bekommen nur innere Segmente Umwege
            const movable: Segment[] = bundle.filter((segment: Segment) => segment.movable && segment.ends.length === 0);
            if (movable.length === 0)
            {
                continue;
            }
            const intervals: [number, number][] = movable.map((segment: Segment) => this.geometry.freeInterval(segment));
            const room: number = Math.min(...intervals.map(([, high]: [number, number]) => high)) -
                Math.max(...intervals.map(([low]: [number, number]) => low));
            if (!Number.isFinite(room))
            {
                continue;
            }
            let used: number = 0;
            for (const segment of [...movable].sort((a: Segment, b: Segment) => a.length - b.length))
            {
                const needed: number = segment.width + this.options.spacing;
                if (used + needed <= room)
                {
                    used += needed;
                }
                else
                {
                    evicted.push({ segment, room });
                }
            }
        }
        return evicted;
    }

    /**
     * Die nächste Lücke quer zur Achse des Segments, die über die ganze Länge des Segments frei
     * ist (mit dem Freiraum zu den Knoten) und deutlich breiter als die dichte. Außerhalb der
     * äußersten Knoten ist immer Platz.
     *
     * @param segment     das Segment, das einen Umweg bekommt
     * @param crowdedRoom die Breite seiner dichten Lücke (px)
     * @returns die Lücke (eine unbegrenzte Seite endlich gemacht) oder undefined, wenn keine breit genug ist
     */
    private nearestWideGap(segment: Segment, crowdedRoom: number): Gap | undefined
    {
        const { position }: Segment = segment;
        const stroke: number = segment.width + 1;
        const minWidth: number = Math.max(MIN_WIDENING * crowdedRoom, MIN_GAP_STROKES * stroke);
        const outerWidth: number = OUTER_GAP_STROKES * stroke; // eine endliche ferne Seite für die unbegrenzten äußeren Bereiche
        let best: Gap | undefined = undefined;
        let bestDistance: number = Infinity;
        for (let gap of this.gapsAcross(segment))
        {
            if (gap.high - gap.low < minWidth)
            {
                continue;
            }
            if (gap.low <= position && position <= gap.high)
            {
                continue; // die dichte Lücke selbst
            }
            if (!Number.isFinite(gap.low))
            {
                gap = { low: gap.high - outerWidth, high: gap.high };
            }
            if (!Number.isFinite(gap.high))
            {
                gap = { low: gap.low, high: gap.low + outerWidth };
            }
            const distance: number = position < gap.low ? gap.low - position : position - gap.high;
            if (distance < bestDistance)
            {
                best = gap;
                bestDistance = distance;
            }
        }
        return best;
    }

    /**
     * Die Lücken zwischen den Knoten neben einem Segment, quer zu seiner Achse.
     *
     * @param segment das Segment, in dessen Spanne die Knoten hineinreichen müssen
     * @returns die Lücken von unten nach oben; die erste und letzte sind unbegrenzt
     */
    private gapsAcross(segment: Segment): Gap[]
    {
        const { clearance }: DetourOptions = this.options;
        const blocked: [low: number, high: number][] = this.geometry
            .obstaclesBeside(segment, clearance)
            .map((node: GraphNode) => extentOf(node, segment.positionAxis, clearance))
            .sort((a: [low: number, high: number], b: [low: number, high: number]) => a[0] - b[0]);
        const gaps: Gap[] = [];
        let low: number = -Infinity;
        for (const [start, end] of blocked)
        {
            if (start > low)
            {
                gaps.push({ low, high: start });
            }
            low = Math.max(low, end);
        }
        gaps.push({ low, high: Infinity });
        return gaps;
    }
}
