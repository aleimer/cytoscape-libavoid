/**
 * Wann neu geroutet wird: höchstens ein Lauf pro Animation-Frame, und beim Ziehen eines
 * Knotens nach einer Ruhezeit (`dragRouteDelay`) und einer Pause (`dragRouteInterval`).
 * Weiß nichts über Cytoscape oder das Routing; sein Besitzer liefert beides.
 */

/** Was der Scheduler seinen Besitzer jedes Mal fragt, damit geänderte Optionen sofort gelten. */
export interface ScheduleTiming
{
    /** @returns true, solange ein Knoten gezogen wird */
    dragging(): boolean;
    /** @returns beim Ziehen: wie lange die Änderungen vor einem Lauf ruhen müssen (ms); 0 = keine Ruhezeit */
    restDelay(): number;
    /** @returns beim Ziehen: wie lange bis zum nächsten Lauf gewartet wird (ms); <= 0 = keine Pause */
    pause(): number;
}

/**
 * Ruft im nächsten Animation-Frame zurück: requestAnimationFrame im Browser,
 * ein Timer in Node.js (Tests).
 *
 * @param callback wird einmal aufgerufen
 */
function nextFrame(callback: () => void): void
{
    if (typeof requestAnimationFrame === "function")
    {
        requestAnimationFrame(callback);
    }
    else
    {
        setTimeout(callback, 0);
    }
}

/** Fasst viele Aufrufe von {@link RouteScheduler.schedule} zu einem Aufruf von `run` zusammen. */
export class RouteScheduler
{
    /** Bei jedem schedule()-Aufruf abgefragt, siehe {@link ScheduleTiming}. */
    private readonly timing: ScheduleTiming;
    /** Was ein geplanter Lauf aufruft. */
    private readonly run: () => void;
    /** Ein Lauf wartet auf seinen Frame (oder seine Pause); weitere schedule()-Aufrufe schließen sich ihm an. */
    private pending: boolean = false;
    /** Wartet beim Ziehen darauf, dass die Änderungen ruhen; jedes schedule() startet ihn neu. */
    private restTimer: ReturnType<typeof setTimeout> | undefined;
    /** Gesetzt von {@link RouteScheduler.stop}; es läuft nichts mehr. */
    private stopped: boolean = false;

    /**
     * @param timing bei jedem schedule()-Aufruf abgefragt, damit geänderte Optionen sofort gelten
     * @param run    wird für jeden geplanten Lauf aufgerufen
     */
    constructor(timing: ScheduleTiming, run: () => void)
    {
        this.timing = timing;
        this.run = run;
    }

    /**
     * Fordert einen Lauf an. Ohne Ziehen kommt er im nächsten Frame. Beim Ziehen wartet er,
     * bis `restDelay()` lang kein schedule()-Aufruf kam, dann noch `pause()`.
     */
    schedule(): void
    {
        if (this.stopped)
        {
            return;
        }
        clearTimeout(this.restTimer);
        this.restTimer = undefined;
        const delay: number = this.timing.dragging() ? this.timing.restDelay() : 0;
        if (delay > 0)
        {
            this.restTimer = setTimeout(() =>
            {
                this.restTimer = undefined;
                this.scheduleInFrame();
            }, delay);
            return;
        }
        this.scheduleInFrame();
    }

    /** Verwirft, was geplant ist; spätere Aufrufe von {@link RouteScheduler.schedule} tun nichts. */
    stop(): void
    {
        this.stopped = true;
        clearTimeout(this.restTimer);
    }

    /**
     * Läuft im nächsten Frame, nach der Zieh-Pause, falls es eine gibt; schließt sich einem
     * schon wartenden Lauf an, statt einen zweiten hinzuzufügen.
     */
    private scheduleInFrame(): void
    {
        if (this.pending)
        {
            return;
        }
        this.pending = true;
        const runInNextFrame: () => void = () =>
            nextFrame(() =>
            {
                this.pending = false;
                // ein inzwischen begonnenes Ziehen wartet die Ruhezeit ab, z. B. nach den Style-Events eines mousedown
                if (!this.stopped && this.restTimer === undefined)
                {
                    this.run();
                }
            });
        const pause: number = this.timing.dragging() ? this.timing.pause() : 0;
        if (pause > 0)
        {
            setTimeout(runInNextFrame, pause);
        }
        else
        {
            runInNextFrame();
        }
    }
}
