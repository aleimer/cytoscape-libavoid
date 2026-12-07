// Ein Ersatz für libavoid in den Karma-Specs, die ohne libavoid.wasm laufen. Selbst kein Test.
import type { Avoid } from "../src";
import type { Point } from "../src";
import { ROUTING_OPTION_NAMES, ROUTING_PARAMETER_NAMES } from "../src/libavoid/api";

/**
 * Ein Pin, wie er mit `shape.addPin()` hinzugefügt wird: seine Klasse, wo er sitzt und in welche Richtungen er verlassen werden
 * darf.
 */
export interface FakePin
{
    /** Die Pin-Klasse, auf die sich Verbinder beziehen. */
    classId: number;
    /** Anteil an der Breite der Form, 0 = linker Rand. */
    x: number;
    /** Anteil an der Höhe der Form, 0 = oberer Rand. */
    y: number;
    /** ConnDirFlag-Bits. */
    directions: number;
    /** Von `setExclusive()` gesetzt, bis dahin undefined. */
    exclusive: boolean | undefined;
}

/** Eine Form, wie sie mit `router.addShape()` hinzugefügt wird. */
export interface FakeShape
{
    /** Das Rechteck, linke obere Ecke und Größe. */
    rect: { x: number; y: number; width: number; height: number; };
    /** Ihre Pins, in der Reihenfolge, in der sie hinzugefügt wurden. */
    pins: FakePin[];
    /** Fügt einen Pin hinzu, wie es ShapeRef von libavoid-js tut. */
    addPin(pin: Omit<FakePin, "exclusive">): { setExclusive(exclusive: boolean): void; };
}

/** Ein Verbinderende: eine Pin-Klasse einer Form oder ein freier Punkt. */
type FakeEnd = { shape: FakeShape; pin: number; } | Point;

/** Ein Verbinder, wie er mit `router.addConnector()` hinzugefügt wird. */
export interface FakeConnector
{
    /** Wo er beginnt. */
    source: FakeEnd;
    /** Wo er endet. */
    target: FakeEnd;
    /** Von `setRoutingCheckpoints()` gesetzt. */
    checkpoints: Point[];
    /** Von `processTransaction()` gesetzt. */
    route: Point[];
    /** Setzt die Punkte, durch die die Route führt. */
    setRoutingCheckpoints(points: Point[]): void;
    /** Die Route des letzten `processTransaction()`. */
    displayRoute(): Point[];
}

/** Ein Router, wie er mit `new avoid.Router()` erzeugt wird. Er zeichnet auf, was er bekommt. */
export interface FakeRouter
{
    /** Das RouterFlag, mit dem er erzeugt wurde. */
    flag: number;
    /** RoutingParameter-Wert -> der zuletzt gesetzte Wert. */
    parameters: Map<number, number>;
    /** RoutingOption-Wert -> der zuletzt gesetzte Wert. */
    options: Map<number, boolean>;
    /** Die Formen, in der Reihenfolge, in der sie hinzugefügt wurden. */
    shapes: FakeShape[];
    /** Die Verbinder, in der Reihenfolge, in der sie hinzugefügt wurden. */
    connectors: FakeConnector[];
    /** Wie oft `processTransaction()` lief. */
    transactions: number;
    /** Von `delete()` gesetzt. */
    deleted: boolean;
}

/** Die nachgebildete libavoid-Instanz und was von ihr verlangt wurde. */
export interface FakeLibavoid
{
    /** Übergeben Sie sie dort, wo das Plugin eine libavoid-Instanz nimmt. */
    avoid: Avoid;
    /** Jeder bisher erzeugte Router, der älteste zuerst. */
    routers: FakeRouter[];
    /** Wenn gesetzt, wirft `processTransaction()` diesen Fehler, wie ein fehlgeschlagener libavoid-Lauf. */
    failure: Error | undefined;
}

/** ConnDirFlag-Werte, wie in libavoid. */
export const FAKE_DIRECTIONS = { ConnDirUp: 1, ConnDirDown: 2, ConnDirLeft: 4, ConnDirRight: 8 } as const;

/** Jeder Name aus `names` -> sein Index, wie die Zahlen einer libavoid-Enum. */
const enumOf = (names: readonly string[]): Record<string, number> =>
    Object.fromEntries(names.map((name, index) => [name, index]));

/**
 * Der Punkt eines Verbinderendes in Modellkoordinaten: ein Pin der Klasse, der `towards` am nächsten liegt, oder der Punkt
 * selbst.
 */
function endPoint(end: FakeEnd, towards: Point): Point
{
    if (!("shape" in end))
    {
        return { x: end.x, y: end.y };
    }
    const { rect, pins } = end.shape;
    const candidates = pins
        .filter((pin) => pin.classId === end.pin)
        .map((pin) => ({ x: rect.x + pin.x * rect.width, y: rect.y + pin.y * rect.height }));
    if (candidates.length === 0)
    {
        throw new Error(`no pin of class ${end.pin}`);
    }
    const distance = (point: Point): number => Math.abs(point.x - towards.x) + Math.abs(point.y - towards.y);
    return candidates.reduce((best, point) => (distance(point) < distance(best) ? point : best));
}

/** Die Mitte eines Verbinderendes, um den Pin zu wählen, der zum anderen Ende zeigt. */
const centreOf = (end: FakeEnd): Point =>
    "shape" in end ?
        { x: end.shape.rect.x + end.shape.rect.width / 2, y: end.shape.rect.y + end.shape.rect.height / 2 } :
        end;

/**
 * Eine orthogonale Route durch die Punkte: ein L zwischen zwei Punkten, die nicht auf einer Linie liegen,
 * zuerst waagerecht. Sie weicht nichts aus.
 */
function orthogonalThrough(points: readonly Point[]): Point[]
{
    const route: Point[] = [];
    for (const point of points)
    {
        const last = route.at(-1);
        if (last && last.x !== point.x && last.y !== point.y)
        {
            route.push({ x: point.x, y: last.y });
        }
        route.push({ ...point });
    }
    return route;
}

/**
 * Eine nachgebildete libavoid-Instanz mit der API, die das Plugin nutzt. Jeder Verbinder wird als L
 * vom Pin seiner Klasse, der dem anderen Ende am nächsten liegt, durch seine Checkpoints geführt.
 * Nichts wird umgangen, aber die Routen sind orthogonal und beginnen und enden wie bei libavoid
 * auf den Rändern der Knoten.
 */
export function fakeLibavoid(): FakeLibavoid
{
    const fake: FakeLibavoid = { avoid: undefined as unknown as Avoid, routers: [], failure: undefined };

    class Router implements FakeRouter
    {
        parameters = new Map<number, number>();
        options = new Map<number, boolean>();
        shapes: FakeShape[] = [];
        connectors: FakeConnector[] = [];
        transactions = 0;
        deleted = false;
        flag: number;

        constructor(flag: number)
        {
            this.flag = flag;
            fake.routers.push(this);
        }

        setRoutingParameter(parameter: number, value: number): void
        {
            this.parameters.set(parameter, value);
        }

        setRoutingOption(option: number, value: boolean): void
        {
            this.options.set(option, value);
        }

        addShape(rect: FakeShape["rect"]): FakeShape
        {
            const shape: FakeShape = {
                rect: { ...rect },
                pins: [],
                addPin(pin)
                {
                    const added: FakePin = { ...pin, exclusive: undefined };
                    this.pins.push(added);
                    return {
                        setExclusive(exclusive)
                        {
                            added.exclusive = exclusive;
                        },
                    };
                },
            };
            this.shapes.push(shape);
            return shape;
        }

        addConnector(source: FakeEnd, target: FakeEnd): FakeConnector
        {
            const connector: FakeConnector = {
                source,
                target,
                checkpoints: [],
                route: [],
                setRoutingCheckpoints(points)
                {
                    this.checkpoints = points.map(({ x, y }) => ({ x, y }));
                },
                displayRoute()
                {
                    return this.route.map(({ x, y }) => ({ x, y }));
                },
            };
            this.connectors.push(connector);
            return connector;
        }

        processTransaction(): void
        {
            this.transactions++;
            if (fake.failure)
            {
                throw fake.failure;
            }
            for (const connector of this.connectors)
            {
                const start = endPoint(connector.source, centreOf(connector.target));
                const end = endPoint(connector.target, centreOf(connector.source));
                connector.route = orthogonalThrough([start, ...connector.checkpoints, end]);
            }
        }

        delete(): void
        {
            this.deleted = true;
        }
    }

    fake.avoid = {
        Router,
        RouterFlag: { PolyLineRouting: 1, OrthogonalRouting: 2 },
        RoutingParameter: enumOf(ROUTING_PARAMETER_NAMES),
        RoutingOption: enumOf(ROUTING_OPTION_NAMES),
        ConnDirFlag: FAKE_DIRECTIONS,
    } as unknown as Avoid;
    return fake;
}
