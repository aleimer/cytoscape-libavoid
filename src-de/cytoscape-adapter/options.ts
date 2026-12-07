/** Die Optionen von `cy.libavoid()` und ihre Vorgaben. */

import type { EdgeSingular } from "cytoscape";
import type { Avoid } from "../libavoid/api";
import { DEFAULT_ROUTING_OPTIONS, resolveRoutingOptions } from "../routing/options";
import type { RoutingOptions } from "../routing/options";
import { checkNonNegative, checkOneOf, pluginError } from "../shared/errors";
import type { Side } from "../shared/geometry";
import type { EdgeStyleOptions } from "./route-style";

/**
 * Die Optionen, nachdem die Vorgaben angewendet sind. `cy.libavoid()` und `setOptions()`
 * nehmen beliebige Teile davon. Nur die mit `?` markierten Felder haben keine Vorgabe. Die
 * Routing-Felder sind bei {@link RoutingOptions} beschrieben.
 */
export interface LibavoidOptions extends RoutingOptions
{
    /**
     * URL von libavoid.wasm, wie die Anwendung sie ausliefert. Nicht nötig, wo libavoid-js die
     * Datei selbst findet. Nur das erste Laden verwendet sie.
     */
    wasmUrl?: string | undefined;
    /** Eine bereits geladene libavoid-Instanz (`AvoidLib.getInstance()`). Überspringt das Laden. */
    libavoid?: Avoid | undefined;
    /** Selektor der zu routenden Kanten. @default 'edge' */
    edges: string;
    /**
     * Selektor der Knoten, die als Hindernisse dienen. Kanten zu anderen sichtbaren Knoten,
     * z. B. Compound-Knoten, werden ebenfalls geroutet: Sie enden in der Mitte der Seite, die
     * zu ihrem anderen Ende zeigt, und andere Kanten dürfen diese Knoten kreuzen. Kanten
     * zwischen einem Compound-Knoten und einem Knoten darin werden nicht geroutet.
     * @default 'node:childless'
     */
    obstacles: string;
    /** Knoten-Labels zählen zum Hindernis. @default false */
    includeLabels: boolean;
    /**
     * Strichbreite einer Kante (px), um parallele Segmente auseinanderzuhalten. Wird bei jedem
     * Lauf mit jeder gerouteten Kante aufgerufen. Die Vorgabe liest den gezeichneten
     * `width`-Style, sodass das Routing Kanten so verteilt, wie sie gezeichnet werden.
     * @default der `width`-Style
     */
    edgeWidth: (edge: EdgeSingular) => number;
    /**
     * Die Seiten ihrer Knoten, an denen eine Kante beginnen (`source`) und enden (`target`) darf:
     * eine Seite oder eine Liste, fehlend = alle vier, siehe {@link EdgeSides}. Z. B. ein Fluss
     * von links nach rechts: `edge => ({ source: 'right', target: 'left' })`. Wird mit jeder
     * gerouteten Kante aufgerufen, sobald sich der Graph ändert.
     */
    edgeSides?: ((edge: EdgeSingular) => EdgeSides | undefined) | undefined;
    /** 0 = spitze Ecken, > 0 = abgerundete Ecken mit diesem Radius (px). @default 0 */
    cornerRadius: number;
    /**
     * `'middle'`: die Label-Position von Cytoscape, bei Routen mit ungerader Zahl von Knicken eine Ecke.
     * `'longest-segment'`: die Mitte des längsten Segments (ein waagrechtes, wenn es mindestens
     * halb so lang ist). Ersetzt `text-margin-x` / `-y` der Kanten.
     * @default 'middle'
     */
    labelPosition: EdgeStyleOptions["labelPosition"];
    /** Automatisch neu routen, wenn Elemente hinzugefügt, entfernt, bewegt oder geändert werden. @default true */
    live: boolean;
    /** Mit `live`: fortlaufend neu routen, während ein Knoten gezogen wird, false = nur beim Loslassen. @default true */
    rerouteOnDrag: boolean;
    /**
     * Mit `rerouteOnDrag`: Mindestpause zwischen Neu-Routings, während ein Knoten gezogen wird (ms).
     * `'auto'` = so lange, wie der letzte Lauf den Haupt-Thread belegt hat, sodass das Routing
     * höchstens etwa die Hälfte davon belegt und das Ziehen auch bei großen Graphen flüssig
     * bleibt. 0 = in jedem Frame neu routen.
     * @default 'auto'
     */
    dragRouteInterval: number | "auto";
    /**
     * Mit `rerouteOnDrag`: erst neu routen, wenn die gezogenen Knoten so lange geruht haben (ms),
     * statt schon während der Bewegung. 0 = aus. Beim Loslassen wird immer sofort geroutet.
     * @default 0
     */
    dragRouteDelay: number;
    /**
     * Die Kanten gezogener Knoten ausblenden (`line-opacity` und `text-opacity` 0), ab dem
     * Moment, in dem sie sich bewegen, bis eine Route für ihre neue Position angewendet ist,
     * statt veraltete Routen zu zeigen. Am besten kombiniert mit `dragRouteDelay` oder
     * `rerouteOnDrag: false`. Bypässe dieser beiden Eigenschaften, die die Anwendung gesetzt
     * hat, kommen beim Einblenden zurück. Solche, die während des Ausblendens gesetzt werden,
     * gehen verloren.
     * @default false
     */
    hideEdgesOnDrag: boolean;
}

/** Ergebnis der Option {@link LibavoidOptions.edgeSides}. */
export interface EdgeSides
{
    /** Die Seite(n) des Quellknotens, an denen die Kante beginnen darf, fehlend = alle vier. */
    source?: Side | readonly Side[] | undefined;
    /** Die Seite(n) des Zielknotens, an denen die Kante enden darf, fehlend = alle vier. */
    target?: Side | readonly Side[] | undefined;
}

/** Inhalt des `avoidrouted`-Events. */
export interface RoutedEventInfo
{
    /** Anzahl der gerouteten Kanten. */
    edgeCount: number;
    /** Wie lange das Routing gedauert hat (ms): libavoid plus die Nachbearbeitung. */
    routingMs: number;
    /** Vom Start des Laufs bis zu den gestylten Kanten (ms), inkl. Warten auf das Laden von libavoid. */
    totalMs: number;
}

/** Die Vorgaben von {@link LibavoidOptions}, eingefroren. `cy.libavoid(options)` legt `options` darüber. */
export const DEFAULT_OPTIONS: Readonly<LibavoidOptions> = Object.freeze({
    ...DEFAULT_ROUTING_OPTIONS,
    edges: "edge",
    obstacles: "node:childless",
    includeLabels: false,
    edgeWidth: (edge: EdgeSingular) => Number(edge.numericStyle("width")),
    cornerRadius: 0,
    labelPosition: "middle",
    live: true,
    rerouteOnDrag: true,
    dragRouteInterval: "auto",
    dragRouteDelay: 0,
    hideEdgesOnDrag: false,
});

/**
 * Legt Optionen über {@link DEFAULT_OPTIONS}, prüft sie und friert das Ergebnis ein.
 *
 * @param options die zu ändernden Werte, z. B. aus `cy.libavoid(options)` oder `setOptions()`
 * @returns die vollständigen Optionen, eingefroren
 * @throws {Error} bei ungültigen Werten, siehe auch {@link resolveRoutingOptions}
 */
export function resolveOptions(options: Partial<LibavoidOptions>): Readonly<LibavoidOptions>
{
    const resolved: Readonly<LibavoidOptions> = resolveRoutingOptions(DEFAULT_OPTIONS, options);
    checkNonNegative("cornerRadius", resolved.cornerRadius);
    checkNonNegative("dragRouteDelay", resolved.dragRouteDelay);
    if (resolved.dragRouteInterval !== "auto")
    {
        checkNonNegative("dragRouteInterval", resolved.dragRouteInterval);
    }
    checkOneOf("labelPosition", resolved.labelPosition, ["middle", "longest-segment"]);
    for (const name of ["edges", "obstacles"] as const)
    {
        if (typeof resolved[name] !== "string")
        {
            throw pluginError(`option ${name} must be a selector string`);
        }
    }
    if (typeof resolved.edgeWidth !== "function")
    {
        throw pluginError("option edgeWidth must be a function");
    }
    if (resolved.edgeSides !== undefined && typeof resolved.edgeSides !== "function")
    {
        throw pluginError("option edgeSides must be a function");
    }
    return resolved;
}
