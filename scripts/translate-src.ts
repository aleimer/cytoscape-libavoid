/**
 * Builds src-de/, the plugin with German comments, from src/ and the
 * translations in i18n/de/. The code is copied unchanged; only comments are
 * replaced, so src-de/ can never differ from src/ in what it does.
 *
 *   node scripts/translate-src.ts               writes src-de/; fails if a comment has no translation
 *   node scripts/translate-src.ts --check       only checks that src-de/ is up to date and complete
 *   node scripts/translate-src.ts --todo FILE   writes the untranslated comments to FILE (JSON), to translate
 *
 * Translations: i18n/de/<path in src without .ts>.json, an object from a
 * comment's id to its German text (a string, or an array of lines for a
 * multi-line comment). The id is a hash of the English comment, so a changed
 * comment gets a new id and shows up as untranslated. Licence banners
 * (`/*! ... *\/`) stay as they are. Other files (README.md) are translated as a
 * whole in i18n/de/; their first line names the hash of the English file they
 * were translated from.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { parseArgs } from "node:util";
import { parseSync } from "oxc-parser";

const SOURCE = "src";
const TARGET = "src-de";
const TRANSLATIONS = "i18n/de";

const { values: args } = parseArgs({ options: { check: { type: "boolean" }, todo: { type: "string" } } });

/** A comment as oxc-parser returns it: `value` without the `//` or `/*` and `*\/`. */
interface AstComment
{
    type: "Line" | "Block";
    value: string;
    start: number;
    end: number;
}

/** A comment's text, independent of where and how far indented it is. */
interface CommentText
{
    /** `//`, `/*` or `/**` */
    kind: "line" | "block" | "jsdoc";
    /** The text lines without comment markers; indentation inside the comment (code examples) is kept. */
    lines: string[];
    /** Whether the comment fits on one line in the source. */
    singleLine: boolean;
}

/** A German translation: one string per line. */
type Translation = string | string[];

/** All files below a folder, relative to it, with forward slashes. */
async function filesIn(folder: string): Promise<string[]>
{
    const entries = await readdir(folder, { withFileTypes: true, recursive: true });
    return entries
        .filter((entry) => entry.isFile())
        .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
        .sort();
}

/** First 10 hex digits of the SHA-1 of `text`. */
function hash(text: string): string
{
    return createHash("sha1").update(text).digest("hex").slice(0, 10);
}

/** Splits a comment from the source into kind and text lines. */
function textOf(comment: AstComment): CommentText
{
    if (comment.type === "Line")
    {
        return { kind: "line", lines: [comment.value.trim()], singleLine: true };
    }
    const jsdoc = comment.value.startsWith("*");
    const body = jsdoc ? comment.value.slice(1) : comment.value;
    const lines = body.split("\n").map((line) => line.replace(/^\s*\* ?/, "").trimEnd());
    while (lines.length > 0 && lines[0]?.trim() === "")
    {
        lines.shift();
    }
    while (lines.length > 0 && lines.at(-1)?.trim() === "")
    {
        lines.pop();
    }
    const singleLine = !body.includes("\n");
    return { kind: jsdoc ? "jsdoc" : "block", lines: singleLine ? [body.trim()] : lines, singleLine };
}

/** The id translations are stored under. */
function idOf(text: CommentText): string
{
    return hash(`${text.kind}\n${text.lines.join("\n")}`);
}

/** The indentation of the line `offset` is on. */
function indentAt(source: string, offset: number): string
{
    const lineStart = source.lastIndexOf("\n", offset - 1) + 1;
    return /^[ \t]*/.exec(source.slice(lineStart, offset))?.[0] ?? "";
}

/** Writes a comment in the source's style, indented by `indent` from the second line on. */
function render(kind: CommentText["kind"], lines: readonly string[], singleLine: boolean, indent: string): string
{
    if (kind === "line")
    {
        return `// ${lines.join(" ")}`;
    }
    const open = kind === "jsdoc" ? "/**" : "/*";
    if (singleLine && lines.length === 1)
    {
        return `${open} ${lines[0] ?? ""} */`;
    }
    const body = lines.map((line) => `${indent} *${line === "" ? "" : ` ${line}`}`);
    return [open, ...body, `${indent} */`].join("\n");
}

/** Loads every translation file into one map from id to lines. */
async function loadTranslations(): Promise<{ all: Map<string, string[]>; files: Map<string, Record<string, Translation>>; }>
{
    const all = new Map<string, string[]>();
    const files = new Map<string, Record<string, Translation>>();
    if (!existsSync(TRANSLATIONS))
    {
        return { all, files };
    }
    for (const file of (await filesIn(TRANSLATIONS)).filter((name) => name.endsWith(".json")))
    {
        const entries = JSON.parse(await readFile(join(TRANSLATIONS, file), "utf8")) as Record<string, Translation>;
        files.set(file, entries);
        for (const [id, translation] of Object.entries(entries))
        {
            const lines = typeof translation === "string" ? translation.split("\n") : translation;
            const previous = all.get(id);
            if (previous && previous.join("\n") !== lines.join("\n"))
            {
                throw new Error(`${TRANSLATIONS}/${file}: ${id} is translated differently in another file`);
            }
            all.set(id, lines);
        }
    }
    return { all, files };
}

/** A comment without a translation, for --todo. */
interface Missing
{
    file: string;
    id: string;
    english: string[];
}

const { all: translations, files: translationFiles } = await loadTranslations();
const used = new Set<string>();
const missing: Missing[] = [];
const output = new Map<string, string>();
const problems: string[] = [];

for (const file of await filesIn(SOURCE))
{
    const source = await readFile(join(SOURCE, file), "utf8");
    if (!file.endsWith(".ts"))
    {
        const translated = join(TRANSLATIONS, file);
        if (!existsSync(translated))
        {
            problems.push(`${file}: no translation, add ${translated.replaceAll("\\", "/")}`);
            continue;
        }
        const [header = "", ...rest] = (await readFile(translated, "utf8")).split("\n");
        const expected = hash(source);
        if (!header.includes(expected))
        {
            problems.push(
                `${file} changed: update ${translated.replaceAll("\\", "/")} and put ${expected} in its first line`,
            );
        }
        output.set(file, rest.join("\n"));
        continue;
    }
    const { comments } = parseSync(file, source) as unknown as { comments: AstComment[]; };
    let result = "";
    let position = 0;
    for (const comment of comments)
    {
        result += source.slice(position, comment.start);
        position = comment.end;
        const original = source.slice(comment.start, comment.end);
        if (comment.type === "Block" && comment.value.startsWith("!"))
        {
            result += original; // licence banner, kept verbatim
            continue;
        }
        const text = textOf(comment);
        const id = idOf(text);
        const german = translations.get(id);
        if (!german)
        {
            missing.push({ file, id, english: text.lines });
            result += original;
            continue;
        }
        used.add(id);
        result += render(text.kind, german, text.singleLine, indentAt(source, comment.start));
    }
    output.set(file, result + source.slice(position));
}

for (const { file, id, english } of missing)
{
    problems.push(`${file}: comment ${id} has no translation: ${english.join(" ").slice(0, 80)}`);
}
const unused = [...translations.keys()].filter((id) => !used.has(id));

if (args.todo)
{
    const todo: Record<string, Record<string, Translation>> = {};
    for (const { file, id, english } of missing)
    {
        const target = file.replace(/\.ts$/, ".json");
        todo[target] = { ...todo[target], [id]: english.length === 1 ? english[0] ?? "" : english };
    }
    await writeFile(args.todo, `${JSON.stringify(todo, null, 2)}\n`);
    console.log(`${missing.length} untranslated comments written to ${args.todo}`);
}

if (args.check)
{
    const existing = existsSync(TARGET) ? await filesIn(TARGET) : [];
    for (const file of new Set([...existing, ...output.keys()]))
    {
        const wanted = output.get(file);
        const actual = existing.includes(file) ? await readFile(join(TARGET, file), "utf8") : undefined;
        if (wanted !== actual)
        {
            problems.push(`${TARGET}/${file} is out of date, run node scripts/translate-src.ts`);
        }
    }
    for (const id of unused)
    {
        problems.push(`translation ${id} belongs to no comment in ${SOURCE}/, run node scripts/translate-src.ts`);
    }
}
else if (problems.length === 0)
{
    await rm(TARGET, { recursive: true, force: true });
    for (const [file, content] of output)
    {
        await mkdir(dirname(join(TARGET, file)), { recursive: true });
        await writeFile(join(TARGET, file), content);
    }
    // drop translations of comments that no longer exist
    for (const [file, entries] of translationFiles)
    {
        const kept = Object.fromEntries(Object.entries(entries).filter(([id]) => used.has(id)));
        if (Object.keys(kept).length !== Object.keys(entries).length)
        {
            await writeFile(join(TRANSLATIONS, file), `${JSON.stringify(kept, null, 2)}\n`);
        }
    }
    console.log(`wrote ${TARGET}/ (${output.size} files, ${used.size} translated comments)`);
}

if (problems.length > 0)
{
    console.error(problems.join("\n"));
    console.error(`${problems.length} problem(s)`);
    process.exit(1);
}
