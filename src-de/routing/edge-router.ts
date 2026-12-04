/**
 * Routing-Logik: macht aus einem einfachen Graphmodell orthogonale Routen. Weiß nichts
 * über Cytoscape, kann also in Node getestet und mit anderen Renderern wiederverwendet werden.
 */

import type { Avoid, ConnEndLike, ConnRef, ShapeRef } from "../libavoid/api";
import { LibavoidSession } from "../libavoid/libavoid-session";
import { findDetours } from "../postprocess/detour-finder";
import { separateOverlaps } from "../postprocess/overlap-separator";
import { RouteGeometry } from "../postprocess/route-geometry";
import { measureGeometry } from "../postprocess/route-quality";
import type { RouteQuality } from "../postprocess/route-quality";
import { simplify } from "../postprocess/simplify";
import { centreWidestEdges } from "../postprocess/widest-edge-centring";
import { defined } from "../shared/errors";
import { sideCentre, sideFacing, SIDES } from "../shared/geometry";
import type { Point, Side } from "../shared/geometry";
import { isObstacle, nodesById, routableEdges } from "../shared/graph";
import type { GraphEdge, GraphModel, GraphNode } from "../shared/graph";
import { DEFAULT_ROUTING_OPTIONS, resolveRoutingOptions } from "./options";
import type { RoutingOptions } from "./options";

/**
 * Pins sitzen in der Mitte der Seiten eines Knotens. Die Pin-Klasse eines Kantenendes ist
 * die Summe der Bits der Seiten, die es nutzen darf (15 = alle vier); jedes Hindernis
 * bekommt die Pins jeder Klasse, die seine Kanten nutzen, und libavoid wählt einen der
 * Pins der Klasse.
 */
const SIDE_BIT: Record<Side, number> = { top: 1, right: 2, bottom: 4, left: 8 };
/** Mit `idealNudgingDistance: 'auto'`: der kleinste Abstand zwischen parallelen Segmenten (px), auch für dünne Kanten. */
const MIN_NUDGING_DISTANCE: number = 4;
/**
 * Anteil der Kanten, die einen Umweg bekommen dürfen, die mit der längsten Durchfahrt
 * zuerst. 30 % funktionierten auf den Bench-Graphen am besten; mehr Checkpoints machen den
 * zweiten libavoid-Lauf langsamer, ohne die Überlappungen deutlich weiter zu verringern.
 */
const MAX_DETOUR_SHARE: number = 0.3;
/** libavoid braucht ein nicht leeres Rechteck. */
const MIN_SHAPE_SIZE: number = 1;
/** Routen mit Umweg werden behalten, wenn ihre Überlappung mindestens 20 % kleiner ist als die der direkten... */
const MIN_RELATIVE_OVERLAP_DROP: number = 0.2;
/** ...sie höchstens 10 % länger sind... */
const MAX_RELATIVE_EXTRA_LENGTH: number = 0.1;
/** ...und sie sich höchstens 50 % öfter kreuzen... */
const MAX_RELATIVE_EXTRA_CROSSINGS: number = 0.5;
/** ...plus 5 Kreuzungen, für Graphen mit wenigen. */
const MAX_ABSOLUTE_EXTRA_CROSSINGS: number = 5;

/** Routet die Kanten eines Graphmodells mit libavoid um seine Knoten herum. */
export class EdgeRouter
{
    /** Die verwendeten Optionen, über {@link DEFAULT_ROUTING_OPTIONS} gelegt und eingefroren. */
    readonly options: RoutingOptions;
    /** Die geladene libavoid-Instanz, die jeder Lauf verwendet. */
    private readonly avoid: Avoid;

    /**
     * @param avoid   initialisierte libavoid-Instanz, siehe `loadLibavoid()`
     * @param options die zu ändernden Optionen; die übrigen behalten ihre Vorgaben
     * @throws {Error} bei ungültigen Optionen, siehe {@link resolveRoutingOptions}
     */
    constructor(avoid: Avoid, options: Partial<RoutingOptions> = {})
    {
        this.avoid = avoid;
        this.options = resolveRoutingOptions(DEFAULT_ROUTING_OPTIONS, options);
    }

    /**
     * Routet einmal mit libavoid, sucht Kanten, die nicht in dichte Lücken passen, und schiebt
     * überlappende Segmente auseinander. Wenn manche Kanten einen Umweg brauchen, routet es ein
     * zweites Mal durch Checkpoints in breiteren Lücken und behält das bessere Ergebnis (siehe
     * {@link isBetter}). Zum Schluss kommt die breiteste Kante auf einer Knotenseite mit mehr
     * als zwei Kanten in deren Mitte, und die Überlappungen, die das verursacht, werden wieder
     * auseinandergeschoben. Schleifen und Kanten mit fehlendem Ende werden übersprungen. Knoten
     * und Kanten werden in der Reihenfolge ihrer IDs geroutet: Die Ergebnisse von libavoid und
     * die Reihenfolge, in der die Nachbearbeitungsschritte Knotenseiten besuchen, hängen von der
     * Eingabereihenfolge ab, die die Routen nicht ändern soll.
     *
     * @param model der zu routende Graph; er wird nicht geändert
     * @returns Kanten-ID -> Routenpunkte, vom Quell- zum Zielende
     */
    route(model: GraphModel): Map<string, Point[]>
    {
        const routable: GraphModel = { nodes: sortedById(model.nodes), edges: sortedById(routableEdges(model)) };
        const first: RouteGeometry = new RouteGeometry(this.routeOnce(routable), routable);
        const detours: Map<string, Point> = this.options.detourCrowdedAreas ?
            this.detourCheckpoints(first) :
            new Map<string, Point>();
        this.separateIfEnabled(first);
        let result: RouteGeometry = first;
        if (detours.size > 0)
        {
            const second: RouteGeometry = new RouteGeometry(this.routeOnce(routable, detours), routable);
            this.separateIfEnabled(second);
            if (isBetter(measureGeometry(second), measureGeometry(first)))
            {
                result = second;
            }
        }
        centreWidestEdges(result, this.options.edgeSpacing);
        this.separateIfEnabled(result); // die umgeordneten Fächer können Knicke neben dem Knoten übereinanderlegen
        return result.routes;
    }

    /**
     * Checkpoints für die Kanten, die nicht in dichte Lücken passen, siehe {@link findDetours}.
     *
     * @param geometry die Routen des ersten Laufs, bevor sie getrennt werden
     * @returns Kanten-ID -> Checkpoint; höchstens {@link MAX_DETOUR_SHARE} der Kanten
     */
    private detourCheckpoints(geometry: RouteGeometry): Map<string, Point>
    {
        const { edgeSpacing, shapeBufferDistance }: RoutingOptions = this.options;
        const maxDetours: number = Math.ceil(MAX_DETOUR_SHARE * geometry.model.edges.length);
        return findDetours(geometry, { spacing: edgeSpacing, clearance: shapeBufferDistance, maxDetours });
    }

    /**
     * Mit der Option `separateOverlaps`: schiebt überlappende Segmente auseinander, siehe {@link separateOverlaps}.
     *
     * @param geometry die direkt zu ändernden Routen
     */
    private separateIfEnabled(geometry: RouteGeometry): void
    {
        if (this.options.separateOverlaps)
        {
            separateOverlaps(geometry, this.options.edgeSpacing);
        }
    }

    /**
     * Ein libavoid-Lauf, danach ist sein ganzer WebAssembly-Speicher freigegeben.
     *
     * @param model       der Graph; seine Kanten müssen routbar sein, siehe {@link routableEdges}
     * @param checkpoints Kanten-ID -> ein Punkt, durch den die Kante laufen muss
     * @returns Kanten-ID -> vereinfachte Routenpunkte
     */
    private routeOnce(model: GraphModel, checkpoints: ReadonlyMap<string, Point> = new Map()): Map<string, Point[]>
    {
        const session: LibavoidSession = new LibavoidSession(this.avoid);
        try
        {
            this.configure(session, model.edges);
            const shapes: Map<string, ShapeRef> = this.addShapes(session, model);
            const connectors: Map<string, ConnRef> = this.addConnectors(session, shapes, model);
            for (const [edgeId, point] of checkpoints)
            {
                const connector: ConnRef | undefined = connectors.get(edgeId);
                if (connector)
                {
                    session.setCheckpoints(connector, [point]);
                }
            }
            session.route();
            const routes: Map<string, Point[]> = new Map<string, Point[]>();
            for (const [edgeId, connector] of connectors)
            {
                routes.set(edgeId, simplify(session.pointsOf(connector)));
            }
            return routes;
        }
        finally
        {
            session.dispose();
        }
    }

    /**
     * Setzt die Parameter von libavoid aus den Optionen; die rohen `routingParameters` /
     * `routingOptions` werden zuletzt gesetzt und gewinnen daher.
     *
     * @param session der zu konfigurierende Lauf
     * @param edges   die Kanten des Laufs, für den breitesten Strich
     */
    private configure(session: LibavoidSession, edges: GraphEdge[]): void
    {
        const { options }: EdgeRouter = this;
        const widest: number = edges.reduce((max: number, edge: GraphEdge) => Math.max(max, edge.width || 0), 0);
        const nudgingDistance: number = options.idealNudgingDistance === "auto" ?
            Math.max(MIN_NUDGING_DISTANCE, widest + options.edgeSpacing) :
            options.idealNudgingDistance;

        session.setParameter("shapeBufferDistance", options.shapeBufferDistance);
        session.setParameter("idealNudgingDistance", nudgingDistance);
        session.setOption("nudgeOrthogonalSegmentsConnectedToShapes", options.nudgeConnectedSegments);
        /**
         * in libavoid standardmäßig an; braucht ~98 % der Routing-Zeit (64 Knoten /
         * 112 Kanten: 3,4 s statt 50 ms) für etwas weniger Knicke
         */
        session.setOption("performUnifyingNudgingPreprocessingStep", false);

        // rohe Werte zuletzt, damit sie alles oben überschreiben
        for (const [name, value] of Object.entries(options.routingParameters))
        {
            if (value !== undefined)
            {
                session.setParameter(name, value);
            }
        }
        for (const [name, value] of Object.entries(options.routingOptions))
        {
            if (value !== undefined)
            {
                session.setOption(name, value);
            }
        }
    }

    /**
     * Fügt für jedes Hindernis ein Shape hinzu, mit Pins für die Pin-Klassen, die seine Kanten nutzen.
     *
     * @param session der Lauf, dem sie hinzugefügt werden
     * @param model   der Graph; reine Endpunkt-Knoten bekommen kein Shape
     * @returns Knoten-ID -> Shape, nur für die Hindernisse
     */
    private addShapes(session: LibavoidSession, model: GraphModel): Map<string, ShapeRef>
    {
        const pinClasses: Map<string, Set<number>> = new Map<string, Set<number>>();
        // merkt sich, dass ein Knoten Pins der Klasse für diese Seiten braucht; sie kommen unten mit seinem Shape dazu
        const notePinClass: (nodeId: string, sides: Side[] | undefined) => void = (
            nodeId: string,
            sides: Side[] | undefined,
        ): void =>
        {
            const classes: Set<number> = pinClasses.get(nodeId) ?? new Set();
            pinClasses.set(nodeId, classes.add(pinClass(sides)));
        };
        for (const edge of model.edges)
        {
            notePinClass(edge.source, edge.sourceSides);
            notePinClass(edge.target, edge.targetSides);
        }
        const shapes: Map<string, ShapeRef> = new Map<string, ShapeRef>();
        for (const node of model.nodes.filter(isObstacle))
        {
            const width: number = Math.max(node.width, MIN_SHAPE_SIZE);
            const height: number = Math.max(node.height, MIN_SHAPE_SIZE);
            const shape: ShapeRef = session.addShape(node, width, height);
            for (const classId of pinClasses.get(node.id) ?? [])
            {
                for (const side of SIDES)
                {
                    if (classId & SIDE_BIT[side])
                    {
                        session.addPin(shape, classId, side);
                    }
                }
            }
            shapes.set(node.id, shape);
        }
        return shapes;
    }

    /**
     * Fügt einen Connector pro Kante hinzu, von einer Pin-Klasse ihrer Quelle zu einer ihres Ziels.
     * Ein reiner Endpunkt-Knoten hat kein Shape: Die Kante endet in der Mitte seiner (erlaubten)
     * Seite, die zum anderen Ende zeigt.
     *
     * @param session der Lauf, dem sie hinzugefügt werden
     * @param shapes  Knoten-ID -> Shape, siehe {@link EdgeRouter.addShapes}
     * @param model   der Graph; seine Kanten müssen routbar sein, siehe {@link routableEdges}
     * @returns Kanten-ID -> Connector
     */
    private addConnectors(
        session: LibavoidSession,
        shapes: Map<string, ShapeRef>,
        model: GraphModel,
    ): Map<string, ConnRef>
    {
        const nodes: Map<string, GraphNode> = nodesById(model);
        // das Connector-Ende an `node`: eine Pin-Klasse seines Shapes, oder die Seitenmitte, die zu `other` zeigt
        const end: (node: GraphNode, sides: Side[] | undefined, other: GraphNode) => ConnEndLike = (
            node: GraphNode,
            sides: Side[] | undefined,
            other: GraphNode,
        ): ConnEndLike =>
        {
            const shape: ShapeRef | undefined = shapes.get(node.id);
            if (shape)
            {
                return session.shapeEnd(shape, pinClass(sides));
            }
            return session.pointEnd(sideCentre(node, sideFacing(node, other, sides?.length ? sides : SIDES)));
        };
        const connectors: Map<string, ConnRef> = new Map<string, ConnRef>();
        for (const edge of model.edges)
        {
            const source: GraphNode = defined(nodes.get(edge.source), `source node ${edge.source}`);
            const target: GraphNode = defined(nodes.get(edge.target), `target node ${edge.target}`);
            const sourceEnd: ConnEndLike = end(source, edge.sourceSides, target);
            connectors.set(edge.id, session.connectEnds(sourceEnd, end(target, edge.targetSides, source)));
        }
        return connectors;
    }
}

/**
 * Die Pin-Klasse eines Kantenendes, siehe {@link SIDE_BIT}.
 *
 * @param sides die Seiten, die das Ende nutzen darf; keine (oder nur ungültige) = alle vier
 * @returns die Summe der Bits der Seiten, 1 bis 15
 */
function pinClass(sides: readonly Side[] | undefined): number
{
    const allowed: readonly Side[] = sides?.length ? sides : SIDES;
    return allowed.reduce((bits: number, side: Side) => bits | (SIDE_BIT[side] ?? 0), 0) || pinClass(undefined);
}

/**
 * Eine nach ID sortierte Kopie, damit die Routen nicht von der Eingabereihenfolge abhängen, siehe {@link EdgeRouter.route}.
 *
 * @param items Knoten oder Kanten
 * @returns ein neues Array, nach `id` sortiert
 */
function sortedById<T extends { id: string; }>(items: readonly T[]): T[]
{
    return [...items].sort((a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * Ob sich Umwege lohnen: Sie verringern die Überlappungen deutlich, ohne die Routen viel
 * länger zu machen oder viel öfter zu kreuzen. Überlappungen wiegen mehr als Kreuzungen:
 * Sie verdecken Kanten, Kreuzungen nicht.
 *
 * @param detoured die Qualität des Laufs durch die Umweg-Checkpoints
 * @param direct   die Qualität des Laufs ohne sie
 * @returns true, wenn die Routen mit Umweg behalten werden sollen
 */
function isBetter(detoured: RouteQuality, direct: RouteQuality): boolean
{
    return (
        detoured.overlapLength < (1 - MIN_RELATIVE_OVERLAP_DROP) * direct.overlapLength &&
        detoured.length < (1 + MAX_RELATIVE_EXTRA_LENGTH) * direct.length &&
        detoured.crossings < (1 + MAX_RELATIVE_EXTRA_CROSSINGS) * direct.crossings + MAX_ABSOLUTE_EXTRA_CROSSINGS
    );
}
