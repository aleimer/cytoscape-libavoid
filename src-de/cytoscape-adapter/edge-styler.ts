/**
 * Zeichnet Routen als Style-Bypass auf Cytoscape-Kanten, nach Art eines Stores: Die
 * öffentlichen Methoden ändern nur, wie jede Kante aussehen soll (`wanted`), und
 * allein render() schreibt den Unterschied nach Cytoscape. So muss keine Methode wissen,
 * was eine andere auf einer Kante hinterlassen hat, z. B. dass das Entfernen einer Route
 * auch das Ausblenden rückgängig machen muss.
 */

import type { CollectionReturnValue, Core, EdgeCollection, NodeSingular, Position, SingularElementArgument } from "cytoscape";
import type { Point } from "../shared/geometry";
import { SEGMENT_STYLE_PROPERTIES, segmentStyleFor } from "./route-style";
import type { EdgeSegmentStyle, EdgeStyleOptions } from "./route-style";

/** Ein Routen-Style samt seiner serialisierten Form, um Styles schnell zu vergleichen. */
interface RouteLook
{
    /** Der Style-Bypass, siehe {@link segmentStyleFor}. */
    style: EdgeSegmentStyle;
    /** `style` als JSON. Gleiche Schlüssel bedeuten gleiche Styles. */
    key: string;
}

/** Wie eine Kante aussehen soll. Eine Kante ohne beides bleibt dem Stylesheet überlassen. */
interface WantedLook
{
    /** Der Segments-Style, der ihre Route zeichnet. */
    route: RouteLook | undefined;
    /** Unsichtbar, bis ihre Route wieder aktuell ist, siehe `hideEdgesOnDrag`. */
    hidden: boolean;
}

/** Was {@link EdgeStyler.render} auf eine Kante geschrieben hat. */
interface WrittenLook
{
    /**
     * Das beschriebene Element: Eine Kante, die entfernt und mit derselben ID neu hinzugefügt wird, ist ein neues Element ohne
     * den Style.
     */
    element: unknown;
    /** Der Routen-Style, der jetzt auf der Kante liegt. */
    route: RouteLook | undefined;
    /**
     * Gesetzt, solange sie ausgeblendet ist: die eigenen Bypässe der Anwendung für {@link HIDING_PROPERTIES}, die beim
     * Wiedereinblenden wiederhergestellt werden.
     */
    hiddenOver: Partial<Record<HidingProperty, string>> | undefined;
}

/** Das gewünschte Aussehen einer Kante, die das Plugin in Ruhe lässt. */
const NOTHING_WANTED: Readonly<WantedLook> = Object.freeze({ route: undefined, hidden: false });

/**
 * Zeichnet Routen als Style-Bypass auf Cytoscape-Kanten, blendet Kanten aus, solange ihre Route veraltet ist, und macht beides
 * rückgängig.
 */
export class EdgeStyler
{
    /** Der Graph, dessen Kanten gestylt werden. */
    private readonly cy: Core;
    /** Zustand: Kanten-ID -> wie sie aussehen soll. Nur die öffentlichen Methoden ändern ihn. */
    private readonly wanted: Map<string, WantedLook> = new Map<string, WantedLook>();
    /** Kanten-ID -> was jetzt auf ihr steht. Nur {@link EdgeStyler.render} ändert das. */
    private readonly written: Map<string, WrittenLook> = new Map<string, WrittenLook>();
    /** Die Kanten, deren gewünschtes Aussehen (`wanted`) sich seit dem letzten render() geändert hat. */
    private readonly dirty: Set<string> = new Set<string>();

    /** @param cy der Graph, dessen Kanten gestylt werden */
    constructor(cy: Core)
    {
        this.cy = cy;
    }

    /**
     * Zeichnet jede geroutete Kante entlang ihrer Route, gibt den Kanten, die nicht mehr
     * geroutet werden, ihr eigenes Aussehen zurück und blendet die ausgeblendeten Kanten ein,
     * deren Route jetzt aktuell ist.
     *
     * @param routes        Kanten-ID -> Routenpunkte. Kanten, die fehlen, verlieren ihren Routen-Style
     * @param options       Eckenradius und Label-Position, siehe {@link segmentStyleFor}
     * @param nodePositions Positionen der Knoten, als die Routen berechnet wurden. Die
     *   Kantenenden werden relativ zu ihnen verankert, sodass Routen, die verspätet ankommen
     *   (z. B. nach dem Laden von libavoid), trotzdem an ihren Knoten beginnen und enden, falls
     *   diese sich inzwischen bewegt haben. Fehlende Knoten nutzen ihre aktuelle Position.
     */
    setRoutes(
        routes: ReadonlyMap<string, readonly Point[]>,
        options: Partial<EdgeStyleOptions> = {},
        nodePositions: ReadonlyMap<string, Point> = new Map(),
    ): void
    {
        for (const edgeId of this.wanted.keys())
        {
            if (!routes.has(edgeId))
            {
                this.want(edgeId, NOTHING_WANTED);
            }
        }
        for (const [edgeId, points] of routes)
        {
            const edge: CollectionReturnValue = this.cy.getElementById(edgeId);
            if (!edge.isEdge())
            {
                continue; // entfernt, seit die Routen berechnet wurden
            }
            const source: NodeSingular = edge.source();
            const target: NodeSingular = edge.target();
            const sourceCentre: Point = nodePositions.get(source.id()) ?? source.position();
            const targetCentre: Point = nodePositions.get(target.id()) ?? target.position();
            const style: EdgeSegmentStyle | null = segmentStyleFor(points, sourceCentre, targetCentre, options);
            /**
             * kein Style (z. B. eine Route aus einem Punkt zwischen überlappenden Knoten): die bisherige
             * Route entfernen, sonst bliebe sie relativ zu den verschobenen Knoten gezeichnet
             */
            this.want(edgeId, { route: style ? { style, key: JSON.stringify(style) } : undefined });
        }
        this.markUpToDateVisible(nodePositions);
        this.render();
    }

    /**
     * Blendet Kanten aus, bis {@link EdgeStyler.setRoutes} oder {@link EdgeStyler.unhideUpToDate}
     * feststellt, dass ihre Route aktuell ist.
     *
     * @param edges die auszublendenden Kanten. Nur solche mit Routen-Style werden ausgeblendet
     */
    hide(edges: EdgeCollection): void
    {
        for (const edge of edges.toArray())
        {
            const wanted: WantedLook | undefined = this.wanted.get(edge.id());
            if (wanted?.route && !wanted.hidden)
            {
                this.want(edge.id(), { hidden: true });
            }
        }
        this.render();
    }

    /**
     * Blendet die ausgeblendeten Kanten ein, deren Knoten noch dort sind, wo sie beim Berechnen der Routen waren.
     *
     * @param nodePositions die Knotenpositionen, für die die aktuellen Routen berechnet wurden
     */
    unhideUpToDate(nodePositions: ReadonlyMap<string, Point>): void
    {
        this.markUpToDateVisible(nodePositions);
        this.render();
    }

    /**
     * Gibt den ausgeblendeten Kanten ihr eigenes Aussehen aus dem Stylesheet zurück, z. B. nach
     * einem fehlgeschlagenen Lauf: Sie blieben sonst unsichtbar, und ihre Routen sind veraltet,
     * da sich ihre Knoten bewegt haben. Die übrigen Kanten behalten ihre Routen.
     *
     * @returns die IDs der zurückgesetzten Kanten
     */
    resetHidden(): string[]
    {
        const hidden: string[] = [];
        for (const [edgeId, wanted] of this.wanted)
        {
            if (wanted.hidden)
            {
                hidden.push(edgeId);
            }
        }
        for (const edgeId of hidden)
        {
            this.want(edgeId, NOTHING_WANTED); // erst nach der Schleife: want() ändert this.wanted
        }
        this.render();
        return hidden;
    }

    /** Gibt jeder bisher gestylten Kante ihr eigenes Aussehen aus dem Stylesheet zurück. */
    reset(): void
    {
        for (const edgeId of this.wanted.keys())
        {
            this.want(edgeId, NOTHING_WANTED);
        }
        this.render();
    }

    /**
     * Ändert das gewünschte Aussehen einer Kante. Das nächste {@link EdgeStyler.render} schreibt es.
     *
     * @param edgeId die Kante
     * @param change die zu ändernden Felder, die übrigen behalten ihren gewünschten Wert
     */
    private want(edgeId: string, change: Partial<WantedLook>): void
    {
        this.wanted.set(edgeId, { ...(this.wanted.get(edgeId) ?? NOTHING_WANTED), ...change });
        this.dirty.add(edgeId);
    }

    /**
     * Markiert die ausgeblendeten Kanten als sichtbar, deren Knoten dort sind, wo geroutet wurde, oder die nicht mehr
     * existieren.
     *
     * @param nodePositions die Knotenpositionen, für die die aktuellen Routen berechnet wurden
     */
    private markUpToDateVisible(nodePositions: ReadonlyMap<string, Point>): void
    {
        for (const [edgeId, wanted] of this.wanted)
        {
            if (!wanted.hidden)
            {
                continue;
            }
            const edge: CollectionReturnValue = this.cy.getElementById(edgeId);
            if (!edge.isEdge() || !(hasMoved(edge.source(), nodePositions) || hasMoved(edge.target(), nodePositions)))
            {
                this.want(edgeId, { hidden: false });
            }
        }
    }

    /**
     * Schreibt für die geänderten Kanten den Unterschied zwischen gewünschtem und
     * geschriebenem Aussehen, in einem Batch. Nur was sich unterscheidet, wird geschrieben:
     * Jedes Style-Update ist teuer und löst bei Compound-Knoten `style` auf allen Knoten aus.
     */
    private render(): void
    {
        if (this.dirty.size === 0)
        {
            return;
        }
        this.cy.batch(() =>
        {
            for (const edgeId of this.dirty)
            {
                this.renderEdge(edgeId);
            }
        });
        this.dirty.clear();
    }

    /**
     * Schreibt den Unterschied für eine Kante und aktualisiert ihre Einträge. Eine Kante, die
     * nicht mehr existiert oder nichts mehr braucht, wird vergessen.
     *
     * @param edgeId eine geänderte Kante
     */
    private renderEdge(edgeId: string): void
    {
        const wanted: Readonly<WantedLook> = this.wanted.get(edgeId) ?? NOTHING_WANTED;
        const edge: CollectionReturnValue = this.cy.getElementById(edgeId);
        if (!edge.isEdge())
        {
            // weg: nichts zu schreiben. Eine neue Kante mit dieser ID beginnt beim Stylesheet
            this.written.delete(edgeId);
            this.forgetIfNothingWanted(edgeId, wanted);
            return;
        }
        const previous: WrittenLook | undefined = this.written.get(edgeId);
        const written: WrittenLook = previous && previous.element === edge[0] ?
            { ...previous } :
            { element: edge[0], route: undefined, hiddenOver: undefined };

        if (wanted.route?.key !== written.route?.key)
        {
            writeRoute(edge, written.route, wanted.route);
            written.route = wanted.route;
        }
        if (wanted.hidden && !written.hiddenOver)
        {
            written.hiddenOver = hideEdge(edge);
        }
        else if (!wanted.hidden && written.hiddenOver)
        {
            unhideEdge(edge, written.hiddenOver);
            written.hiddenOver = undefined;
        }

        if (written.route || written.hiddenOver)
        {
            this.written.set(edgeId, written);
        }
        else
        {
            this.written.delete(edgeId);
        }
        this.forgetIfNothingWanted(edgeId, wanted);
    }

    /**
     * Vergisst das gewünschte Aussehen einer Kante, sobald es {@link NOTHING_WANTED} ist, damit die Map nicht wächst.
     *
     * @param edgeId die Kante
     * @param wanted ihr gewünschtes Aussehen
     */
    private forgetIfNothingWanted(edgeId: string, wanted: WantedLook): void
    {
        if (!wanted.route && !wanted.hidden)
        {
            this.wanted.delete(edgeId);
        }
    }
}

/**
 * Ersetzt den geschriebenen Routen-Style durch den gewünschten. Entfernt Eigenschaften,
 * die der neue Style nicht mehr setzt, z. B. Eckenradien oder Label-Abstände.
 *
 * @param edge die Kante, auf die geschrieben wird
 * @param from der Routen-Style, der jetzt auf ihr liegt, falls vorhanden
 * @param to   der zu schreibende Routen-Style, undefined = die eigene Linie des Stylesheets
 */
function writeRoute(edge: SingularElementArgument, from: RouteLook | undefined, to: RouteLook | undefined): void
{
    if (!to)
    {
        edge.removeStyle(SEGMENT_STYLE_PROPERTIES.join(" "));
        return;
    }
    const leftOver: (keyof EdgeSegmentStyle)[] = from ?
        SEGMENT_STYLE_PROPERTIES.filter((property: keyof EdgeSegmentStyle) =>
            property in from.style && !(property in to.style)
        ) :
        [];
    if (leftOver.length)
    {
        edge.removeStyle(leftOver.join(" "));
    }
    edge.style(to.style);
}

/**
 * Eine ausgeblendete Kante behält `opacity`, damit Cytoscape sie weiter als sichtbar zählt
 * und sie geroutet wird: `line-opacity` blendet die Linie und beide Pfeile aus (die mit ihr
 * gezeichnet werden), `text-opacity` das Label samt Hintergrund.
 */
const HIDING_PROPERTIES: readonly HidingProperty[] = ["line-opacity", "text-opacity"];
/** Eine der {@link HIDING_PROPERTIES}. */
type HidingProperty = "line-opacity" | "text-opacity";

/**
 * Macht eine Kante unsichtbar.
 *
 * @param edge die auszublendende Kante
 * @returns die eigenen Bypässe der Anwendung für die Ausblend-Eigenschaften, für {@link unhideEdge}
 */
function hideEdge(edge: SingularElementArgument): Partial<Record<HidingProperty, string>>
{
    const appBypasses: Partial<Record<HidingProperty, string>> = {};
    for (const property of HIDING_PROPERTIES)
    {
        const bypass: string | undefined = bypassOf(edge, property);
        if (bypass !== undefined)
        {
            appBypasses[property] = bypass;
        }
        edge.style(property, 0);
    }
    return appBypasses;
}

/**
 * Macht eine ausgeblendete Kante wieder sichtbar.
 *
 * @param edge        die einzublendende Kante
 * @param appBypasses was {@link hideEdge} für sie zurückgegeben hat. Eigenschaften ohne Wert gehen ans Stylesheet zurück
 */
function unhideEdge(edge: SingularElementArgument, appBypasses: Partial<Record<HidingProperty, string>>): void
{
    for (const property of HIDING_PROPERTIES)
    {
        const bypass: string | undefined = appBypasses[property];
        if (bypass === undefined)
        {
            edge.removeStyle(property);
        }
        else
        {
            edge.style(property, bypass);
        }
    }
}

/**
 * Der Bypass der Kante für eine Style-Eigenschaft, den die Anwendung gesetzt hat. Cytoscape
 * markiert Eigenschaften mit Bypass im geparsten Style, den pstyle() zurückgibt. Beides steht
 * nicht in seinen Typings.
 *
 * @param edge     die Kante
 * @param property ein Style-Eigenschaftsname
 * @returns der Bypass-Wert als Text oder undefined, wenn die Eigenschaft aus dem Stylesheet kommt
 */
function bypassOf(edge: SingularElementArgument, property: string): string | undefined
{
    const parsed: { bypass?: boolean; strValue?: string; } | undefined = (
        edge as unknown as { pstyle(name: string): { bypass?: boolean; strValue?: string; } | undefined; }
    ).pstyle(property);
    return parsed?.bypass ? parsed.strValue : undefined;
}

/**
 * Ob sich ein Knoten bewegt hat, seit die Routen berechnet wurden.
 *
 * @param node            der Knoten
 * @param routedPositions Knoten-ID -> Position beim Berechnen der Routen
 * @returns true, wenn er jetzt woanders ist. Ein Knoten ohne geroutete Position zählt als bewegt
 */
function hasMoved(node: NodeSingular, routedPositions: ReadonlyMap<string, Point>): boolean
{
    const routed: Point | undefined = routedPositions.get(node.id());
    const { x, y }: Position = node.position();
    return routed === undefined || routed.x !== x || routed.y !== y;
}
