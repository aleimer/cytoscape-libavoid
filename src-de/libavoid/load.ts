/** Lädt das WebAssembly-Modul von libavoid, einmal pro Seite. */

import { AvoidLib } from "libavoid-js";
import type { AvoidLibType } from "libavoid-js";
import { pluginMessage } from "../shared/errors";
import type { Avoid } from "./api";

/** Der Loader von libavoid-js, ein Singleton: Das Modul lässt sich pro Seite nur einmal laden. */
const AVOID_LIB: AvoidLibType = AvoidLib;

/**
 * Das laufende oder fertige Laden, von allen Aufrufern geteilt. Es ist null vor dem ersten Aufruf und nach einem
 * fehlgeschlagenen.
 */
let loading: Promise<Avoid> | null = null;
/** Die wasmUrl, die {@link loading} verwendet, undefined = Vorgabe von libavoid-js. */
let url: string | undefined = undefined;

/**
 * Lädt das WebAssembly-Modul von libavoid einmal und merkt sich die Instanz. Spätere Aufrufe
 * nutzen sie wieder. Ein fehlgeschlagenes Laden wird beim nächsten Aufruf neu versucht.
 *
 * @param wasmUrl wo die Anwendung libavoid.wasm ausliefert. Nicht nötig, wo libavoid-js die
 *   Datei selbst findet. Nur der erste Aufruf verwendet sie. Eine abweichende URL bei einem
 *   späteren Aufruf wird mit einer Warnung in der Konsole ignoriert.
 * @returns die initialisierte Instanz
 */
export function loadLibavoid(wasmUrl?: string | undefined): Promise<Avoid>
{
    if (loading && wasmUrl !== undefined && wasmUrl !== url)
    {
        // das Modul ist in libavoid-js ein Singleton und lässt sich nicht von einer zweiten URL laden
        console.warn(
            pluginMessage(`libavoid uses ${url ?? "the default URL"}, ignoring ${wasmUrl}`),
        );
    }
    if (!loading)
    {
        url = wasmUrl;
        loading = AVOID_LIB.load(wasmUrl)
            .then(() => AVOID_LIB.getInstance())
            .catch((err: Error) =>
            {
                loading = null; // einen neuen Versuch erlauben, z. B. mit einer korrigierten wasmUrl
                throw err;
            });
    }
    return loading;
}
