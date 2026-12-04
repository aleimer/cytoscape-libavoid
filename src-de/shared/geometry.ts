/**
 * Einfache Geometrie, die alle Teile des Plugins teilen: Punkte, Seiten und Achsen
 * achsenparalleler Rechtecke. Weiß nichts über Graphen, Cytoscape oder libavoid.
 */

/** Eine Position in Modellkoordinaten, wie bei Cytoscape: y wächst nach unten. */
export interface Point
{
    /** Waagrechte Koordinate, wächst nach rechts. */
    x: number;
    /** Senkrechte Koordinate, wächst nach unten. */
    y: number;
}

/** Ein achsenparalleles Rechteck um seine Mitte, wie ein Graphknoten. */
export interface Rect
{
    /** x der Mitte. */
    x: number;
    /** y der Mitte. */
    y: number;
    /** Ganze Breite, von der linken bis zur rechten Seite. */
    width: number;
    /** Ganze Höhe, von der oberen bis zur unteren Seite. */
    height: number;
}

/** Eine Seite eines Rechtecks; `top` ist die mit dem kleineren y. */
export type Side = "top" | "right" | "bottom" | "left";

/** Alle vier Seiten, im Uhrzeigersinn ab oben. */
export const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];

/**
 * Ob ein Wert von außen, z. B. aus der Option `edgeSides`, eine {@link Side} ist.
 *
 * @param value ein beliebiger Wert
 * @returns true, wenn er einer von {@link SIDES} ist
 */
export const isSide: (value: unknown) => value is Side = (value: unknown): value is Side => SIDES.includes(value as Side);

/** Eine Koordinatenachse. */
export type Axis = "x" | "y";

/**
 * Die rechtwinklig dazu liegende Achse, z. B. die, entlang der sich ein Segment erstreckt, wenn es sich entlang `axis` bewegt.
 *
 * @param axis x oder y
 * @returns y für x und x für y
 */
export const otherAxis: (axis: Axis) => Axis = (axis: Axis): Axis => (axis === "x" ? "y" : "x");

/**
 * Die halbe Größe eines Rechtecks auf einer Achse.
 *
 * @param rect das Rechteck
 * @param axis x für die halbe Breite, y für die halbe Höhe
 * @returns der Abstand von der Mitte zu den Seiten auf dieser Achse
 */
export const halfSize: (rect: Rect, axis: Axis) => number = (rect: Rect, axis: Axis): number =>
    (axis === "x" ? rect.width : rect.height) / 2;

/**
 * Von wo bis wo ein Rechteck auf einer Achse reicht.
 *
 * @param rect   das Rechteck
 * @param axis   die Achse, auf der gemessen wird
 * @param margin wird auf beiden Seiten ergänzt; negative Werte verkleinern die Ausdehnung
 * @returns die kleinste und die größte Koordinate auf `axis`
 */
export function extentOf(rect: Rect, axis: Axis, margin: number = 0): [low: number, high: number]
{
    const reach: number = halfSize(rect, axis) + margin;
    return [rect[axis] - reach, rect[axis] + reach];
}

/**
 * Die Seite eines Rechtecks, die einem Punkt am meisten zugewandt ist. Abstände zählen in
 * halben Größen, sodass ein breites Rechteck seine obere oder untere Seite nimmt, außer
 * der Punkt liegt deutlich daneben.
 *
 * @param rect    das Rechteck
 * @param towards der Punkt, dem die Seite zugewandt sein soll
 * @param allowed die Seiten, aus denen gewählt wird; bei Gleichstand gewinnt die zuerst genannte
 * @returns eine von `allowed`
 */
export function sideFacing(rect: Rect, towards: Point, allowed: readonly Side[] = SIDES): Side
{
    const dx: number = (towards.x - rect.x) / (halfSize(rect, "x") || 1);
    const dy: number = (towards.y - rect.y) / (halfSize(rect, "y") || 1);
    const facing: Record<Side, number> = { top: -dy, right: dx, bottom: dy, left: -dx };
    return allowed.reduce((best: Side, side: Side) => (facing[side] > facing[best] ? side : best));
}

/**
 * Die Mitte einer Seite eines Rechtecks.
 *
 * @param rect das Rechteck
 * @param side welche Seite
 * @returns der Punkt auf dem Rand, auf halber Länge dieser Seite
 */
export function sideCentre(rect: Rect, side: Side): Point
{
    const dx: number = side === "left" ? -rect.width / 2 : side === "right" ? rect.width / 2 : 0;
    const dy: number = side === "top" ? -rect.height / 2 : side === "bottom" ? rect.height / 2 : 0;
    return { x: rect.x + dx, y: rect.y + dy };
}
