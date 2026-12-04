/** Schiebt parallele Segmente auseinander, die übereinanderliegen, siehe route-geometry.ts. */

import { itemAt } from "../shared/errors";
import type { Point } from "../shared/geometry";
import type { GraphModel } from "../shared/graph";
import { RouteGeometry } from "./route-geometry";
import { MIN_SHARED_LENGTH } from "./segment";
import type { Segment } from "./segment";

/** Höchstens so viele Runden über alle Bündel; das Verschieben eines Bündels kann neue Überlappungen erzeugen. */
const MAX_PASSES: number = 4;
/**
 * Ein Bündel, das nicht passt, wird in Schritten von 1/SQUEEZE_STEPS seiner idealen Breite
 * gestaucht, bis hinunter zu {@link MIN_SQUEEZE_STEPS} davon; darunter bleibt es, wie es ist.
 */
const SQUEEZE_STEPS: number = 10;
/** Die stärkste Stauchung eines Bündels, in Schritten von 1/{@link SQUEEZE_STEPS}. */
const MIN_SQUEEZE_STEPS: number = 2;

/**
 * Schiebt parallele Segmente verschiedener Kanten auseinander, deren Striche sich überlappen.
 * Nur orthogonale Routen; andere Segmente bleiben, wie sie sind.
 *
 * @param geometry die Routen; werden direkt geändert
 * @param spacing  Abstand zwischen benachbarten Strichen (px)
 */
export function separateOverlaps(geometry: RouteGeometry, spacing: number): void
{
    new OverlapSeparator(geometry, spacing).separate();
}

/**
 * {@link separateOverlaps} für einfache Routen.
 *
 * @param routes  Kanten-ID -> Routenpunkte; unverändert
 * @param model   der Graph, zu dem die Routen gehören, für Kantenbreiten und Knoten
 * @param spacing Abstand zwischen benachbarten Strichen (px)
 * @returns getrennte Kopien der Routen
 */
export function separatedRoutes(
    routes: ReadonlyMap<string, readonly Point[]>,
    model: GraphModel,
    spacing: number,
): Map<string, Point[]>
{
    const geometry: RouteGeometry = new RouteGeometry(routes, model);
    separateOverlaps(geometry, spacing);
    return geometry.routes;
}

/** Die Arbeit hinter {@link separateOverlaps}. */
class OverlapSeparator
{
    /** Die zu ändernden Routen. */
    private readonly geometry: RouteGeometry;
    /** Abstand zwischen benachbarten Strichen (px). */
    private readonly spacing: number;

    /**
     * @param geometry die zu ändernden Routen
     * @param spacing  Abstand zwischen benachbarten Strichen (px)
     */
    constructor(geometry: RouteGeometry, spacing: number)
    {
        this.geometry = geometry;
        this.spacing = spacing;
    }

    /**
     * Schiebt jedes überlappende Bündel auseinander, wo das die Überlappungen verringert, in
     * bis zu {@link MAX_PASSES} Durchgängen, bis einer nichts mehr ändert. Ändert die Geometrie direkt.
     */
    separate(): void
    {
        for (let pass: number = 0; pass < MAX_PASSES; pass++)
        {
            let improved: boolean = false;
            for (const bundle of this.geometry.overlappingBundles())
            {
                if (!bundle.some((segment: Segment) => segment.movable))
                {
                    continue;
                }
                if (this.separateBundle(bundle))
                {
                    improved = true;
                }
            }
            if (!improved)
            {
                break;
            }
        }
    }

    /**
     * Schiebt ein Bündel auseinander, wenn das die Überlappungen um es herum verringert, sonst zurück.
     *
     * @param bundle überlappende Segmente, siehe {@link RouteGeometry.overlappingBundles}; wird direkt sortiert
     * @returns true, wenn das Bündel verschoben wurde
     */
    private separateBundle(bundle: Segment[]): boolean
    {
        bundle.sort(compareInBundle);
        const positions: number[] | undefined = this.spreadPositions(bundle);
        if (!positions)
        {
            return false;
        }
        const affected: Set<Segment> = this.geometry.withRouteNeighbours(bundle);
        const before: number = this.geometry.overlapLengthOf(affected);
        const previous: number[] = bundle.map((segment: Segment) => segment.position);
        this.moveBundle(bundle, positions);
        // ein Gewinn, der kürzer ist als sich berührende Ecken, zählt nicht
        if (this.geometry.overlapLengthOf(affected) < before - MIN_SHARED_LENGTH)
        {
            return true;
        }
        this.moveBundle(bundle, previous);
        return false;
    }

    /**
     * Verschiebt die beweglichen Segmente eines Bündels; feste bleiben.
     *
     * @param bundle    die Segmente
     * @param positions eine neue Position für jedes, in derselben Reihenfolge
     */
    private moveBundle(bundle: Segment[], positions: number[]): void
    {
        bundle.forEach((segment: Segment, i: number) =>
        {
            if (segment.movable)
            {
                this.geometry.move(segment, itemAt(positions, i));
            }
        });
    }

    /**
     * Neue Positionen für ein Bündel, nach Breite und Abstand um seine aktuelle Mitte verteilt
     * und innerhalb des freien Intervalls jedes Segments gehalten. Rechnet nur; nichts bewegt sich.
     *
     * @param bundle die Segmente, in ihrer Reihenfolge quer zur Achse
     * @returns eine Position für jedes, so wenig wie möglich gestaucht; undefined, wenn selbst
     *   die am stärksten gestauchte Verteilung nicht passt
     */
    private spreadPositions(bundle: Segment[]): number[] | undefined
    {
        const offsets: number[] = [0];
        for (let i: number = 1; i < bundle.length; i++)
        {
            offsets.push(itemAt(offsets, i - 1) + (itemAt(bundle, i - 1).width + itemAt(bundle, i).width) / 2 + this.spacing);
        }
        const span: number = itemAt(offsets, offsets.length - 1);
        const centre: number = bundle.reduce((sum: number, segment: Segment) => sum + segment.position, 0) / bundle.length;
        const intervals: [number, number][] = bundle.map((segment: Segment) => this.geometry.freeInterval(segment));

        // die volle Verteilung, wenn sie passt, sonst so wenig wie möglich gestaucht
        for (let steps: number = SQUEEZE_STEPS; steps >= MIN_SQUEEZE_STEPS; steps--)
        {
            const squeeze: number = steps / SQUEEZE_STEPS;
            const wanted: number[] = offsets.map((offset: number) => centre + (offset - span / 2) * squeeze);
            let shiftLow: number = -Infinity;
            let shiftHigh: number = Infinity;
            intervals.forEach(([low, high]: [number, number], i: number) =>
            {
                shiftLow = Math.max(shiftLow, low - itemAt(wanted, i));
                shiftHigh = Math.min(shiftHigh, high - itemAt(wanted, i));
            });
            if (shiftLow <= shiftHigh)
            {
                const shift: number = Math.min(shiftHigh, Math.max(shiftLow, 0));
                return wanted.map((position: number) => position + shift);
            }
        }
        return undefined;
    }
}

/**
 * Reihenfolge der Segmente eines Bündels quer zur Achse. Segmente behalten die Reihenfolge
 * von libavoid; Segmente auf derselben Linie werden danach geordnet, wohin ihre Nachbarn
 * führen, sodass ein Segment, dessen Nachbarn zu kleineren Koordinaten führen, zuerst kommt.
 *
 * @param a ein Segment des Bündels
 * @param b ein anderes
 * @returns negativ, wenn `a` zuerst kommt, positiv, wenn `b`; bei Gleichstand entscheidet die Kanten-ID
 */
function compareInBundle(a: Segment, b: Segment): number
{
    // -2 … 2: wohin die Nachbarn des Segments führen, relativ zu seiner Position
    const lean: (segment: Segment) => number = (segment: Segment): number =>
    {
        const { position }: Segment = segment;
        const before: number = segment.route[segment.startIndex - 1]?.[segment.positionAxis] ?? position;
        const after: number = segment.route[segment.startIndex + 2]?.[segment.positionAxis] ?? position;
        return Math.sign(before - position) + Math.sign(after - position);
    };
    return a.position - b.position || lean(a) - lean(b) || a.edgeId.localeCompare(b.edgeId);
}
