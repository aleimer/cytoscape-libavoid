/** Liest die Routing-Eingabe aus einem Cytoscape-Graphen. */

import type { BoundingBox12, BoundingBoxWH, Core, EdgeSingular, NodeSingular, Position } from "cytoscape";
import { isSide, SIDES } from "../shared/geometry";
import type { Point, Side } from "../shared/geometry";
import type { GraphEdge, GraphModel, GraphNode } from "../shared/graph";
import type { EdgeSides, LibavoidOptions } from "./options";

/** Die Routing-Eingabe zu einem Zeitpunkt. */
export interface Snapshot
{
    /** Der zu routende Graph, siehe {@link readModel}. */
    model: GraphModel;
    /** Das Modell serialisiert: Ein Lauf wird übersprungen, wenn es dem des letzten Laufs gleicht. */
    modelKey: string;
    /**
     * Cytoscapes Position jedes Knotens im Modell. Die Routen werden relativ zu diesen
     * verankert, sodass Routen, die verspätet ankommen (z. B. nach dem Laden von libavoid),
     * trotzdem an ihren Knoten beginnen und enden.
     */
    nodePositions: Map<string, Point>;
    /** Genommen, während ein Knoten gezogen wird: Beim Routen dürfen langsame Schritte entfallen (ein Entwurf). */
    draft: boolean;
}

/** Die Optionen, die {@link readModel} verwendet. */
export type ModelOptions = Pick<LibavoidOptions, "edges" | "obstacles" | "includeLabels" | "edgeWidth" | "edgeSides">;

/**
 * Die aktuelle Routing-Eingabe: das Modell, serialisiert zum Vergleichen, und die Knotenpositionen.
 *
 * @param cy      der Graph
 * @param options welche Elemente wie gelesen werden, siehe {@link ModelOptions}
 * @param draft   true, solange ein Knoten gezogen wird
 * @returns der Snapshot
 */
export function takeSnapshot(cy: Core, options: ModelOptions, draft: boolean): Snapshot
{
    const nodePositions: Map<string, Point> = new Map<string, Point>();
    const model: GraphModel = readModel(cy, options, nodePositions);
    return { model, modelKey: JSON.stringify(model), nodePositions, draft };
}

/**
 * Liest den zu routenden Graphen: die sichtbaren Hindernis-Knoten und die sichtbaren
 * Kanten zwischen zwei sichtbaren Knoten. Ein Kantenende, das kein Hindernis ist, z. B. ein
 * Compound-Knoten, kommt als reiner Endpunkt-Knoten dazu; Kanten zwischen einem
 * Compound-Knoten und einem Knoten darin bleiben weg.
 *
 * @param cy            der Graph
 * @param options       welche Elemente wie gelesen werden, siehe {@link ModelOptions}
 * @param nodePositions wird mit der Position jedes Knotens im Modell gefüllt
 * @returns das einfache Graphmodell, in der Elementreihenfolge von Cytoscape
 */
export function readModel(cy: Core, options: ModelOptions, nodePositions: Map<string, Point> = new Map()): GraphModel
{
    const obstacles: NodeSingular[] = cy
        .nodes(options.obstacles)
        .toArray() // Collection.filter() verliert den Elementtyp
        .filter((node: NodeSingular) => node.visible());
    const edges: EdgeSingular[] = cy.edges(options.edges).toArray().filter(isRoutable);
    const obstacleIds: Set<string> = new Set(obstacles.map((node: NodeSingular) => node.id()));
    const endpoints: NodeSingular[] = edges
        .flatMap((edge: EdgeSingular) => [edge.source(), edge.target()])
        .filter((node: NodeSingular) => !obstacleIds.has(node.id()));

    // der Modellknoten eines Cytoscape-Knotens; merkt sich auch seine Position
    const toNode: (node: NodeSingular, obstacle: boolean) => GraphNode = (node: NodeSingular, obstacle: boolean): GraphNode =>
    {
        const { x, y }: Position = node.position();
        nodePositions.set(node.id(), { x, y });
        return graphNodeOf(node, obstacle, options.includeLabels);
    };
    return {
        nodes: [
            ...obstacles.map((node: NodeSingular) => toNode(node, true)),
            ...uniqueById(endpoints).map((node: NodeSingular) => toNode(node, false)),
        ],
        edges: edges.map((edge: EdgeSingular) => graphEdgeOf(edge, options)),
    };
}

/**
 * Ob eine Kante überhaupt geroutet wird.
 *
 * @param edge eine Cytoscape-Kante
 * @returns true, wenn sie und ihre beiden Knoten sichtbar sind und keiner der Knoten im anderen liegt
 */
function isRoutable(edge: EdgeSingular): boolean
{
    const source: NodeSingular = edge.source();
    const target: NodeSingular = edge.target();
    return (
        edge.visible() &&
        source.visible() &&
        target.visible() &&
        !source.ancestors().anySame(target) &&
        !target.ancestors().anySame(source)
    );
}

/**
 * Der Modellknoten eines Cytoscape-Knotens, aus seiner Bounding Box, damit sein Rand mitzählt.
 *
 * @param node          ein Cytoscape-Knoten
 * @param obstacle      false für einen reinen Endpunkt-Knoten, siehe {@link GraphNode.obstacle}
 * @param includeLabels ob sein Label dazugehört
 * @returns das Rechteck um ihn
 */
function graphNodeOf(node: NodeSingular, obstacle: boolean, includeLabels: boolean): GraphNode
{
    const box: BoundingBox12 & BoundingBoxWH = node.boundingBox({ includeLabels, includeOverlays: false });
    const centre: Point = { x: (box.x1 + box.x2) / 2, y: (box.y1 + box.y2) / 2 };
    return { id: node.id(), ...centre, width: box.w, height: box.h, ...(obstacle ? {} : { obstacle: false }) };
}

/**
 * Die Modellkante einer Cytoscape-Kante.
 *
 * @param edge    eine routbare Cytoscape-Kante, siehe {@link isRoutable}
 * @param options für ihre Breite und die erlaubten Seiten
 * @returns ihre Enden, Breite und Seitenbeschränkungen
 */
function graphEdgeOf(edge: EdgeSingular, options: ModelOptions): GraphEdge
{
    const sides: EdgeSides | undefined = options.edgeSides?.(edge);
    const sourceSides: Side[] | undefined = restrictedSides(sides?.source);
    const targetSides: Side[] | undefined = restrictedSides(sides?.target);
    // weggelassen statt undefined, wenn alle vier erlaubt sind: das Modell wird für den modelKey serialisiert
    return {
        id: edge.id(),
        source: edge.source().id(),
        target: edge.target().id(),
        width: Number(options.edgeWidth(edge)) || 0,
        ...(sourceSides && { sourceSides }),
        ...(targetSides && { targetSides }),
    };
}

/**
 * Bereinigt ein Ende eines `edgeSides`-Ergebnisses.
 *
 * @param sides eine Seite, eine Liste oder nichts
 * @returns die gültigen, verschiedenen Seiten; undefined, wenn das alle vier erlaubt (oder keine nennt)
 */
function restrictedSides(sides: Side | readonly Side[] | undefined): Side[] | undefined
{
    const valid: Side[] = [...new Set(typeof sides === "string" ? [sides] : (sides ?? []))].filter(isSide);
    return valid.length && valid.length < SIDES.length ? valid : undefined;
}

/**
 * Entfernt mehrfach vorkommende Knoten, z. B. einen Compound-Knoten, an dem viele Kanten enden.
 *
 * @param nodes Cytoscape-Knoten, evtl. mehrfach
 * @returns jeden Knoten einmal, in der Reihenfolge seines ersten Vorkommens
 */
const uniqueById: (nodes: NodeSingular[]) => NodeSingular[] = (nodes: NodeSingular[]): NodeSingular[] => [
    ...new Map(nodes.map((node: NodeSingular) => [node.id(), node])).values(),
];
