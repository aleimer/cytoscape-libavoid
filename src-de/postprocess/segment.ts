/** Ein gerades Stück einer orthogonalen Route, die Einheit, die die Nachbearbeitung verschiebt. */

import { itemAt } from "../shared/errors";
import { extentOf, halfSize, otherAxis } from "../shared/geometry";
import type { Axis, Point } from "../shared/geometry";
import { nodesById } from "../shared/graph";
import type { GraphEdge, GraphModel, GraphNode } from "../shared/graph";

/** Abstand zwischen einem verschobenen Strich und einem Knotenrand (px). */
export const NODE_MARGIN: number = 2;
/** Wie weit ein Routenende neben dem Knotenrand liegen darf und noch als auf ihm liegend zählt (px). */
const BORDER_TOLERANCE: number = 0.5;
/** Kürzere Überlappungen (px) zählen nicht: Das sind nur sich berührende Ecken. */
export const MIN_SHARED_LENGTH: number = 1;

/** Ein Routenende: der Knoten, an dem es hängt, und wo der Endpunkt in der Route liegt. */
export interface SegmentEnd
{
    /** Der Knoten, an dem die Route beginnt oder endet. */
    node: GraphNode;
    /** Index des Endpunkts in {@link Segment.route}: 0 oder der letzte Index. */
    pointIndex: number;
}

/** Ein orthogonales Segment einer Route, zwischen `route[startIndex]` und `route[startIndex + 1]`. */
export class Segment
{
    /** ID der Kante, zu deren Route dieses Segment gehört. */
    readonly edgeId: string;
    /** Die ganze Route. Das Verschieben des Segments ändert sie direkt. */
    readonly route: Point[];
    /** Wo das Segment in {@link Segment.route} beginnt. */
    readonly startIndex: number;
    /**
     * Die Achse, auf der {@link Segment.position} liegt, und entlang der sich das Segment bewegt:
     * x für ein senkrechtes Segment, y für ein waagrechtes.
     */
    readonly positionAxis: Axis;
    /** Strichbreite der Kante (px). */
    readonly width: number;
    /** Gesetzt für das erste und letzte Segment: Sie dürfen nur entlang der Seite dieser Knoten gleiten. */
    readonly ends: SegmentEnd[] = [];
    /** False, wenn ein Ende des Segments nicht gleiten kann, z. B. weil sein Knoten fehlt oder die Seite zu kurz ist. */
    movable: boolean = true;

    /**
     * @param edgeId       ID der Kante, zu der die Route gehört
     * @param route        die ganze Route, geteilt mit ihren anderen Segmenten
     * @param startIndex   Index des ersten Punkts des Segments in `route`
     * @param positionAxis x für ein senkrechtes Segment, y für ein waagrechtes
     * @param width        Strichbreite der Kante (px)
     */
    constructor(edgeId: string, route: Point[], startIndex: number, positionAxis: Axis, width: number)
    {
        this.edgeId = edgeId;
        this.route = route;
        this.startIndex = startIndex;
        this.positionAxis = positionAxis;
        this.width = width;
    }

    /** Wo das Segment auf der {@link Segment.positionAxis} liegt: das x eines senkrechten Segments. */
    get position(): number
    {
        return itemAt(this.route, this.startIndex)[this.positionAxis];
    }

    /**
     * Von wo bis wo das Segment entlang seiner Länge reicht, auf der anderen Achse: der y-Bereich eines senkrechten Segments.
     */
    get span(): [number, number]
    {
        const along: Axis = otherAxis(this.positionAxis);
        const a: number = itemAt(this.route, this.startIndex)[along];
        const b: number = itemAt(this.route, this.startIndex + 1)[along];
        return a < b ? [a, b] : [b, a];
    }

    /** Wie lang das Segment ist (px). */
    get length(): number
    {
        const [from, to]: [number, number] = this.span;
        return to - from;
    }

    /**
     * Zerlegt alle Routen in ihre orthogonalen Segmente. Diagonale werden übersprungen.
     * Die Routen werden direkt verwendet, nicht kopiert, sodass das Verschieben eines Segments sie ändert.
     *
     * @param routes Kanten-ID -> Routenpunkte
     * @param model  der Graph, zu dem die Routen gehören, für Kantenbreiten und Endknoten
     * @returns die Segmente aller Routen, in Routenreihenfolge
     */
    static splitRoutes(routes: ReadonlyMap<string, Point[]>, model: GraphModel): Segment[]
    {
        const nodes: Map<string, GraphNode> = nodesById(model);
        const edges: Map<string, GraphEdge> = new Map(model.edges.map((edge: GraphEdge) => [edge.id, edge]));
        const segments: Segment[] = [];
        for (const [edgeId, route] of routes)
        {
            const edge: GraphEdge | undefined = edges.get(edgeId);
            const last: number = route.length - 1;
            for (let index: number = 0; index < last; index++)
            {
                const a: Point = itemAt(route, index);
                const b: Point = itemAt(route, index + 1);
                const positionAxis: Axis | undefined = a.x === b.x ? "x" : a.y === b.y ? "y" : undefined;
                if (!positionAxis)
                {
                    continue; // nicht orthogonal
                }
                const segment: Segment = new Segment(edgeId, route, index, positionAxis, edge?.width || 0);
                const ends: { isEnd: boolean; nodeId: string | undefined; pointIndex: number; }[] = [
                    { isEnd: index === 0, nodeId: edge?.source, pointIndex: 0 },
                    { isEnd: index + 1 === last, nodeId: edge?.target, pointIndex: last },
                ];
                for (const { isEnd, nodeId, pointIndex } of ends)
                {
                    if (!isEnd)
                    {
                        continue;
                    }
                    const node: GraphNode | undefined = nodeId === undefined ? undefined : nodes.get(nodeId);
                    if (node)
                    {
                        segment.ends.push({ node, pointIndex });
                    }
                    else
                    {
                        segment.movable = false; // unbekannte Kante oder unbekannter Knoten: das Segment bleibt, wo es ist
                    }
                }
                segment.movable &&= segment.ends.every((end: SegmentEnd) => segment.sideInterval(end) !== undefined);
                segments.push(segment);
            }
        }
        return segments;
    }

    /**
     * Länge, auf der dieses Segment und ein paralleles einer anderen Kante so nah beieinander
     * liegen, dass sich ihre Striche berühren. Überlappungen bis {@link MIN_SHARED_LENGTH} zählen nicht.
     *
     * @param other das Segment, mit dem verglichen wird
     * @returns die gemeinsame Länge (px), 0 für senkrecht zueinander liegende Segmente und Segmente derselben Kante
     */
    overlapLength(other: Segment): number
    {
        if (this.positionAxis !== other.positionAxis || this.edgeId === other.edgeId)
        {
            return 0;
        }
        if (Math.abs(this.position - other.position) >= (this.width + other.width) / 2)
        {
            return 0;
        }
        const [a1, a2]: [number, number] = this.span;
        const [b1, b2]: [number, number] = other.span;
        const shared: number = Math.min(a2, b2) - Math.max(a1, b1);
        return shared > MIN_SHARED_LENGTH ? shared : 0;
    }

    /**
     * Ob sich dieses Segment und ein senkrechtes einer anderen Kante in einem X kreuzen.
     *
     * @param other das Segment, mit dem verglichen wird
     * @returns true, wenn sie sich kreuzen, false, wenn sie sich nur an einem Ende berühren, parallel sind oder zur selben
     *   Kante gehören
     */
    crosses(other: Segment): boolean
    {
        if (this.positionAxis === other.positionAxis || this.edgeId === other.edgeId)
        {
            return false;
        }
        const [aFrom, aTo]: [number, number] = this.span;
        const [bFrom, bTo]: [number, number] = other.span;
        return aFrom < other.position && other.position < aTo && bFrom < this.position && this.position < bTo;
    }

    /**
     * Wo ein End-Segment entlang der {@link Segment.positionAxis} liegen darf: auf der
     * Knotenseite, auf der sein Endpunkt liegt, mit dem ganzen Strich innerhalb der Seite.
     *
     * @param end eines der {@link Segment.ends}
     * @returns `[low, high]` oder undefined, wenn der Endpunkt nicht auf einer Seite quer zum
     *   Segment liegt oder die Seite für den Strich zu kurz ist
     */
    sideInterval({ node, pointIndex }: SegmentEnd): [number, number] | undefined
    {
        const { positionAxis }: Segment = this;
        const along: Axis = otherAxis(positionAxis);
        const end: Point = itemAt(this.route, pointIndex);
        const onSideLine: boolean = Math.abs(Math.abs(end[along] - node[along]) - halfSize(node, along)) <= BORDER_TOLERANCE;
        const withinSide: boolean =
            Math.abs(end[positionAxis] - node[positionAxis]) <= halfSize(node, positionAxis) + BORDER_TOLERANCE;
        if (!onSideLine || !withinSide)
        {
            return undefined;
        }
        const [low, high]: [low: number, high: number] = extentOf(node, positionAxis, -(this.width / 2 + NODE_MARGIN));
        return low <= high ? [low, high] : undefined;
    }
}
