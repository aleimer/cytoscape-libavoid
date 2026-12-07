/**
 * Setzt die breiteste Kante in die Mitte einer Knotenseite, an der mehr als zwei Kanten
 * hängen, egal ob sie dort beginnen oder enden. libavoid fächert die Kanten entlang der
 * Seite in der Reihenfolge ihrer Richtungen auf, sodass die Mitte an die Kante geht, die
 * geradeaus läuft. Dieser Schritt ordnet den Fächer um, sodass die breiteste Kante in der
 * Mitte der Seite ansetzt und die übrigen ihre Reihenfolge um sie herum behalten. Wo das
 * Kreuzungen hinzufügen würde, z. B. eine dünne Kante, die über eine breite geschoben wird,
 * die zu ihr hin abbiegt, kommt die breiteste trotzdem in die Mitte, wobei mehr der übrigen
 * auf einer Seite von ihr liegen, falls das keine hinzufügt. Sonst behält die Seite den Fächer
 * von libavoid. Dasselbe gilt für Überlappungen, z. B. eine dünne Kante zwischen zwei
 * Knoten, die um die breiteste Kante der Seite des einen Knotens gepackt wird und dabei in
 * eine breitere am anderen hineinreicht.
 *
 * libavoid legt die Knicke einer nach oben und einer nach unten abbiegenden Kante oft auf
 * dieselbe Linie, da sie sich nicht berühren. Nach dem Umordnen des Fächers können sie
 * neben dem Knoten ein paar Pixel übereinanderliegen. Daher nach diesem Schritt erneut
 * Überlappungen trennen.
 *
 * „Ende“ meint unten jedes Ende einer Kante: ihren Anfang an der Quelle oder ihr Ende
 * am Ziel.
 */

import { itemAt } from "../shared/errors";
import { otherAxis } from "../shared/geometry";
import type { Point, Side } from "../shared/geometry";
import type { RouteGeometry } from "./route-geometry";
import type { Segment, SegmentEnd } from "./segment";

/** Seiten mit weniger Kanten behalten den Fächer von libavoid. */
const MIN_ENDS: number = 3;
/**
 * Ein Fächer, der nicht auf die Seite passt, wird in Schritten von 1/SQUEEZE_STEPS seiner
 * Abstände gestaucht, bis hinunter zu {@link MIN_SQUEEZE_STEPS} davon. Darunter wird der volle
 * Fächer so wenig wie nötig aus der Mitte verschoben, damit er passt, siehe {@link shiftedFan}.
 */
const SQUEEZE_STEPS: number = 10;
/** Die stärkste Stauchung eines Fächers, in Schritten von 1/{@link SQUEEZE_STEPS}. */
const MIN_SQUEEZE_STEPS: number = 2;

/** Ein Kantenende auf einer Knotenseite, Anfang oder Ende: das End-Segment und welches seiner Enden es ist. */
interface SideEnd
{
    /** Das erste oder letzte Segment der Route. */
    segment: Segment;
    /** Welches seiner Enden auf der Seite liegt. */
    end: SegmentEnd;
}

/**
 * Ordnet die Kanten auf jeder Knotenseite um, an der mindestens {@link MIN_ENDS} von ihnen
 * beginnen oder enden, sodass die breiteste in der Mitte der Seite ansetzt. Seiten bleiben,
 * wie sie sind, wo die Enden nicht aufgefächert sind, wo kein Fächer passt, auch nicht
 * gestaucht oder verschoben, oder wo jeder Platz für die breiteste Kreuzungen oder
 * Überlappungen hinzufügt. Danach Überlappungen trennen, siehe Anfang der Datei.
 *
 * @param geometry die Routen, werden direkt geändert
 * @param spacing  Abstand zwischen benachbarten Strichen (px)
 */
export function centreWidestEdges(geometry: RouteGeometry, spacing: number): void
{
    for (const ends of endsBySide(geometry).values())
    {
        if (ends.length >= MIN_ENDS)
        {
            centreWidest(geometry, ends, spacing);
        }
    }
}

/**
 * Die End-Segmente aller Routen, gruppiert nach der Knotenseite, an der sie enden.
 *
 * @param geometry die Routen
 * @returns `"nodeId side"` -> die Enden auf dieser Seite. Enden, die nicht auf einer Seite quer zu ihrem Segment liegen,
 *   bleiben weg
 */
function endsBySide(geometry: RouteGeometry): Map<string, SideEnd[]>
{
    const bySide: Map<string, SideEnd[]> = new Map<string, SideEnd[]>();
    for (const segment of geometry.segments)
    {
        for (const end of segment.ends)
        {
            if (!segment.sideInterval(end))
            {
                continue; // nicht auf einer Seite quer zum Segment
            }
            const key: string = `${end.node.id} ${sideOf(segment, end)}`;
            bySide.set(key, [...(bySide.get(key) ?? []), { segment, end }]);
        }
    }
    return bySide;
}

/**
 * Die Seite seines Knotens, an der ein End-Segment endet.
 *
 * @param segment ein End-Segment
 * @param end     eines seiner {@link Segment.ends}
 * @returns oben oder unten für ein senkrechtes Segment, links oder rechts für ein waagrechtes
 */
function sideOf(segment: Segment, { node, pointIndex }: SegmentEnd): Side
{
    const end: Point = itemAt(segment.route, pointIndex);
    return segment.positionAxis === "x" ? (end.y < node.y ? "top" : "bottom") : end.x < node.x ? "left" : "right";
}

/**
 * Verschiebt die Enden einer Seite so, dass die breiteste in der Mitte liegt, so wenig
 * wie nötig gestaucht, auf dem Platz des Fächers, der seiner Mitte am nächsten liegt und weder
 * Kreuzungen noch Überlappungen hinzufügt. Gibt es keinen solchen, bleibt die Seite, wie sie war.
 *
 * @param geometry die Routen, werden direkt geändert
 * @param ends     die Enden auf einer Knotenseite, mindestens {@link MIN_ENDS}
 * @param spacing  Abstand zwischen benachbarten Strichen (px)
 */
function centreWidest(geometry: RouteGeometry, ends: SideEnd[], spacing: number): void
{
    if (ends.some(({ segment }: SideEnd) => !segment.movable))
    {
        return;
    }
    const fan: Segment[] = ends.map(({ segment }: SideEnd) => segment).sort((a: Segment, b: Segment) =>
        a.position - b.position
    );
    if (itemAt(fan, 0).position === itemAt(fan, fan.length - 1).position)
    {
        return; // nicht aufgefächert, siehe nudgeConnectedSegments
    }
    const centre: number = itemAt(ends, 0).end.node[itemAt(fan, 0).positionAxis];
    const widest: Segment = itemAt(
        [...fan].sort(
            (a: Segment, b: Segment) =>
                b.width - a.width ||
                Math.abs(a.position - centre) - Math.abs(b.position - centre) ||
                a.edgeId.localeCompare(b.edgeId),
        ),
        0,
    );

    // die übrigen behalten ihre Reihenfolge. Die breiteste kommt auf den mittleren Platz, auf der Seite, von der sie kam
    const originalSlot: number = fan.indexOf(widest);
    const middleSlot: number = originalSlot < (fan.length - 1) / 2 ?
        Math.floor((fan.length - 1) / 2) :
        Math.ceil((fan.length - 1) / 2);
    const others: Segment[] = fan.filter((segment: Segment) => segment !== widest);
    /**
     * wo der mittlere Platz Kreuzungen hinzufügt, tut es einer weiter außen vielleicht nicht:
     * die übrigen liegen dann mehr auf einer Seite, z. B. weg von der Richtung, in die die breiteste abbiegt
     */
    const slots: number[] = fan
        .map((_: Segment, slot: number) => slot)
        .sort((a: number, b: number) =>
            Math.abs(a - middleSlot) - Math.abs(b - middleSlot) || Math.abs(a - originalSlot) - Math.abs(b - originalSlot)
        );

    // ein End-Segment zu verschieben, dehnt das nächste seiner Route, das dann andere Kanten kreuzen kann
    const affected: Set<Segment> = geometry.withRouteNeighbours(fan);
    const crossingsBefore: number = crossingsOf(geometry, affected);
    const overlapBefore: number = geometry.overlapLengthOf(fan);
    const previous: number[] = fan.map((segment: Segment) => segment.position);

    // wo kein Fächer mit der breitesten in der Mitte passt, einer, der zum vorhandenen Platz hin verschoben ist
    for (const fanOf of [fittingFan, shiftedFan])
    {
        for (const slot of slots)
        {
            const order: Segment[] = [...others];
            order.splice(slot, 0, widest);
            const packed: number[] | undefined = fanOf(geometry, order, slot, centre, spacing);
            if (!packed)
            {
                continue;
            }
            const loose: number[] = loosenedFan(order, slot, packed);
            for (const positions of fits(geometry, order, loose) ? [packed, loose] : [packed])
            {
                order.forEach((segment: Segment, i: number) => geometry.move(segment, itemAt(positions, i)));
                if (crossingsOf(geometry, affected) <= crossingsBefore && geometry.overlapLengthOf(fan) <= overlapBefore)
                {
                    return;
                }
                fan.forEach((segment: Segment, i: number) => geometry.move(segment, itemAt(previous, i)));
            }
        }
    }
}

/**
 * Der volle gepackte Fächer mit einem Platz in der Mitte, so wenig wie nötig verschoben,
 * damit er in die freien Intervalle passt, z. B. weg von dem Knoten, zu dem die inneren
 * Kanten des Fächers abbiegen.
 *
 * @param geometry für die freien Intervalle
 * @param order    die Segmente in ihrer neuen Reihenfolge entlang der Seite
 * @param slot     der Index in `order`, der auf `centre` kommt
 * @param centre   die Mitte der Seite auf der Achse der Segmente
 * @param spacing  Abstand zwischen benachbarten Strichen (px)
 * @returns eine Position für jedes Segment von `order` oder undefined, wenn der Fächer nirgends passt
 */
function shiftedFan(
    geometry: RouteGeometry,
    order: readonly Segment[],
    slot: number,
    centre: number,
    spacing: number,
): number[] | undefined
{
    const positions: number[] = fanPositions(pitchesOf(order, spacing), slot, centre, 1);
    let low: number = -Infinity;
    let high: number = Infinity;
    order.forEach((segment: Segment, i: number) =>
    {
        const [freeLow, freeHigh]: [number, number] = geometry.freeInterval(segment);
        low = Math.max(low, freeLow - itemAt(positions, i));
        high = Math.min(high, freeHigh - itemAt(positions, i));
    });
    if (low > high)
    {
        return undefined;
    }
    const shift: number = Math.min(Math.max(0, low), high);
    return positions.map((position: number) => position + shift);
}

/**
 * Der gepackte Fächer, aber Segmente, die schon weiter außen liegen als ihre gepackte
 * Position, bleiben dort, und ebenso die dahinter. Ein Segment zwischen zwei Knoten liegt
 * an einer Seite von jedem. Um die breiteste Kante dieser Seite gepackt, kann es in eine
 * breitere am anderen Knoten hineinreichen, wo es schon gepackt ist.
 *
 * @param order  die Segmente in ihrer neuen Reihenfolge entlang der Seite
 * @param slot   der Index der breitesten in `order`. Sie behält ihre gepackte Position
 * @param packed die gepackte Position jedes Segments, siehe {@link fittingFan} und {@link shiftedFan}
 * @returns eine Position für jedes Segment von `order`, nie näher an der Mitte als gepackt
 */
function loosenedFan(order: readonly Segment[], slot: number, packed: readonly number[]): number[]
{
    const loose: number[] = [...packed];
    for (let i: number = slot + 1; i < order.length; i++)
    {
        loose[i] = Math.max(itemAt(loose, i - 1) + itemAt(packed, i) - itemAt(packed, i - 1), itemAt(order, i).position);
    }
    for (let i: number = slot - 1; i >= 0; i--)
    {
        loose[i] = Math.min(itemAt(loose, i + 1) - (itemAt(packed, i + 1) - itemAt(packed, i)), itemAt(order, i).position);
    }
    return loose;
}

/**
 * Ob Segmente auf neue Positionen verschoben werden dürfen.
 *
 * @param geometry  für die freien Intervalle
 * @param order     die Segmente
 * @param positions eine Position für jedes, in derselben Reihenfolge
 * @returns true, wenn jede Position im {@link RouteGeometry.freeInterval} ihres Segments liegt
 */
function fits(geometry: RouteGeometry, order: readonly Segment[], positions: readonly number[]): boolean
{
    return order.every((segment: Segment, i: number) =>
    {
        const [low, high]: [number, number] = geometry.freeInterval(segment);
        return low <= itemAt(positions, i) && itemAt(positions, i) <= high;
    });
}

/**
 * Der Fächer, um einen Platz in der Mitte gepackt: benachbarte Striche `spacing`
 * auseinander. Die Abstände von libavoid würden den Fächer über die ganze Seite verteilen
 * und die breiteste nach dem Verschieben weit weg von den übrigen lassen.
 *
 * @param geometry für die freien Intervalle
 * @param order    die Segmente in ihrer neuen Reihenfolge entlang der Seite
 * @param slot     der Index in `order`, der auf `centre` kommt
 * @param centre   die Mitte der Seite auf der Achse der Segmente
 * @param spacing  Abstand zwischen benachbarten Strichen (px)
 * @returns eine Position für jedes Segment von `order`: der volle Fächer, wenn er passt, sonst
 *   so wenig wie möglich gestaucht, oder undefined, wenn selbst der am stärksten gestauchte nicht passt
 */
function fittingFan(
    geometry: RouteGeometry,
    order: readonly Segment[],
    slot: number,
    centre: number,
    spacing: number,
): number[] | undefined
{
    const pitches: number[] = pitchesOf(order, spacing);
    for (let steps: number = SQUEEZE_STEPS; steps >= MIN_SQUEEZE_STEPS; steps--)
    {
        const positions: number[] = fanPositions(pitches, slot, centre, steps / SQUEEZE_STEPS);
        if (fits(geometry, order, positions))
        {
            return positions;
        }
    }
    return undefined;
}

/**
 * Wie oft Segmente Segmente anderer Kanten kreuzen.
 *
 * @param geometry die Routen
 * @param segments die Segmente, für die gezählt wird
 * @returns die Zahl der Kreuzungen. Eine Kreuzung zwischen zwei von `segments` zählt doppelt
 */
function crossingsOf(geometry: RouteGeometry, segments: ReadonlySet<Segment>): number
{
    let crossings: number = 0;
    for (const segment of segments)
    {
        const [from, to]: [number, number] = segment.span;
        for (const across of geometry.segmentsBetween(otherAxis(segment.positionAxis), from, to))
        {
            if (segment.crosses(across))
            {
                crossings++;
            }
        }
    }
    return crossings;
}

/**
 * Abstände zwischen benachbarten Segmenten eines gepackten Fächers: ihre Striche `spacing` auseinander.
 *
 * @param order   die Segmente in ihrer Reihenfolge entlang der Seite
 * @param spacing Abstand zwischen benachbarten Strichen (px)
 * @returns ein Abstand weniger, als es Segmente gibt
 */
function pitchesOf(order: readonly Segment[], spacing: number): number[]
{
    return order.slice(1).map((segment: Segment, i: number) => (itemAt(order, i).width + segment.width) / 2 + spacing);
}

/**
 * Positionen eines Fächers um einen Platz.
 *
 * @param pitches die Abstände zwischen Nachbarn, siehe {@link pitchesOf}
 * @param slot    der Index, der auf `centre` kommt
 * @param centre  wohin dieser Platz kommt
 * @param squeeze Faktor für die Abstände, 1 = voller Fächer
 * @returns eine Position pro Platz, von unten nach oben
 */
function fanPositions(pitches: readonly number[], slot: number, centre: number, squeeze: number): number[]
{
    const offsets: number[] = [0];
    for (const pitch of pitches)
    {
        offsets.push(itemAt(offsets, offsets.length - 1) + pitch * squeeze);
    }
    return offsets.map((offset: number) => centre + offset - itemAt(offsets, slot));
}
