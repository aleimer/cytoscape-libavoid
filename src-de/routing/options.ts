/** Die Optionen von EdgeRouter. */

import { ROUTING_OPTION_NAMES, ROUTING_PARAMETER_NAMES } from "../libavoid/api";
import type { RoutingOptionName, RoutingParameterName } from "../libavoid/api";
import { checkNonNegative, pluginError } from "../shared/errors";

/**
 * Die Routing-Einstellungen, die das Plugin auswertet: Manche gibt es an libavoid weiter
 * (z. B. `shapeBufferDistance`), die übrigen steuern die Nachbearbeitung (Trennen, Umwege).
 */
export interface PluginRoutingOptions
{
    /** Abstand zwischen benachbarten parallelen Kanten (px). @default 2 */
    edgeSpacing: number;
    /**
     * Abstand, den Kanten zu den Knoten halten, an denen sie vorbeilaufen (px), der gleichnamige Parameter von libavoid.
     * @default 12
     */
    shapeBufferDistance: number;
    /**
     * Abstand zwischen parallelen Segmenten (px), der gleichnamige Parameter von libavoid.
     * `'auto'` = breiteste Kante + `edgeSpacing`, mindestens 4.
     * @default 'auto'
     */
    idealNudgingDistance: number | "auto";
    /**
     * Kantenenden auseinanderschieben, die sich einen Pin in der Mitte einer Knotenseite teilen,
     * die Option `nudgeOrthogonalSegmentsConnectedToShapes` von libavoid.
     * @default true
     */
    nudgeConnectedSegments: boolean;
    /**
     * Parallele Segmente auseinanderschieben, die libavoid übereinanderliegen lässt, z. B. wo
     * sich viele Kanten eine enge Lücke zwischen Knoten teilen oder am selben Pin enden
     * (siehe `separateOverlaps()` in overlap-separator.ts).
     * @default true
     */
    separateOverlaps: boolean;
    /**
     * Wo zwischen zwei Knoten mehr Kanten durchlaufen, als dort Platz haben, die Kanten, die
     * über eine lange Strecke durchlaufen, außen herum routen, durch die nächste breitere Lücke
     * zwischen Knoten (ein zweiter libavoid-Lauf, der nur behalten wird, wenn er weniger überlappt).
     * @default true
     */
    detourCrowdedAreas: boolean;
}

/**
 * Die eigenen Einstellungen von libavoid unter ihren libavoid-Namen, unverändert
 * weitergegeben. Sie stimmen nur den Routing-Schritt von libavoid ab, nicht die
 * Nachbearbeitung, und gewinnen gegen die Werte, die das Plugin aus
 * {@link PluginRoutingOptions} ableitet. Unbekannte Namen werfen einen Fehler.
 */
export interface RawLibavoidOptions
{
    /**
     * RoutingParameters von libavoid (Zahlen), z. B. `{ crossingPenalty: 200 }`. Ein
     * weggelassener Name behält die Vorgabe von libavoid, außer den beiden, die das Plugin selbst setzt.
     *
     * - `segmentPenalty`: Kosten jedes Segments nach dem ersten. Höher: weniger Knicke.
     * - `anglePenalty`: Kosten von Knicken, die keine rechten Winkel sind (bei orthogonalen Routen nicht verwendet).
     * - `crossingPenalty`: Kosten für das Kreuzen einer anderen Kante. Höher: weniger Kreuzungen, längere Routen.
     * - `clusterCrossingPenalty`: Kosten für das Kreuzen einer Cluster-Grenze (das Plugin nutzt keine Cluster).
     * - `fixedSharedPathPenalty`: Kosten für einen gemeinsamen Weg mit einer Kante, deren Route fest ist.
     * - `portDirectionPenalty`: Kosten dafür, einen Pin in eine andere Richtung zu verlassen als die, in die er zeigt.
     * - `shapeBufferDistance`: vom Plugin aus `shapeBufferDistance` gesetzt.
     * - `idealNudgingDistance`: vom Plugin aus `idealNudgingDistance` gesetzt.
     * - `reverseDirectionPenalty`: Kosten einer Route, die sich von ihrem Ziel entfernt.
     *
     * @default {}
     */
    routingParameters: Partial<Record<RoutingParameterName, number>>;
    /**
     * RoutingOptions von libavoid (an / aus), z. B. `{ nudgeSharedPathsWithCommonEndPoint: false }`.
     * Ein weggelassener Name behält die Vorgabe von libavoid, außer den beiden, die das Plugin selbst setzt.
     *
     * - `nudgeOrthogonalSegmentsConnectedToShapes`: vom Plugin aus `nudgeConnectedSegments` gesetzt.
     * - `improveHyperedgeRoutesMovingJunctions`: nur Hyperkanten (vom Plugin nicht genutzt), libavoid: an.
     * - `penaliseOrthogonalSharedPathsAtConnEnds`: gemeinsame Wege neben Kantenenden vermeiden (libavoid: aus).
     * - `nudgeOrthogonalTouchingColinearSegments`: auch Segmente auseinanderschieben, die sich nur Ende an Ende berühren
     *   (libavoid: aus).
     * - `performUnifyingNudgingPreprocessingStep`: vom Plugin **aus**geschaltet (in libavoid an), da es
     *   ~98 % der Routing-Zeit für etwas weniger Knicke braucht.
     * - `improveHyperedgeRoutesMovingAddingAndDeletingJunctions`: nur Hyperkanten (libavoid: aus).
     * - `nudgeSharedPathsWithCommonEndPoint`: Kanten auseinanderschieben, die sich einen Weg und ein Ende teilen (libavoid:
     *   an).
     *
     * @default {}
     */
    routingOptions: Partial<Record<RoutingOptionName, boolean>>;
}

/** Alle Optionen von EdgeRouter: die eigenen des Plugins und die rohen von libavoid. */
export type RoutingOptions = PluginRoutingOptions & RawLibavoidOptions;

/** Die Vorgaben von {@link RoutingOptions}, eingefroren. */
export const DEFAULT_ROUTING_OPTIONS: Readonly<RoutingOptions> = Object.freeze({
    edgeSpacing: 2,
    shapeBufferDistance: 12,
    idealNudgingDistance: "auto",
    nudgeConnectedSegments: true,
    separateOverlaps: true,
    detourCrowdedAreas: true,
    routingParameters: Object.freeze({}),
    routingOptions: Object.freeze({}),
});

/**
 * Legt Optionen über die Vorgaben, prüft die Routing-Optionen und friert das Ergebnis ein.
 * Die verschachtelten Objekte werden kopiert und daher nie geteilt.
 *
 * @param defaults die vollständigen Vorgaben, z. B. {@link DEFAULT_ROUTING_OPTIONS}
 * @param options  die zu ändernden Werte
 * @returns die zusammengeführten Optionen, eingefroren
 * @throws {Error} bei ungültigen Werten und unbekannten libavoid-Namen
 */
export function resolveRoutingOptions<T extends RoutingOptions>(
    defaults: Readonly<T>,
    options: Partial<T>,
): Readonly<T>
{
    // die Vorgaben setzen beide verschachtelten Objekte, daher sind die zusammengeführten nie undefined
    const merged: T = { ...defaults, ...options };
    merged.routingParameters = Object.freeze({ ...merged.routingParameters }) as T["routingParameters"];
    merged.routingOptions = Object.freeze({ ...merged.routingOptions }) as T["routingOptions"];
    checkPluginRoutingOptions(merged);
    checkRawLibavoidOptions(merged);
    return Object.freeze(merged);
}

/**
 * Prüft die Werte der eigenen Routing-Optionen des Plugins.
 *
 * @param options die zusammengeführten Optionen
 * @throws {Error} bei negativen oder nicht numerischen Abständen
 */
function checkPluginRoutingOptions(options: PluginRoutingOptions): void
{
    checkNonNegative("edgeSpacing", options.edgeSpacing);
    checkNonNegative("shapeBufferDistance", options.shapeBufferDistance);
    if (options.idealNudgingDistance !== "auto")
    {
        checkNonNegative("idealNudgingDistance", options.idealNudgingDistance);
    }
}

/**
 * Prüft die Namen und Werte der rohen Optionen von libavoid. Ohne die Prüfung würden
 * unbekannte Namen erst scheitern, wenn libavoid geladen ist und ein Lauf beginnt.
 *
 * @param options die zusammengeführten Optionen
 * @throws {Error} bei Namen, die libavoid nicht kennt, und Werten des falschen Typs
 */
function checkRawLibavoidOptions(options: RawLibavoidOptions): void
{
    for (const [name, value] of Object.entries(options.routingParameters))
    {
        if (!isOneOf(name, ROUTING_PARAMETER_NAMES))
        {
            throw pluginError(`unknown routing parameter "${name}"`);
        }
        if (value !== undefined && !Number.isFinite(value))
        {
            throw pluginError(`routing parameter "${name}" must be a number`);
        }
    }
    for (const [name, value] of Object.entries(options.routingOptions))
    {
        if (!isOneOf(name, ROUTING_OPTION_NAMES))
        {
            throw pluginError(`unknown routing option "${name}"`);
        }
        if (value !== undefined && typeof value !== "boolean")
        {
            throw pluginError(`routing option "${name}" must be a boolean`);
        }
    }
}

/**
 * Ob ein Name in einer Liste von Namen steht.
 *
 * @param name  der gesuchte Name
 * @param names z. B. {@link ROUTING_PARAMETER_NAMES}
 * @returns true, wenn `names` `name` enthält
 */
const isOneOf: (name: string, names: readonly string[]) => boolean = (name: string, names: readonly string[]): boolean =>
    names.includes(name);
