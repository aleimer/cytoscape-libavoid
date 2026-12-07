/**
 * Eine dünne Schicht über dem Teil der libavoid-API, der für orthogonales Routing nötig ist:
 * Shapes, Pins, Connectors und Checkpoints, in Modellkoordinaten.
 */

import { pluginError } from "../shared/errors";
import type { Point, Side } from "../shared/geometry";
import type { Avoid, ConnEndLike, ConnRef, Router, RoutingOptionValue, RoutingParameterValue, ShapeRef } from "./api";

/**
 * Ein Element eines libavoid-Enums anhand seines Namens oder undefined für einen Namen, den es nicht
 * hat. Nur eigene Eigenschaften, damit Namen wie "toString" nicht gefunden werden.
 *
 * @param members das Enum, z. B. `avoid.RoutingParameter`
 * @param name    der Name des Elements, aus den Optionen
 * @returns der Wert des Elements
 */
function enumMember<T>(members: object, name: string): T | undefined
{
    return Object.prototype.hasOwnProperty.call(members, name) ? (members as Readonly<Record<string, T>>)[name] : undefined;
}

/**
 * Ein libavoid-Routing-Lauf. Dem Router gehört alles, was ihm im WebAssembly-Speicher
 * hinzugefügt wird. Den Lauf daher immer mit {@link LibavoidSession.dispose} beenden, z. B. in einem `finally`-Block.
 */
export class LibavoidSession
{
    /** Die geladene libavoid-Instanz, mit der der Router erzeugt wird. */
    private readonly avoid: Avoid;
    /** Der Router dieses Laufs. Ihm gehören die Shapes, Pins und Connectors. */
    private readonly router: Router;

    /**
     * Erzeugt einen libavoid-Router für orthogonale Routen: nur waagrechte und senkrechte Segmente.
     *
     * @param avoid initialisierte libavoid-Instanz
     */
    constructor(avoid: Avoid)
    {
        this.avoid = avoid;
        this.router = new avoid.Router(avoid.RouterFlag.OrthogonalRouting);
    }

    /**
     * Setzt einen der RoutingParameter von libavoid anhand des Namens.
     *
     * @param name  ein RoutingParameter-Name von libavoid
     * @param value der neue Wert
     * @throws {Error} bei einem Namen, den libavoid nicht kennt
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
     * Schaltet eine der RoutingOptions von libavoid anhand des Namens ein oder aus.
     *
     * @param name  ein RoutingOption-Name von libavoid
     * @param value ein oder aus
     * @throws {Error} bei einem Namen, den libavoid nicht kennt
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
     * Fügt ein rechteckiges Hindernis hinzu.
     *
     * @param centre die Mitte des Rechtecks
     * @param width  ganze Breite (px)
     * @param height ganze Höhe (px)
     * @returns das Shape, das dem Router gehört
     */
    addShape(centre: Point, width: number, height: number): ShapeRef
    {
        return this.router.addShape({ x: centre.x - width / 2, y: centre.y - height / 2, width, height });
    }

    /**
     * Fügt einen Pin in der Mitte einer Seite eines Shapes hinzu. Connectors hängen an einer
     * Pin-Klasse. Alle Pins eines Shapes mit derselben Klasse sind austauschbar, und beliebig
     * viele Connectors dürfen sich einen Pin teilen.
     *
     * @param shape   das Shape, siehe {@link LibavoidSession.addShape}
     * @param classId die Pin-Klasse, auf die sich Connectors beziehen, siehe {@link LibavoidSession.shapeEnd}
     * @param side    die Seite, auf der der Pin sitzt. Connectors verlassen ihn nach außen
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
            // Anteile der Shape-Größe, (0, 0) = linke obere Ecke, genau auf dem Rand
            x: side === "left" ? 0 : side === "right" ? 1 : 0.5,
            y: side === "top" ? 0 : side === "bottom" ? 1 : 0.5,
            directions: direction[side],
        }).setExclusive(false); // libavoids Vorgabe für Pins mit Richtung ist ein Connector pro Pin
    }

    /**
     * Ein Connector-Ende an einem beliebigen Pin einer Klasse eines Shapes. libavoid wählt den Pin.
     *
     * @param shape    das Shape, an dem der Connector hängt
     * @param pinClass die Klasse der Pins, die er nutzen darf, siehe {@link LibavoidSession.addPin}
     * @returns das Ende, für {@link LibavoidSession.connectEnds}
     */
    shapeEnd(shape: ShapeRef, pinClass: number): ConnEndLike
    {
        return { shape, pin: pinClass };
    }

    /**
     * Ein Connector-Ende an einem freien Punkt, nicht an einem Shape. Der Connector darf ihn in jede Richtung verlassen.
     *
     * @param point wo der Connector beginnt oder endet
     * @returns das Ende, für {@link LibavoidSession.connectEnds}
     */
    pointEnd(point: Point): ConnEndLike
    {
        return { x: point.x, y: point.y };
    }

    /**
     * Fügt einen Connector zwischen zwei Enden hinzu.
     *
     * @param source das Ende, an dem die Route beginnt, siehe {@link LibavoidSession.shapeEnd} und
     *   {@link LibavoidSession.pointEnd}
     * @param target das Ende, an dem die Route endet
     * @returns der Connector, der dem Router gehört
     */
    connectEnds(source: ConnEndLike, target: ConnEndLike): ConnRef
    {
        return this.router.addConnector(source, target);
    }

    /**
     * Lässt den Connector der Reihe nach durch diese Punkte laufen.
     *
     * @param connector der Connector, siehe {@link LibavoidSession.connectEnds}
     * @param points    die Checkpoints
     */
    setCheckpoints(connector: ConnRef, points: readonly Point[]): void
    {
        connector.setRoutingCheckpoints(points.map(({ x, y }: Point) => ({ x, y })));
    }

    /** Routet alle Connectors. Danach gibt {@link LibavoidSession.pointsOf} ihre Routen zurück. */
    route(): void
    {
        this.router.processTransaction();
    }

    /**
     * Die gerouteten Punkte eines Connectors.
     *
     * @param connector ein Connector dieser Session, nach {@link LibavoidSession.route}
     * @returns die Routenpunkte, vom Quell- zum Zielende, als einfache Objekte
     */
    pointsOf(connector: ConnRef): Point[]
    {
        return connector.displayRoute().map(({ x, y }: Point) => ({ x, y }));
    }

    /** Gibt den Router und alles, was ihm hinzugefügt wurde, frei. Die Session ist danach nicht mehr nutzbar. */
    dispose(): void
    {
        this.router.delete();
    }
}
