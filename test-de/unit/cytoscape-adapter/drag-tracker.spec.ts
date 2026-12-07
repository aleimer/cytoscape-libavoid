import type { Core, EventObject, NodeSingular } from "cytoscape";
import { DragTracker } from "../../../src/cytoscape-adapter/drag-tracker";
import { createCy, setGrabbed } from "../../test-helpers.spec";

describe("DragTracker", () =>
{
    let cy: Core;
    let a: NodeSingular;
    let tracker: DragTracker;
    /** Das Event, das Cytoscape an Listener übergibt, soweit der Tracker es liest. */
    const eventOn = (node: NodeSingular): EventObject => ({ target: node }) as unknown as EventObject;

    beforeEach(() =>
    {
        cy = createCy([{ data: { id: "a" } }, { data: { id: "b" } }]);
        a = cy.getElementById("a");
        tracker = new DragTracker();
    });

    afterEach(() => cy.destroy());

    it("is not dragging at first", () =>
    {
        expect(tracker.dragging).toBeFalse();
    });

    it("is dragging from grab until release", () =>
    {
        setGrabbed(a, true);
        tracker.onGrab(eventOn(a));
        expect(tracker.dragging).toBeTrue();
        setGrabbed(a, false);
        tracker.onRelease(eventOn(a));
        expect(tracker.dragging).toBeFalse();
    });

    it("does not stick when a release was missed", () =>
    {
        setGrabbed(a, true);
        tracker.onGrab(eventOn(a));
        setGrabbed(a, false); // kein onRelease
        expect(tracker.dragging).toBeFalse();
    });

    it("forgets a grabbed node that was removed", () =>
    {
        setGrabbed(a, true);
        tracker.onGrab(eventOn(a));
        a.remove();
        expect(tracker.dragging).toBeFalse();
    });

    it("starts from the nodes grabbed now on reset", () =>
    {
        setGrabbed(a, true);
        tracker.reset(cy);
        expect(tracker.dragging).toBeTrue();
    });
});
