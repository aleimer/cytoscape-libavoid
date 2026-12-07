import { AvoidLib } from "libavoid-js";
import { loadLibavoid } from "../../../src/libavoid/load";
import { fakeLibavoid } from "../../fake-libavoid.spec";

/**
 * libavoid-js's loader is stubbed, so no libavoid.wasm is needed. loadLibavoid()
 * keeps its state for the whole page, so one spec walks through it in order.
 */
describe("loadLibavoid", () =>
{
    it("retries after a failed load, then loads once and warns about another URL", async () =>
    {
        const { avoid } = fakeLibavoid();
        const load = spyOn(AvoidLib, "load").and.returnValues(
            Promise.reject(new Error("404")),
            Promise.resolve(),
        );
        spyOn(AvoidLib, "getInstance").and.returnValue(avoid);
        const warn = spyOn(console, "warn");

        await expectAsync(loadLibavoid("/wrong/libavoid.wasm")).toBeRejectedWithError("404");
        // the failed load is not cached: the next call loads again, with its own URL
        const first = loadLibavoid("/right/libavoid.wasm");
        const second = loadLibavoid();
        expect(second).toBe(first);
        expect(await first).toBe(avoid);
        expect(load.calls.allArgs()).toEqual([["/wrong/libavoid.wasm"], ["/right/libavoid.wasm"]]);

        expect(await loadLibavoid("/right/libavoid.wasm")).toBe(avoid);
        expect(warn).not.toHaveBeenCalled();
        expect(await loadLibavoid("/other/libavoid.wasm")).toBe(avoid);
        expect(load).toHaveBeenCalledTimes(2);
        expect(warn).toHaveBeenCalledOnceWith(
            jasmine.stringContaining("uses /right/libavoid.wasm, ignoring /other/libavoid.wasm"),
        );
    });
});
