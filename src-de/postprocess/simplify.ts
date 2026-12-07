/** Bereinigt die Punkte, die libavoid zurückgibt. */

import type { Point } from "../shared/geometry";

/** libavoid gibt Gleitkomma-Rauschen wie 12.000000001 zurück, daher werden Koordinaten auf 1/1000 px gerundet. */
const COORDINATE_PRECISION: number = 1000;
/** Ein Punkt, der so nah an der Linie durch seine Nachbarn liegt, liegt auf ihr. */
const COLLINEAR_TOLERANCE: number = 1e-6;

/**
 * Rundet eine Koordinate auf 1/{@link COORDINATE_PRECISION} px. Auch SegmentIndex rundet damit
 * die Positionen, auf die er Segmente verschiebt, sodass verschobene und nicht verschobene Punkte als gleich gelten.
 *
 * @param value eine x- oder y-Koordinate
 * @returns die gerundete Koordinate
 */
export const roundCoordinate: (value: number) => number = (value: number): number =>
    Math.round(value * COORDINATE_PRECISION) / COORDINATE_PRECISION;

/**
 * Rundet Gleitkomma-Rauschen weg und entfernt doppelte Punkte und Punkte, die auf einem
 * geraden Segment zwischen dessen Enden liegen.
 *
 * @param points eine Route, wie libavoid sie zurückgibt
 * @returns eine neue Route nur mit ihren Endpunkten und Knicken
 */
export function simplify(points: readonly Point[]): Point[]
{
    const result: Point[] = [];
    for (const { x, y } of points)
    {
        const point: Point = { x: roundCoordinate(x), y: roundCoordinate(y) };
        const last: Point | undefined = result[result.length - 1];
        if (last && last.x === point.x && last.y === point.y)
        {
            continue;
        }
        const beforeLast: Point | undefined = result[result.length - 2];
        if (last && beforeLast && continuesStraight(beforeLast, last, point))
        {
            result[result.length - 1] = point;
            continue;
        }
        result.push(point);
    }
    return result;
}

/**
 * Ob ein Pfad gerade durch seinen mittleren Punkt läuft.
 *
 * @param a der Punkt davor
 * @param b der zu prüfende Punkt
 * @param c der Punkt danach
 * @returns true, wenn `b` auf der Geraden von `a` nach `c` liegt und der Pfad bei `b` nicht umkehrt
 */
function continuesStraight(a: Point, b: Point, c: Point): boolean
{
    const cross: number = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const sameDirection: boolean = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) >= 0;
    return Math.abs(cross) < COLLINEAR_TOLERANCE && sameDirection;
}
