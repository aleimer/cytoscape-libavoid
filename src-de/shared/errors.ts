/**
 * Die Fehler und Konsolenmeldungen des Plugins beginnen mit seinem Namen, damit man sie
 * in der Konsole einer Anwendung auseinanderhalten kann. Außerdem die Prüfungen, die
 * solche Fehler werfen: von Optionswerten und von Werten, auf deren Vorhandensein sich
 * der Code verlässt.
 */

/** Steht vor jeder Meldung des Plugins. */
const PREFIX: string = "cytoscape-libavoid: ";

/**
 * Stellt einer Meldung einmal den Namen des Plugins voran.
 *
 * @param message der Text, mit oder ohne Präfix
 * @returns `message`, beginnend mit dem Namen des Plugins
 */
export const pluginMessage: (message: string) => string = (
    message: string,
): string => (message.startsWith(PREFIX) ? message : PREFIX + message);

/**
 * Ein Error, dessen Meldung mit dem Namen des Plugins beginnt, siehe {@link pluginMessage}.
 *
 * @param message der Text, mit oder ohne Präfix
 * @returns der Fehler, nicht geworfen
 */
export const pluginError: (message: string) => Error = (message: string): Error => new Error(pluginMessage(message));

/**
 * Wirft, außer `value` ist eine endliche Zahl von mindestens 0.
 *
 * @param name  die Option, für die Meldung
 * @param value der zu prüfende Wert
 * @throws {Error} ein {@link pluginError}, der die Option und den Wert nennt
 */
export function checkNonNegative(name: string, value: unknown): void
{
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    {
        throw pluginError(`option ${name} must be a number >= 0, got ${String(value)}`);
    }
}

/**
 * Wirft, außer `value` ist einer von `allowed`.
 *
 * @param name    die Option, für die Meldung
 * @param value   der zu prüfende Wert
 * @param allowed die Werte, die die Option annimmt
 * @throws {Error} ein {@link pluginError}, der die Option und die erlaubten Werte nennt
 */
export function checkOneOf(name: string, value: unknown, allowed: readonly unknown[]): void
{
    if (!allowed.includes(value))
    {
        throw pluginError(`option ${name} must be one of ${allowed.map((v: unknown) => JSON.stringify(v)).join(", ")}`);
    }
}

/**
 * Ein Listeneintrag, auf dessen Vorhandensein sich der Code verlässt, statt `items[index]!`:
 * Mit `noUncheckedIndexedAccess` kann ein Indexzugriff undefined sein, und ein Index
 * außerhalb des Bereichs würde sonst erst später als undurchsichtiges `undefined` auffallen.
 *
 * @param items die Liste
 * @param index eine Position, die es in ihr geben muss
 * @returns `items[index]`
 * @throws {Error} ein {@link pluginError}, wenn es bei `index` keinen Eintrag gibt
 */
export function itemAt<T>(items: readonly T[], index: number): T
{
    const item: T | undefined = items[index];
    if (item === undefined)
    {
        throw pluginError(`internal error: no item ${index} of ${items.length}`);
    }
    return item;
}

/**
 * Ein Wert, auf dessen Vorhandensein sich der Code verlässt, statt `value!`, z. B. ein
 * Map-Eintrag, dessen Schlüssel vorher geprüft wurde.
 *
 * @param value der Wert
 * @param what  was er ist, für die Meldung
 * @returns `value`
 * @throws {Error} ein {@link pluginError}, wenn `value` undefined ist
 */
export function defined<T>(value: T | undefined, what: string): T
{
    if (value === undefined)
    {
        throw pluginError(`internal error: ${what} is missing`);
    }
    return value;
}
