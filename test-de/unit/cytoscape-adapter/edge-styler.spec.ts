import type { Core, EdgeSingular } from "cytoscape";
import { EdgeStyler } from "../../../src/cytoscape-adapter/edge-styler";
import type { Point } from "../../../src/shared/geometry";
import { createCy } from "../../test-helpers.spec";

/** Eine L-förmige Route von a (0, 0) nach b (200, 100), die a an seiner rechten Seite verlässt. */
const L_ROUTE: Point[] = [{ x: 20, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 80 }];

describe("EdgeStyler", () =>
{
    let cy: Core;
    let ab: EdgeSingular;
    let styler: EdgeStyler;
    /** Die Positionen der Knoten, für die die Routen berechnet wurden. */
    const routedAt = (): Map<string, Point> => new Map(cy.nodes().map((node) => [node.id(), { ...node.position() }]));
    /** Führt diese Kanten entlang {@link L_ROUTE}. Die anderen verlieren ihre Route. */
    const route = (...ids: string[]): void => styler.setRoutes(new Map(ids.map((id) => [id, L_ROUTE])), {}, routedAt());

    beforeEach(() =>
    {
        cy = createCy([
            { data: { id: "a" }, position: { x: 0, y: 0 } },
            { data: { id: "b" }, position: { x: 200, y: 100 } },
            { data: { id: "ab", source: "a", target: "b" } },
            { data: { id: "ac", source: "a", target: "b" } },
        ]);
        ab = cy.getElementById("ab");
        styler = new EdgeStyler(cy);
    });

    afterEach(() => cy.destroy());

    it("draws a routed edge as segments", () =>
    {
        route("ab");
        expect(ab.style("curve-style")).toBe("segments");
        expect(cy.getElementById("ac").style("curve-style")).toBe("taxi");
    });

    it("gives an edge its stylesheet look back once it is no longer routed", () =>
    {
        route("ab");
        route();
        expect(ab.style("curve-style")).toBe("taxi");
    });

    it("drops the previous route when the new one has no style", () =>
    {
        route("ab");
        styler.setRoutes(new Map([["ab", [{ x: 20, y: 0 }]]]));
        expect(ab.style("curve-style")).toBe("taxi");
    });

    it("ignores routes of edges removed since", () =>
    {
        ab.remove();
        expect(() => route("ab")).not.toThrow();
    });

    it("hides only routed edges", () =>
    {
        route("ab");
        styler.hide(cy.edges());
        expect(ab.style("line-opacity")).toBe("0");
        expect(ab.style("text-opacity")).toBe("0");
        expect(cy.getElementById("ac").style("line-opacity")).toBe("1");
    });

    it("shows a hidden edge once its route is up to date again", () =>
    {
        route("ab");
        styler.hide(cy.edges());
        const before = routedAt();
        cy.getElementById("b").position({ x: 250, y: 100 });
        styler.unhideUpToDate(before);
        expect(ab.style("line-opacity")).toBe("0");
        styler.unhideUpToDate(routedAt());
        expect(ab.style("line-opacity")).toBe("1");
    });

    it("gives the app's own opacity bypass back when it shows an edge", () =>
    {
        ab.style("line-opacity", 0.5);
        route("ab");
        styler.hide(cy.edges());
        expect(ab.style("line-opacity")).toBe("0");
        styler.unhideUpToDate(routedAt());
        expect(ab.style("line-opacity")).toBe("0.5");
        expect(ab.style("text-opacity")).toBe("1");
    });

    it("resets only the hidden edges and returns their ids", () =>
    {
        route("ab", "ac");
        styler.hide(ab);
        expect(styler.resetHidden()).toEqual(["ab"]);
        expect(ab.style("curve-style")).toBe("taxi");
        expect(ab.style("line-opacity")).toBe("1");
        expect(cy.getElementById("ac").style("curve-style")).toBe("segments");
    });

    it("gives every edge its stylesheet look back on reset", () =>
    {
        route("ab", "ac");
        styler.hide(ab);
        styler.reset();
        for (const edge of cy.edges())
        {
            expect(edge.style("curve-style")).toBe("taxi");
            expect(edge.style("line-opacity")).toBe("1");
        }
    });

    it("starts from the stylesheet for an edge added again with the same id", () =>
    {
        route("ab");
        ab.remove();
        cy.add({ data: { id: "ab", source: "a", target: "b" } });
        const again = cy.getElementById("ab");
        expect(again.style("curve-style")).toBe("taxi");
        route("ab");
        expect(again.style("curve-style")).toBe("segments");
    });
});
