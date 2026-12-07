import type { ConnRef, ShapeRef } from "../../../src/libavoid/api";
import { LibavoidSession } from "../../../src/libavoid/libavoid-session";
import { FAKE_DIRECTIONS, fakeLibavoid } from "../../fake-libavoid.spec";
import type { FakeConnector, FakeLibavoid, FakeRouter, FakeShape } from "../../fake-libavoid.spec";
import { at } from "../../test-helpers.spec";

describe("LibavoidSession", () =>
{
    let fake: FakeLibavoid;
    let session: LibavoidSession;
    let router: FakeRouter;
    /** Die Nachbildung hinter einer Form, die die Sitzung zurückgegeben hat. */
    const fakeShape = (shape: ShapeRef): FakeShape => shape as unknown as FakeShape;

    beforeEach(() =>
    {
        fake = fakeLibavoid();
        session = new LibavoidSession(fake.avoid);
        router = at(fake.routers, 0);
    });

    it("creates an orthogonal router", () =>
    {
        expect(router.flag).toBe(fake.avoid.RouterFlag.OrthogonalRouting);
    });

    it("sets parameters and options by name", () =>
    {
        session.setParameter("shapeBufferDistance", 7);
        session.setOption("nudgeSharedPathsWithCommonEndPoint", true);
        expect(router.parameters.get(fake.avoid.RoutingParameter.shapeBufferDistance)).toBe(7);
        expect(router.options.get(fake.avoid.RoutingOption.nudgeSharedPathsWithCommonEndPoint)).toBeTrue();
    });

    it("rejects names libavoid does not know, also inherited ones", () =>
    {
        expect(() => session.setParameter("noSuchParameter", 1)).toThrowError(/unknown routing parameter "noSuchParameter"/);
        expect(() => session.setOption("toString", true)).toThrowError(/unknown routing option "toString"/);
        expect(router.parameters.size + router.options.size).toBe(0);
    });

    it("adds a shape by its centre", () =>
    {
        const shape = session.addShape({ x: 100, y: 50 }, 40, 20);
        expect(fakeShape(shape).rect).toEqual({ x: 80, y: 40, width: 40, height: 20 });
    });

    it("adds shared pins in the centre of a side, facing outwards", () =>
    {
        const shape = session.addShape({ x: 0, y: 0 }, 40, 40);
        session.addPin(shape, 3, "top");
        session.addPin(shape, 3, "right");
        session.addPin(shape, 3, "bottom");
        session.addPin(shape, 3, "left");
        expect(fakeShape(shape).pins).toEqual([
            { classId: 3, x: 0.5, y: 0, directions: FAKE_DIRECTIONS.ConnDirUp, exclusive: false },
            { classId: 3, x: 1, y: 0.5, directions: FAKE_DIRECTIONS.ConnDirRight, exclusive: false },
            { classId: 3, x: 0.5, y: 1, directions: FAKE_DIRECTIONS.ConnDirDown, exclusive: false },
            { classId: 3, x: 0, y: 0.5, directions: FAKE_DIRECTIONS.ConnDirLeft, exclusive: false },
        ]);
    });

    it("connects shape and point ends and routes through checkpoints", () =>
    {
        const shape = session.addShape({ x: 0, y: 0 }, 40, 40);
        session.addPin(shape, 2, "right");
        const connector: ConnRef = session.connectEnds(session.shapeEnd(shape, 2), session.pointEnd({ x: 200, y: 100 }));
        session.setCheckpoints(connector, [{ x: 100, y: 50 }]);
        session.route();
        expect(router.transactions).toBe(1);
        expect((connector as unknown as FakeConnector).checkpoints).toEqual([{ x: 100, y: 50 }]);
        expect(session.pointsOf(connector)).toEqual([
            { x: 20, y: 0 },
            { x: 100, y: 0 },
            { x: 100, y: 50 },
            { x: 200, y: 50 },
            { x: 200, y: 100 },
        ]);
    });

    it("frees the router on dispose", () =>
    {
        session.dispose();
        expect(router.deleted).toBeTrue();
    });
});
