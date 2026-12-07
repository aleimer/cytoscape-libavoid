/**
 * A thin layer over the part of the libavoid API needed for orthogonal routing:
 * shapes, pins, connectors and checkpoints, in model coordinates.
 */

import { pluginError } from "../shared/errors";
import type { Point, Side } from "../shared/geometry";
import type { Avoid, ConnEndLike, ConnRef, Router, RoutingOptionValue, RoutingParameterValue, ShapeRef } from "./api";

/**
 * A member of a libavoid enum by name, or undefined for a name it does not have.
 * Own properties only, so names like "toString" are not found.
 *
 * @param members the enum, e.g. `avoid.RoutingParameter`
 * @param name    the member's name, from options
 * @returns the member's value
 */
function enumMember<T>(members: object, name: string): T | undefined
{
    return Object.prototype.hasOwnProperty.call(members, name) ? (members as Readonly<Record<string, T>>)[name] : undefined;
}

/**
 * One libavoid routing run. The router owns everything added to it in WebAssembly
 * memory, so always end it with {@link LibavoidSession.dispose}, e.g. in a `finally` block.
 */
export class LibavoidSession
{
    /** The loaded libavoid instance the router is created with. */
    private readonly avoid: Avoid;
    /** The router of this run. It owns the shapes, pins and connectors. */
    private readonly router: Router;

    /**
     * Creates a libavoid router for orthogonal routes: horizontal and vertical segments only.
     *
     * @param avoid initialised libavoid instance
     */
    constructor(avoid: Avoid)
    {
        this.avoid = avoid;
        this.router = new avoid.Router(avoid.RouterFlag.OrthogonalRouting);
    }

    /**
     * Sets one of libavoid's RoutingParameters by name.
     *
     * @param name  a libavoid RoutingParameter name
     * @param value the new value
     * @throws {Error} for a name libavoid does not know
     */
    setParameter(name: string, value: number): void
    {
        const parameter: RoutingParameterValue | undefined = enumMember(this.avoid.RoutingParameter, name);
        if (parameter === undefined)
        {
            throw pluginError(`unknown routing parameter "${name}"`);
        }
        this.router.setRoutingParameter(parameter, value);
    }

    /**
     * Switches one of libavoid's RoutingOptions on or off by name.
     *
     * @param name  a libavoid RoutingOption name
     * @param value on or off
     * @throws {Error} for a name libavoid does not know
     */
    setOption(name: string, value: boolean): void
    {
        const option: RoutingOptionValue | undefined = enumMember(this.avoid.RoutingOption, name);
        if (option === undefined)
        {
            throw pluginError(`unknown routing option "${name}"`);
        }
        this.router.setRoutingOption(option, value);
    }

    /**
     * Adds a rectangular obstacle.
     *
     * @param centre the rectangle's centre
     * @param width  full width (px)
     * @param height full height (px)
     * @returns the shape, owned by the router
     */
    addShape(centre: Point, width: number, height: number): ShapeRef
    {
        return this.router.addShape({ x: centre.x - width / 2, y: centre.y - height / 2, width, height });
    }

    /**
     * Adds a pin in the centre of one side of a shape. Connectors attach to a pin class.
     * All pins of a shape with the same class are interchangeable, and any number of
     * connectors may share a pin.
     *
     * @param shape   the shape, see {@link LibavoidSession.addShape}
     * @param classId the pin class connectors refer to, see {@link LibavoidSession.shapeEnd}
     * @param side    the side the pin sits on. Connectors leave it facing outwards
     */
    addPin(shape: ShapeRef, classId: number, side: Side): void
    {
        const { ConnDirUp, ConnDirDown, ConnDirLeft, ConnDirRight }: Avoid["ConnDirFlag"] = this.avoid.ConnDirFlag;
        const direction: Record<Side, number> = {
            top: ConnDirUp,
            bottom: ConnDirDown,
            left: ConnDirLeft,
            right: ConnDirRight,
        };
        shape.addPin({
            classId,
            // fractions of the shape size, (0, 0) = top left corner, exactly on the border
            x: side === "left" ? 0 : side === "right" ? 1 : 0.5,
            y: side === "top" ? 0 : side === "bottom" ? 1 : 0.5,
            directions: direction[side],
        }).setExclusive(false); // libavoid's default for pins with a direction is one connector per pin
    }

    /**
     * A connector end at any pin of a class of a shape. libavoid picks the pin.
     *
     * @param shape    the shape the connector attaches to
     * @param pinClass the class of the pins it may use, see {@link LibavoidSession.addPin}
     * @returns the end, for {@link LibavoidSession.connectEnds}
     */
    shapeEnd(shape: ShapeRef, pinClass: number): ConnEndLike
    {
        return { shape, pin: pinClass };
    }

    /**
     * A connector end at a free point, not attached to a shape. The connector may leave it in any direction.
     *
     * @param point where the connector starts or ends
     * @returns the end, for {@link LibavoidSession.connectEnds}
     */
    pointEnd(point: Point): ConnEndLike
    {
        return { x: point.x, y: point.y };
    }

    /**
     * Adds a connector between two ends.
     *
     * @param source the end the route starts at, see {@link LibavoidSession.shapeEnd} and {@link LibavoidSession.pointEnd}
     * @param target the end the route ends at
     * @returns the connector, owned by the router
     */
    connectEnds(source: ConnEndLike, target: ConnEndLike): ConnRef
    {
        return this.router.addConnector(source, target);
    }

    /**
     * Makes the connector pass through these points, in order.
     *
     * @param connector the connector, see {@link LibavoidSession.connectEnds}
     * @param points    the checkpoints
     */
    setCheckpoints(connector: ConnRef, points: readonly Point[]): void
    {
        connector.setRoutingCheckpoints(points.map(({ x, y }: Point) => ({ x, y })));
    }

    /** Routes all connectors. Afterwards {@link LibavoidSession.pointsOf} returns their routes. */
    route(): void
    {
        this.router.processTransaction();
    }

    /**
     * The routed points of a connector.
     *
     * @param connector a connector of this session, after {@link LibavoidSession.route}
     * @returns the route points, from its source to its target end, as plain objects
     */
    pointsOf(connector: ConnRef): Point[]
    {
        return connector.displayRoute().map(({ x, y }: Point) => ({ x, y }));
    }

    /** Frees the router and everything added to it. The session cannot be used afterwards. */
    dispose(): void
    {
        this.router.delete();
    }
}
