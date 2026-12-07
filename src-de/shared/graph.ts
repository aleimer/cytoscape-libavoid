/**
 * Der einfache Graph, auf dem das Routing arbeitet: Knoten als Rechtecke, Kanten
 * dazwischen. Weiß nichts über Cytoscape oder libavoid.
 */

import type { Rect, Side } from "./geometry";

/** Ein Rechteck, um das Kanten herumgeroutet werden (ein Hindernis) und an dem seine eigenen Kanten beginnen oder enden. */
export interface GraphNode extends Rect
{
    /** Eindeutig unter den Knoten. Kanten beziehen sich darauf. */
    id: string;
    /**
     * false: nur ein Endpunkt, z. B. ein Compound-Knoten um andere Knoten. Seine Kanten enden
     * in der Mitte der Seite, die zu ihrem anderen Ende zeigt. Andere Kanten dürfen ihn kreuzen.
     * @default true
     */
    obstacle?: boolean | undefined;
}

/** Eine zu routende Verbindung zwischen zwei Knoten, angegeben über ihre IDs. */
export interface GraphEdge
{
    /** Eindeutig unter den Kanten. Die Routen sind danach geschlüsselt. */
    id: string;
    /** {@link GraphNode.id} des Knotens, an dem die Kante beginnt. */
    source: string;
    /** {@link GraphNode.id} des Knotens, an dem die Kante endet. */
    target: string;
    /** Strichbreite (px), um parallele Segmente auseinanderzuhalten. @default 0 */
    width?: number | undefined;
    /** Die Seiten des Quellknotens, an denen die Kante beginnen darf. @default alle vier */
    sourceSides?: Side[] | undefined;
    /** Die Seiten des Zielknotens, an denen die Kante enden darf. @default alle vier */
    targetSides?: Side[] | undefined;
}

/** Die Eingabe des Routings: Positionen und Größen in Modellkoordinaten. */
export interface GraphModel
{
    /** Die Hindernisse und reinen Endpunkt-Knoten. */
    nodes: GraphNode[];
    /** Die zu routenden Kanten. Welche routbar sind, siehe {@link routableEdges}. */
    edges: GraphEdge[];
}

/**
 * Ob Kanten um den Knoten herumgeroutet werden.
 *
 * @param node ein Knoten des Modells
 * @returns true, außer der Knoten ist als reiner Endpunkt markiert (`obstacle: false`)
 */
export const isObstacle: (node: GraphNode) => boolean = (node: GraphNode): boolean => node.obstacle !== false;

/**
 * Findet Knoten über ihre ID.
 *
 * @param model der Graph
 * @returns Knoten-ID -> Knoten
 */
export const nodesById: (model: GraphModel) => Map<string, GraphNode> = (model: GraphModel): Map<string, GraphNode> =>
    new Map(model.nodes.map((node: GraphNode) => [node.id, node]));

/**
 * Die Kanten, die das Routing bearbeitet: Beide Enden existieren und sind verschieden (keine Schleifen).
 *
 * @param model der Graph
 * @returns die routbaren Kanten, in Modellreihenfolge
 */
export function routableEdges(model: GraphModel): GraphEdge[]
{
    const nodes: Map<string, GraphNode> = nodesById(model);
    return model.edges.filter((edge: GraphEdge) =>
        edge.source !== edge.target && nodes.has(edge.source) && nodes.has(edge.target)
    );
}
