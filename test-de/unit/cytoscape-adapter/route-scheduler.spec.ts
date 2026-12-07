import { RouteScheduler } from "../../../src/cytoscape-adapter/route-scheduler";
import type { ScheduleTiming } from "../../../src/cytoscape-adapter/route-scheduler";

/** Wie lange ein nachgebildeter Animation Frame dauert (ms). */
const FRAME = 16;

describe("RouteScheduler", () =>
{
    let runs: number;
    let timing: { dragging: boolean; restDelay: number; pause: number; };
    let scheduler: RouteScheduler;

    beforeEach(() =>
    {
        jasmine.clock().install();
        // Animation Frames auf der Mock-Uhr, damit die Specs bestimmen, wann ein Frame kommt
        spyOn(window, "requestAnimationFrame").and.callFake((callback: FrameRequestCallback) =>
            window.setTimeout(() => callback(performance.now()), FRAME)
        );
        runs = 0;
        timing = { dragging: false, restDelay: 0, pause: 0 };
        const asked: ScheduleTiming = {
            dragging: () => timing.dragging,
            restDelay: () => timing.restDelay,
            pause: () => timing.pause,
        };
        scheduler = new RouteScheduler(asked, () => runs++);
    });

    afterEach(() =>
    {
        scheduler.stop();
        jasmine.clock().uninstall();
    });

    it("runs in the next frame, not at once", () =>
    {
        scheduler.schedule();
        expect(runs).toBe(0);
        jasmine.clock().tick(FRAME);
        expect(runs).toBe(1);
    });

    it("joins the calls of one frame into one run", () =>
    {
        scheduler.schedule();
        scheduler.schedule();
        scheduler.schedule();
        jasmine.clock().tick(FRAME);
        expect(runs).toBe(1);
        scheduler.schedule();
        jasmine.clock().tick(FRAME);
        expect(runs).toBe(2);
    });

    it("waits while dragging until the changes rest for restDelay", () =>
    {
        timing = { dragging: true, restDelay: 100, pause: 0 };
        scheduler.schedule();
        jasmine.clock().tick(80);
        scheduler.schedule(); // startet die Ruhezeit neu
        jasmine.clock().tick(80 + FRAME);
        expect(runs).toBe(0);
        jasmine.clock().tick(20);
        expect(runs).toBe(1);
    });

    it("waits for the pause while dragging, then for the frame", () =>
    {
        timing = { dragging: true, restDelay: 0, pause: 50 };
        scheduler.schedule();
        jasmine.clock().tick(50);
        expect(runs).toBe(0);
        jasmine.clock().tick(FRAME);
        expect(runs).toBe(1);
    });

    it("asks for the timing on every call, so changed options apply at once", () =>
    {
        timing = { dragging: true, restDelay: 0, pause: 50 };
        scheduler.schedule();
        jasmine.clock().tick(50 + FRAME);
        timing.dragging = false; // losgelassen: keine Pause mehr
        scheduler.schedule();
        jasmine.clock().tick(FRAME);
        expect(runs).toBe(2);
    });

    it("skips a waiting run when a drag started meanwhile, and runs after the rest", () =>
    {
        scheduler.schedule();
        timing = { dragging: true, restDelay: 100, pause: 0 };
        scheduler.schedule(); // startet den Ruhe-Timer, bevor der Frame kommt
        jasmine.clock().tick(FRAME);
        expect(runs).toBe(0);
        jasmine.clock().tick(100 + FRAME);
        expect(runs).toBe(1);
    });

    it("runs nothing once stopped", () =>
    {
        timing = { dragging: true, restDelay: 100, pause: 0 };
        scheduler.schedule();
        timing.dragging = false;
        scheduler.schedule();
        scheduler.stop();
        scheduler.schedule();
        jasmine.clock().tick(1000);
        expect(runs).toBe(0);
    });
});
