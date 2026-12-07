/** Loads the libavoid WebAssembly module, once per page. */

import { AvoidLib } from "libavoid-js";
import type { AvoidLibType } from "libavoid-js";
import { pluginMessage } from "../shared/errors";
import type { Avoid } from "./api";

/** libavoid-js's loader, a singleton: the module can only be loaded once per page. */
const AVOID_LIB: AvoidLibType = AvoidLib;

/** The load in progress or done, shared by all callers. It is null before the first call and after a failed one. */
let loading: Promise<Avoid> | null = null;
/** The wasmUrl {@link loading} uses, undefined = libavoid-js's default. */
let url: string | undefined = undefined;

/**
 * Loads the libavoid WebAssembly module once and caches the instance. Later calls
 * reuse it. A failed load is retried on the next call.
 *
 * @param wasmUrl where the app serves libavoid.wasm. Not needed where libavoid-js finds
 *   the file itself. Only the first call uses it. A different URL later is ignored
 *   with a console warning.
 * @returns the initialised instance
 */
export function loadLibavoid(wasmUrl?: string | undefined): Promise<Avoid>
{
    if (loading && wasmUrl !== undefined && wasmUrl !== url)
    {
        // the module is a singleton in libavoid-js, it cannot be loaded from a second URL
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
                loading = null; // allow a retry, e.g. with a corrected wasmUrl
                throw err;
            });
    }
    return loading;
}
