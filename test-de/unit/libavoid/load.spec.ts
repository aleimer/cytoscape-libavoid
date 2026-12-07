import { AvoidLib } from "libavoid-js";
import { loadLibavoid } from "../../../src/libavoid/load";
import { fakeLibavoid } from "../../fake-libavoid.spec";

/**
 * Der Loader von libavoid-js wird ersetzt, daher wird keine libavoid.wasm gebraucht. loadLibavoid()
 * behält seinen Zustand für die ganze Seite, daher geht eine Spec ihn der Reihe nach durch.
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
        // das fehlgeschlagene Laden wird nicht gespeichert: der nächste Aufruf lädt erneut, mit seiner eigenen URL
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
