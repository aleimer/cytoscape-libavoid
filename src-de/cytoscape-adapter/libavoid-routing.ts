/**
 * Hält die Routen eines Cytoscape-Graphen aktuell. Das Routing übernimmt ein
 * RoutingBackend (LocalRouter), das Styling EdgeStyler,
 * das Timing RouteScheduler.
 */

import type { Core, EdgeSingular, EventHandler, EventObject, NodeSingular } from "cytoscape";
import { loadLibavoid } from "../libavoid/load";
import { LocalRouter } from "../routing/local-router";
import type { RouteResult, RoutingBackend } from "../routing/routing-backend";
import { pluginMessage } from "../shared/errors";
import type { Point } from "../shared/geometry";
import type { GraphModel } from "../shared/graph";
import { DragTracker } from "./drag-tracker";
import { EdgeStyler } from "./edge-styler";
import { resolveOptions } from "./options";
import type { LibavoidOptions, RoutedEventInfo } from "./options";
import { RouteScheduler } from "./route-scheduler";
import { readModel, takeSnapshot } from "./snapshot";
import type { Snapshot } from "./snapshot";

/** Wo `cy.libavoid()` die Instanz ablegt, in `cy.scratch()`. */
export const SCRATCH_KEY: string = "_libavoid";
/** Wird nach jedem Lauf auf `cy` ausgelöst, mit einer {@link RoutedEventInfo}. */
const ROUTED_EVENT: string = "avoidrouted";
/** Wird mit dem Fehler auf `cy` ausgelöst, wenn ein Lauf fehlschlägt, auf den niemand wartet. */
const ERROR_EVENT: string = "avoiderror";

/** Routet die Kanten einer Cytoscape-Instanz. Erzeugt von `cy.libavoid(options)`. */
export class LibavoidRouting
{
    /** Der Graph, dessen Kanten geroutet werden. */
    readonly cy: Core;
    /** Erfüllt sich, sobald libavoid geladen und der erste Routing-Lauf fertig ist. */
    readonly ready: Promise<LibavoidRouting>;

    /** Siehe {@link LibavoidRouting.options}. */
    private currentOptions: Readonly<LibavoidOptions>;
    /** Routet die Graphmodelle ({@link LocalRouter}). */
    private readonly backend: RoutingBackend;
    /** Zeichnet die Routen auf die Kanten. */
    private readonly styler: EdgeStyler;
    /** Entscheidet, wann eine Änderung geroutet wird. */
    private readonly scheduler: RouteScheduler;
    /** Weiß, ob gerade ein Knoten gezogen wird. */
    private readonly dragTracker: DragTracker = new DragTracker();
    /**
     * starting: Der erste Lauf ist noch nicht fertig, niemand hört auf Änderungen.
     * running: hört zu (mit `live`) und routet Änderungen.
     * destroyed: keine Läufe mehr, Antworten, die noch unterwegs sind, werden verworfen.
     */
    private state: "starting" | "running" | "destroyed" = "starting";
    /** Siehe {@link LibavoidRouting.routes}. */
    private currentRoutes: Map<string, Point[]> = new Map<string, Point[]>();
    /** Der aktuelle Lauf, immer nur einer. Erfüllt sich (wird nie abgelehnt), sobald er fertig ist. */
    private inFlight: Promise<void> | undefined;
    /** Während eines Laufs hat sich etwas geändert: danach erneut routen. */
    private rerun: boolean = false;
    /**
     * Der letzte Lauf. Sein Modell serialisiert, um Läufe zu überspringen, wenn sich nichts
     * bewegt hat. Ob er ein Entwurf während eines Ziehens war, damit beim Loslassen noch einmal
     * vollständig geroutet wird. Wann er endete und wie lange er einen Thread belegt hat,
     * für die Pause zwischen Läufen beim Ziehen.
     */
    private lastRun: { modelKey: string; draft: boolean; endedAt: number; busyMs: number; } = {
        modelKey: "",
        draft: false,
        endedAt: 0,
        busyMs: 0,
    };
    /** Die Cytoscape-Listener, die {@link LibavoidRouting.startListening} hinzugefügt hat, um sie wieder zu entfernen. */
    private listeners: Array<[events: string, selector: string, handler: EventHandler]> = [];

    /**
     * Beginnt libavoid zu laden und routet einmal, siehe {@link LibavoidRouting.ready}.
     *
     * @param cy      der Graph, dessen Kanten geroutet werden
     * @param options die zu ändernden Optionen, siehe {@link LibavoidOptions}
     * @throws {Error} bei ungültigen Optionen
     */
    constructor(cy: Core, options: Partial<LibavoidOptions> = {})
    {
        this.cy = cy;
        this.currentOptions = resolveOptions(options);
        const { wasmUrl, libavoid }: Readonly<LibavoidOptions> = this.currentOptions;
        this.backend = new LocalRouter(libavoid ?? loadLibavoid(wasmUrl));
        this.styler = new EdgeStyler(cy);
        this.scheduler = new RouteScheduler(
            {
                dragging: (): boolean => this.dragTracker.dragging,
                restDelay: (): number => this.currentOptions.dragRouteDelay,
                pause: (): number => this.dragPause(),
            },
            () => this.runScheduledRoute(),
        );
        cy.one("destroy", this.onGraphDestroyed);
        this.ready = this.start().then(() => this);
    }

    /** Die verwendeten Optionen (eingefroren). Ändern mit {@link LibavoidRouting.setOptions}. */
    get options(): Readonly<LibavoidOptions>
    {
        return this.currentOptions;
    }

    /** Kanten-ID -> Routenpunkte des letzten Laufs. */
    get routes(): ReadonlyMap<string, Point[]>
    {
        return this.currentRoutes;
    }

    /**
     * Die Route einer Kante.
     *
     * @param edge das Kantenelement oder seine ID
     * @returns ihre Routenpunkte aus dem letzten Lauf oder undefined, wenn sie nicht geroutet wird
     */
    getRoute(edge: EdgeSingular | string): Point[] | undefined
    {
        return this.currentRoutes.get(typeof edge === "string" ? edge : edge.id());
    }

    /**
     * Das einfache Graphmodell, das das Routing jetzt bekommt, z. B. um zu sehen, warum eine Kante nicht geroutet wird.
     *
     * @returns das Modell, bei jedem Aufruf neu aus dem Graphen gelesen
     */
    model(): GraphModel
    {
        return readModel(this.cy, this.currentOptions);
    }

    /**
     * Routet alle Kanten neu, sobald der aktuelle Lauf fertig ist.
     *
     * @returns die neuen Routen. Wird abgelehnt, wenn das Routing fehlschlägt
     */
    async refresh(): Promise<ReadonlyMap<string, Point[]>>
    {
        while (this.inFlight)
        {
            await this.inFlight;
        }
        if (this.state !== "destroyed")
        {
            await this.run(this.snapshot());
        }
        return this.currentRoutes;
    }

    /**
     * Fasst viele Change-Events zu einem Neu-Routen pro Animation-Frame zusammen und
     * überspringt es, wenn sich die Routing-Eingabe nicht geändert hat: Style- und Data-Events
     * kommen auch bei Änderungen, die nichts bewegen, z. B. Live-Daten oder (mit
     * Compound-Knoten) für jeden Knoten, sobald Kanten-Styles gesetzt werden. Während ein
     * Knoten gezogen wird, warten Neu-Routings `dragRouteDelay` ab und folgen im Abstand von
     * `dragRouteInterval`.
     */
    scheduleRoute(): void
    {
        if (this.state === "running")
        {
            this.scheduler.schedule();
        }
    }

    /**
     * Ändert Optionen und routet neu. Routing-Fehler kommen als `avoiderror`-Events an.
     * `wasmUrl` und `libavoid` zählen nur beim Erzeugen.
     *
     * @param options die zu ändernden Optionen, die übrigen behalten ihren aktuellen Wert
     * @returns diese Instanz, zum Verketten
     * @throws {Error} bei ungültigen Optionen
     */
    setOptions(options: Partial<LibavoidOptions>): this
    {
        const wasLive: boolean = this.currentOptions.live;
        this.currentOptions = resolveOptions({ ...this.currentOptions, ...options });
        if (this.state !== "running")
        {
            return this; // der erste Lauf übernimmt die Optionen
        }
        if (this.currentOptions.live && !wasLive)
        {
            this.startListening();
        }
        if (!this.currentOptions.live && wasLive)
        {
            this.stopListening();
        }
        this.lastRun.modelKey = ""; // die Optionen sind nicht Teil des Modells, also den nächsten Lauf erzwingen
        if (this.inFlight)
        {
            this.rerun = true;
        }
        else
        {
            this.run(this.snapshot()).catch(this.reportError);
        }
        return this;
    }

    /** Beendet das Routing und stellt die eigenen Styles der Kanten wieder her. */
    destroy(): void
    {
        this.stop(true);
    }

    /**
     * Listener für `destroy`: `cy.destroy()` beendet auch das Routing, damit kein ausstehendes Neu-Routen den zerstörten
     * Graphen anfasst.
     */
    private readonly onGraphDestroyed: () => void = (): void => this.stop(false);

    /**
     * Für Läufe, auf die niemand wartet: ein `avoiderror`-Event und die Konsole. Schweigt, sobald die Instanz beendet ist.
     *
     * @param error warum der Lauf fehlgeschlagen ist
     */
    private readonly reportError: (error: unknown) => void = (error: unknown): void =>
    {
        if (this.state === "destroyed")
        {
            return;
        }
        this.cy.emit(ERROR_EVENT, [error]);
        console.error(pluginMessage("re-route failed"), error);
    };

    /**
     * Routet einmal (lädt zuerst libavoid) und hört dann auf Änderungen.
     *
     * @returns erfüllt sich, sobald der erste Lauf fertig ist. Wird abgelehnt, wenn er fehlschlägt, außer die Instanz wurde
     *   inzwischen beendet
     */
    private async start(): Promise<void>
    {
        await Promise.resolve(); // nie im Konstruktor routen
        try
        {
            if (this.state !== "destroyed")
            {
                await this.run(this.snapshot());
            }
        }
        catch (error)
        {
            if (this.state !== "destroyed")
            {
                throw error; // destroy() lehnt den aktuellen Lauf ab
            }
        }
        if (this.state === "destroyed")
        {
            return;
        }
        this.state = "running";
        if (!this.currentOptions.live)
        {
            return;
        }
        this.startListening();
        // Änderungen während des ersten Laufs, z. B. während libavoid lud, wurden nicht gehört
        if (this.snapshot().modelKey !== this.lastRun.modelKey)
        {
            this.scheduleRoute();
        }
    }

    /**
     * Beendet das Routing endgültig: keine Läufe, Listener oder Antworten mehr.
     *
     * @param restoreStyles false, wenn der Graph selbst zerstört wird: sein Renderer ist schon weg
     */
    private stop(restoreStyles: boolean): void
    {
        if (this.state === "destroyed")
        {
            return;
        }
        this.state = "destroyed";
        this.scheduler.stop();
        this.cy.removeListener("destroy", this.onGraphDestroyed);
        this.stopListening();
        this.backend.dispose();
        this.currentRoutes.clear();
        if (!restoreStyles)
        {
            return;
        }
        this.styler.reset();
        if (this.cy.scratch(SCRATCH_KEY) === this)
        {
            this.cy.removeScratch(SCRATCH_KEY);
        }
    }

    /**
     * Der Lauf, den der Scheduler anfordert. Wartet beim Ziehen ohne `rerouteOnDrag`
     * sowie auf den aktuellen Lauf und wird übersprungen, wenn sich die Eingabe nicht geändert hat.
     */
    private runScheduledRoute(): void
    {
        // hier geprüft, nicht pro Event: ein Ziehen löst auch Style-Events aus (Compound-Eltern), und 'free' routet neu
        if (!this.currentOptions.rerouteOnDrag && this.dragTracker.dragging)
        {
            return;
        }
        if (this.inFlight)
        {
            this.rerun = true; // der Snapshot wird genommen, sobald der aktuelle Lauf fertig ist
            return;
        }
        const snapshot: Snapshot = this.snapshot();
        if (snapshot.modelKey === this.lastRun.modelKey && (snapshot.draft || !this.lastRun.draft))
        {
            this.styler.unhideUpToDate(snapshot.nodePositions); // z. B. ein an die geroutete Stelle zurückgezogener Knoten
            return;
        }
        this.run(snapshot).catch(this.reportError);
    }

    /**
     * Die aktuelle Routing-Eingabe.
     *
     * @returns der Snapshot, beim Ziehen ein Entwurf, siehe {@link LibavoidRouting.routingOptionsFor}
     */
    private snapshot(): Snapshot
    {
        return takeSnapshot(this.cy, this.currentOptions, this.dragTracker.dragging);
    }

    /**
     * Routet einen Snapshot und wendet die Routen an. Änderungen in der Zwischenzeit werden danach geroutet.
     *
     * @param snapshot die Routing-Eingabe
     * @returns erfüllt sich, sobald die Routen angewendet sind. Wird abgelehnt, wenn das Routing fehlschlägt
     */
    private run(snapshot: Snapshot): Promise<void>
    {
        // auch bei einem Fehler: dieselbe Eingabe wird nicht bei jedem folgenden Event neu versucht
        this.lastRun.modelKey = snapshot.modelKey;
        this.lastRun.draft = snapshot.draft;
        const start: number = performance.now();
        const run: Promise<void> = this.backend.route(snapshot.model, this.routingOptionsFor(snapshot))
            .then(({ routes, routingMs }: RouteResult) =>
            {
                if (this.state !== "destroyed")
                {
                    this.applyRoutes(routes, snapshot, routingMs, start);
                }
            })
            .catch((error: unknown) =>
            {
                if (this.state !== "destroyed")
                {
                    this.dropHiddenRoutes();
                }
                throw error;
            });
        const settle: () => void = (): void =>
        {
            this.inFlight = undefined;
            if (!this.rerun)
            {
                return;
            }
            this.rerun = false;
            this.scheduleRoute();
        };
        // erfüllt sich in jedem Fall. Einen Fehler meldet der Aufrufer von run(), der `run` bekommt
        this.inFlight = run.then(settle, settle);
        return run;
    }

    /**
     * Stylt die Kanten, merkt sich die Routen und das Timing des Laufs und löst `avoidrouted` aus.
     *
     * @param routes    Kanten-ID -> Routenpunkte des Laufs
     * @param snapshot  die Eingabe, für die sie berechnet wurden, für die Knotenpositionen
     * @param routingMs wie lange das Backend geroutet hat (ms)
     * @param start     wann der Lauf begann, aus `performance.now()`
     */
    private applyRoutes(routes: Map<string, Point[]>, snapshot: Snapshot, routingMs: number, start: number): void
    {
        const { cornerRadius, labelPosition }: Readonly<LibavoidOptions> = this.currentOptions;
        const stylingStart: number = performance.now();
        this.styler.setRoutes(routes, { cornerRadius, labelPosition }, snapshot.nodePositions);
        this.currentRoutes = routes;
        const end: number = performance.now();
        this.lastRun.endedAt = end;
        // die Zeit, die der Lauf einen Thread belegt hat. Warten (auf libavoid oder anderen Code) zählt nicht
        this.lastRun.busyMs = routingMs + (end - stylingStart);
        const info: RoutedEventInfo = { edgeCount: routes.size, routingMs, totalMs: end - start };
        this.cy.emit(ROUTED_EVENT, [info]);
    }

    /**
     * Nach einem fehlgeschlagenen Lauf: Die beim Ziehen ausgeblendeten Kanten blieben sonst
     * unsichtbar, bis ein späterer Lauf gelingt. Ihre Routen sind veraltet, deshalb bekommen
     * sie ihr Aussehen aus dem Stylesheet zurück, und {@link LibavoidRouting.getRoute} liefert
     * sie nicht mehr. Die übrigen Kanten behalten ihre Routen.
     */
    private dropHiddenRoutes(): void
    {
        for (const edgeId of this.styler.resetHidden())
        {
            this.currentRoutes.delete(edgeId);
        }
    }

    /**
     * Die Optionen zum Routen eines Snapshots. Beim Ziehen sind Routen Entwürfe: ohne die
     * langsameren Umwege um dichte Bereiche.
     *
     * @param snapshot die Routing-Eingabe
     * @returns die aktuellen Optionen, bei einem Entwurf mit `detourCrowdedAreas` aus
     */
    private routingOptionsFor(snapshot: Snapshot): LibavoidOptions
    {
        return snapshot.draft && this.currentOptions.detourCrowdedAreas ?
            { ...this.currentOptions, detourCrowdedAreas: false } :
            this.currentOptions;
    }

    /**
     * Wie lange beim Ziehen bis zum nächsten Neu-Routen gewartet wird, siehe `dragRouteInterval`.
     *
     * @returns die Wartezeit (ms), <= 0 = kein Warten
     */
    private dragPause(): number
    {
        const { dragRouteInterval }: Readonly<LibavoidOptions> = this.currentOptions;
        const interval: number = dragRouteInterval === "auto" ? this.lastRun.busyMs : dragRouteInterval;
        return this.lastRun.endedAt + interval - performance.now();
    }

    /** Hört auf jede Änderung, die eine Route verschieben kann, und auf Greifen / Loslassen für die Zieh-Optionen. */
    private startListening(): void
    {
        if (this.listeners.length)
        {
            return;
        }
        this.dragTracker.reset(this.cy);
        this.listen("grab", "node", this.dragTracker.onGrab);
        this.listen("free remove", "node", this.dragTracker.onRelease);
        const reroute: () => void = () => this.scheduleRoute();
        this.listen("add remove data", "*", reroute);
        this.listen("class style", "node", reroute); // die Knotengröße kann von Klassen / Styles abhängen
        this.listen("class", "edge", reroute); // die Kantenbreite kann von Klassen abhängen
        // rerouteOnDrag wird in runScheduledRoute() geprüft
        this.listen("position", "node", (event: EventObject) =>
        {
            this.hideDraggedEdges(event.target as NodeSingular);
            reroute();
        });
        this.listen("free", "node", reroute);
    }

    /**
     * Mit `hideEdgesOnDrag`: blendet die Kanten eines gezogenen Knotens aus, bis sie neu
     * geroutet sind, und ebenso die seiner Kinder und der Compound-Knoten um ihn, die sich mitbewegen.
     *
     * @param node der bewegte Knoten
     */
    private hideDraggedEdges(node: NodeSingular): void
    {
        if (!this.currentOptions.hideEdgesOnDrag || !this.dragTracker.dragging)
        {
            return;
        }
        this.styler.hide(node.union(node.descendants()).union(node.ancestors()).connectedEdges());
    }

    /** Entfernt jeden Listener, den {@link LibavoidRouting.startListening} hinzugefügt hat. */
    private stopListening(): void
    {
        for (const [events, selector, handler] of this.listeners)
        {
            this.cy.off(events, selector, handler);
        }
        this.listeners = [];
    }

    /**
     * Fügt einen Cytoscape-Listener hinzu und merkt ihn sich für {@link LibavoidRouting.stopListening}.
     *
     * @param events   durch Leerzeichen getrennte Event-Namen
     * @param selector die Elemente, auf die gehört wird
     * @param handler  der Listener
     */
    private listen(events: string, selector: string, handler: EventHandler): void
    {
        this.cy.on(events, selector, handler);
        this.listeners.push([events, selector, handler]);
    }
}
