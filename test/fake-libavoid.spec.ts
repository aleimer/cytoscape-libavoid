// A stand-in for libavoid in the Karma specs, which run without libavoid.wasm. Not a test itself.
import type { Avoid } from "../src";
import type { Point } from "../src";
import { ROUTING_OPTION_NAMES, ROUTING_PARAMETER_NAMES } from "../src/libavoid/api";

/** A pin as added with `shape.addPin()`: its class, where it sits and the directions it may be left in. */
export interface FakePin
{
    /** The pin class connectors refer to. */
    classId: number;
    /** Fraction of the shape width, 0 = left border. */
    x: number;
    /** Fraction of the shape height, 0 = top border. */
    y: number;
    /** ConnDirFlag bits. */
    directions: number;
    /** Set by `setExclusive()`, undefined until then. */
    exclusive: boolean | undefined;
}

/** A shape as added with `router.addShape()`. */
export interface FakeShape
{
    /** The rectangle, top left corner and size. */
    rect: { x: number; y: number; width: number; height: number; };
    /** Its pins, in the order they were added. */
    pins: FakePin[];
    /** Adds a pin, as libavoid-js's ShapeRef does. */
    addPin(pin: Omit<FakePin, "exclusive">): { setExclusive(exclusive: boolean): void; };
}

/** A connector end: a pin class of a shape or a free point. */
type FakeEnd = { shape: FakeShape; pin: number; } | Point;

/** A connector as added with `router.addConnector()`. */
export interface FakeConnector
{
    /** Where it starts. */
    source: FakeEnd;
    /** Where it ends. */
    target: FakeEnd;
    /** Set by `setRoutingCheckpoints()`. */
    checkpoints: Point[];
    /** Set by `processTransaction()`. */
    route: Point[];
    /** Sets the points the route passes through. */
    setRoutingCheckpoints(points: Point[]): void;
    /** The route of the last `processTransaction()`. */
    displayRoute(): Point[];
}

/** A router as created with `new avoid.Router()`, recording what it is given. */
export interface FakeRouter
{
    /** The RouterFlag it was created with. */
    flag: number;
    /** RoutingParameter value -> the value set last. */
    parameters: Map<number, number>;
    /** RoutingOption value -> the value set last. */
    options: Map<number, boolean>;
    /** The shapes, in the order they were added. */
    shapes: FakeShape[];
    /** The connectors, in the order they were added. */
    connectors: FakeConnector[];
    /** How often `processTransaction()` ran. */
    transactions: number;
    /** Set by `delete()`. */
    deleted: boolean;
}

/** The fake libavoid instance and what it was asked to do. */
export interface FakeLibavoid
{
    /** Pass it where the plugin takes a libavoid instance. */
    avoid: Avoid;
    /** Every router created so far, oldest first. */
    routers: FakeRouter[];
    /** When set, `processTransaction()` throws it, like a libavoid run that fails. */
    failure: Error | undefined;
}

/** ConnDirFlag values, as in libavoid. */
export const FAKE_DIRECTIONS = { ConnDirUp: 1, ConnDirDown: 2, ConnDirLeft: 4, ConnDirRight: 8 } as const;

/** Each name of `names` -> its index, like the numbers of a libavoid enum. */
const enumOf = (names: readonly string[]): Record<string, number> =>
    Object.fromEntries(names.map((name, index) => [name, index]));

/** The point of a connector end in model coordinates: a pin of the class nearest to `towards`, or the point itself. */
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

/** The centre of a connector end, to pick the pin facing the other end. */
const centreOf = (end: FakeEnd): Point =>
    "shape" in end ?
        { x: end.shape.rect.x + end.shape.rect.width / 2, y: end.shape.rect.y + end.shape.rect.height / 2 } :
        end;

/**
 * An orthogonal route through the points: an L between two points not on a line,
 * horizontal first. It does not avoid anything.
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
 * A fake libavoid instance with the API the plugin uses. Each connector is routed
 * as an L from the pin of its class nearest the other end, through its
 * checkpoints. Nothing is avoided, but the routes are orthogonal and start and end
 * on the node borders like libavoid's.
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
