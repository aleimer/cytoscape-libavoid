/**
 * Nachbearbeitung der Routen, die libavoid zurückgibt. libavoid hält einen Freiraum
 * (shapeBufferDistance) um Knoten ein und schiebt keine Segmente hinein; wo sich viele
 * Kanten eine enge Lücke zwischen Knoten teilen, legt es sie deshalb auf dieselbe Linie.
 * Diese Schritte arbeiten auf einer RouteGeometry, um damit umzugehen:
 *
 * - findDetours() (detour-finder.ts) findet Lücken zwischen Knoten, die mehr Kanten
 *   nutzen, als hineinpassen, und wählt für die Kanten, die nur durchlaufen, Checkpoints
 *   in breiteren Lücken; erneutes Routen durch sie verlegt die Kanten dorthin.
 * - separateOverlaps() (overlap-separator.ts) schiebt die übrigen überlappenden
 *   Segmente nach ihren Breiten auseinander, nutzt dafür bei Bedarf einen Teil des
 *   Freiraums, dringt aber nie in einen Knoten ein. Das erste und letzte Segment einer
 *   Route gleiten nur entlang der Knotenseite, an der sie enden, sodass Kanten, die sich
 *   den Pin in der Mitte einer Seite teilen, entlang der Seite aufgefächert werden. Ein
 *   senkrechtes Segment seitlich zu verschieben, dehnt nur seine waagrechten Nachbarn
 *   (und umgekehrt), sodass Routen orthogonal bleiben.
 * - centreWidestEdges() (widest-edge-centring.ts) verschiebt die breiteste Kante auf
 *   einer Knotenseite mit mehr als zwei Kantenenden in die Mitte der Seite.
 * - measureGeometry() (route-quality.ts) misst Überlappungen, Kreuzungen und Länge,
 *   um Routings zu vergleichen.
 */

import { defined, itemAt } from "../shared/errors";
import { extentOf, otherAxis } from "../shared/geometry";
import type { Axis, Point } from "../shared/geometry";
import { isObstacle } from "../shared/graph";
import type { GraphModel, GraphNode } from "../shared/graph";
import { NODE_MARGIN, Segment } from "./segment";
import type { SegmentEnd } from "./segment";
import { SegmentIndex } from "./segment-index";

/** In Segmente zerlegte Routen, mit einem räumlichen Index und den Abfragen, die die Nachbearbeitungsschritte teilen. */
export class RouteGeometry
{
    /** Der Graph, zu dem die Routen gehören. */
    readonly model: GraphModel;
    /** Eine Kopie der Routen; das Verschieben von Segmenten ändert sie, die Eingabe bleibt, wie sie ist. */
    readonly routes: Map<string, Point[]>;
    /** Alle orthogonalen Segmente von {@link RouteGeometry.routes}, siehe {@link Segment.splitRoutes}. */
    readonly segments: readonly Segment[];
    /** Findet Segmente nach Position; jedes Verschieben läuft über ihn. */
    private readonly spatialIndex: SegmentIndex;
    /** Die Segmente jeder Route, um die Nachbarn eines Segments in seiner Route zu finden. */
    private readonly segmentsByRoute: Map<Point[], Segment[]> = new Map<Point[], Segment[]>();

    /**
     * @param routes Kanten-ID -> Routenpunkte; kopiert, nicht geändert
     * @param model  der Graph, zu dem die Routen gehören, für Kantenbreiten und Knoten
     */
    constructor(routes: ReadonlyMap<string, readonly Point[]>, model: GraphModel)
    {
        this.model = model;
        this.routes = new Map(
            [...routes].map((
                [edgeId, points]: [string, readonly Point[]],
            ) => [edgeId, points.map((point: Point) => ({ ...point }))]),
        );
        this.segments = Segment.splitRoutes(this.routes, model);
        this.spatialIndex = new SegmentIndex(this.segments);
        for (const segment of this.segments)
        {
            this.segmentsByRoute.set(segment.route, [...(this.segmentsByRoute.get(segment.route) ?? []), segment]);
        }
    }

    /**
     * Segmente anderer Kanten, deren Striche ein Segment überlappen, siehe {@link SegmentIndex.overlapping}.
     *
     * @param segment eines der {@link RouteGeometry.segments}
     * @returns die überlappenden Segmente
     */
    overlapping(segment: Segment): Segment[]
    {
        return this.spatialIndex.overlapping(segment);
    }

    /**
     * Gesamtlänge, auf der einige Segmente Segmente anderer Kanten überlappen. Ein Paar aus
     * zwei übergebenen Segmenten zählt doppelt.
     *
     * @param segments Segmente dieser Geometrie
     * @returns die aufsummierte {@link Segment.overlapLength} (px)
     */
    overlapLengthOf(segments: Iterable<Segment>): number
    {
        let total: number = 0;
        for (const segment of segments)
        {
            for (const near of this.spatialIndex.overlapping(segment))
            {
                total += segment.overlapLength(near);
            }
        }
        return total;
    }

    /**
     * Einige Segmente und ihre Nachbarn in ihren Routen: Ein Segment quer zu seiner Achse zu
     * verschieben, dehnt seine Nachbarn, also sind sie mitbetroffen.
     *
     * @param segments Segmente dieser Geometrie
     * @returns ein neues Set mit `segments` und ihren Nachbarn
     */
    withRouteNeighbours(segments: Iterable<Segment>): Set<Segment>
    {
        const affected: Set<Segment> = new Set<Segment>(segments);
        for (const segment of [...affected])
        {
            for (const neighbour of this.segmentsByRoute.get(segment.route) ?? [])
            {
                if (Math.abs(neighbour.startIndex - segment.startIndex) === 1)
                {
                    affected.add(neighbour);
                }
            }
        }
        return affected;
    }

    /**
     * Segmente auf einer Achse, die zwischen zwei Koordinaten liegen, und ein paar knapp
     * außerhalb: Aufrufer prüfen genau. Siehe {@link SegmentIndex.segmentsBetween}.
     *
     * @param axis die {@link Segment.positionAxis} der gesuchten Segmente
     * @param low  die kleinste Position
     * @param high die größte Position
     * @returns die Segmente, in keiner bestimmten Reihenfolge
     */
    segmentsBetween(axis: Axis, low: number, high: number): Segment[]
    {
        return this.spatialIndex.segmentsBetween(axis, low, high);
    }

    /**
     * Verschiebt ein Segment auf eine neue Position auf seiner Achse; seine Nachbarsegmente dehnen sich.
     *
     * @param segment  eines der {@link RouteGeometry.segments}
     * @param position die neue Position, z. B. innerhalb von {@link RouteGeometry.freeInterval}
     */
    move(segment: Segment, position: number): void
    {
        this.spatialIndex.move(segment, position);
    }

    /**
     * Gruppen von Segmenten, die sich überlappen, direkt oder über andere Segmente der Gruppe.
     *
     * @returns die Gruppen mit mindestens zwei Segmenten; jedes Segment ist in höchstens einer Gruppe
     */
    overlappingBundles(): Segment[][]
    {
        const bundleOf: Map<Segment, Segment[]> = new Map<Segment, Segment[]>();
        const bundles: Segment[][] = [];
        for (const start of this.segments)
        {
            if (bundleOf.has(start))
            {
                continue;
            }
            const bundle: Segment[] = [start];
            bundleOf.set(start, bundle);
            for (let i: number = 0; i < bundle.length; i++)
            {
                for (const near of this.spatialIndex.overlapping(itemAt(bundle, i)))
                {
                    if (bundleOf.has(near))
                    {
                        continue;
                    }
                    bundleOf.set(near, bundle);
                    bundle.push(near);
                }
            }
            if (bundle.length > 1)
            {
                bundles.push(bundle);
            }
        }
        return bundles;
    }

    /**
     * Die Hindernisse neben einem Segment: Es quer zu seiner Achse zu verschieben, würde sie treffen.
     *
     * @param segment   das Segment
     * @param clearance wird vor der Prüfung um jeden Knoten ergänzt
     * @returns die Hindernisse, die in die {@link Segment.span} des Segments hineinreichen, um `clearance` vergrößert
     */
    obstaclesBeside(segment: Segment, clearance: number): GraphNode[]
    {
        const along: Axis = otherAxis(segment.positionAxis);
        const [from, to]: [number, number] = segment.span;
        return this.model.nodes.filter((node: GraphNode) =>
        {
            if (!isObstacle(node))
            {
                return false;
            }
            const [low, high]: [low: number, high: number] = extentOf(node, along, clearance);
            return high > from && low < to;
        });
    }

    /**
     * Wo ein Segment entlang seiner Achse liegen darf, ohne in einen Knoten einzudringen, ohne
     * seine Nachbarsegmente umzukehren und ohne über die Segmente dahinter hinauszugehen. End-Segmente
     * bleiben außerdem auf der Seite ihres Knotens. Feste Segmente bleiben, wo sie sind; eines,
     * das schon näher an einem Knoten liegt als {@link NODE_MARGIN}, darf sich nur von ihm entfernen.
     *
     * @param segment eines der {@link RouteGeometry.segments}
     * @returns `[low, high]` auf der {@link Segment.positionAxis}; kann unbegrenzt sein (±Infinity)
     */
    freeInterval(segment: Segment): [number, number]
    {
        const { positionAxis, route, startIndex, position }: Segment = segment;
        if (!segment.movable)
        {
            return [position, position];
        }
        let low: number = -Infinity;
        let high: number = Infinity;

        // die Nachbarn behalten ihre Richtung: route[startIndex - 1] und route[startIndex + 2] bleiben auf ihrer Seite
        for (const neighbour of [route[startIndex - 1], route[startIndex + 2]])
        {
            if (!neighbour)
            {
                continue; // ein End-Segment
            }
            const value: number = neighbour[positionAxis];
            if (value < position)
            {
                low = Math.max(low, value + 1);
            }
            else if (value > position)
            {
                high = Math.min(high, value - 1);
            }
            else
            {
                return [position, position];
            }
        }

        for (const end of segment.ends)
        {
            const [sideLow, sideHigh]: [number, number] = defined(
                segment.sideInterval(end),
                "the side interval of a movable end segment",
            );
            low = Math.max(low, sideLow);
            high = Math.min(high, sideHigh);
        }

        const attached: Set<GraphNode> = new Set(segment.ends.map((end: SegmentEnd) => end.node));
        const clearance: number = segment.width / 2 + NODE_MARGIN;
        // inkl. der Knoten an seinen Endpunkten, wo die Nachbarsegmente an ihnen entlanglaufen
        for (const node of this.obstaclesBeside(segment, clearance))
        {
            if (attached.has(node))
            {
                continue;
            }
            const [nodeLow, nodeHigh]: [low: number, high: number] = extentOf(node, positionAxis, clearance);
            if (nodeHigh <= position)
            {
                low = Math.max(low, nodeHigh);
            }
            else if (nodeLow >= position)
            {
                high = Math.min(high, nodeLow);
            }
            // schon näher als der Mindestabstand: es darf sich nur vom Knoten entfernen
            else if (node[positionAxis] > position)
            {
                high = Math.min(high, position);
            }
            else
            {
                low = Math.max(low, position);
            }
        }
        return [low, high];
    }
}
