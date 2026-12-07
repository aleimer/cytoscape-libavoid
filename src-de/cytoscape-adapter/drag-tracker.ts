/**
 * Ob gerade ein Knoten gezogen wird, ohne bei jedem Change-Event `:grabbed` über den
 * ganzen Graphen zu selektieren.
 */

import type { Core, EventObject, NodeSingular } from "cytoscape";

/** Die gegriffenen Knoten, aktuell gehalten über die Events `grab`, `free` und `remove`. */
export class DragTracker
{
    /** Die jetzt gegriffenen Knoten, soweit die Events es melden. */
    private readonly grabbed: Set<NodeSingular> = new Set<NodeSingular>();

    /**
     * True, solange ein Knoten gegriffen ist. Prüft die gemerkten Knoten erneut, damit ein verpasstes `free` nicht hängen
     * bleibt.
     */
    get dragging(): boolean
    {
        for (const node of this.grabbed)
        {
            if (!node.removed() && node.grabbed())
            {
                return true;
            }
            this.grabbed.delete(node);
        }
        return false;
    }

    /**
     * Listener für `grab`.
     *
     * @param event sein Ziel ist der gegriffene Knoten
     */
    readonly onGrab: (event: EventObject) => void = (event: EventObject): void =>
    {
        this.grabbed.add(event.target as NodeSingular);
    };

    /**
     * Listener für `free` und `remove`.
     *
     * @param event sein Ziel ist der losgelassene oder entfernte Knoten
     */
    readonly onRelease: (event: EventObject) => void = (event: EventObject): void =>
    {
        this.grabbed.delete(event.target as NodeSingular);
    };

    /**
     * Beginnt mit den jetzt gegriffenen Knoten, z. B. wenn das Zuhören während eines Ziehens beginnt.
     *
     * @param cy der Graph, aus dem die gegriffenen Knoten gelesen werden
     */
    reset(cy: Core): void
    {
        this.grabbed.clear();
        for (const node of cy.nodes(":grabbed").toArray())
        {
            this.grabbed.add(node);
        }
    }
}
