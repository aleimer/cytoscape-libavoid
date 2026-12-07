/**
 * Builds src-de/ and test-de/, the plugin and its tests with German comments,
 * from src/, test/ and the translations in i18n/de/. The code is copied
 * unchanged. Only comments are replaced, so the copies can never differ from the
 * originals in what they do.
 *
 *   node scripts/translate-src.ts               writes src-de/ and test-de/, fails if a comment has no translation
 *   node scripts/translate-src.ts --check       only checks that both are up to date and complete
 *   node scripts/translate-src.ts --todo FILE   writes the untranslated comments to FILE (JSON), to translate
 *
 * Translations: i18n/de/<path in src without .ts>.json, for the tests
 * i18n/de/test/<path in test without .ts>.json. Each is an object from a
 * comment's id to its German text (a string, or an array of lines for a
 * multi-line comment). The id is a hash of the English comment, so a changed
 * comment gets a new id and shows up as untranslated. Licence banners
 * (`/*! ... *\/`) stay as they are. Other files (README.md) are translated as a
 * whole in i18n/de/. Their first line names the hash of the English file they
 * were translated from. German text runs longer than English, so block and JSDoc
 * comments are wrapped to MAX_LINE. A `//` comment that does not fit is a problem
 * to fix in its translation.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { parseArgs } from "node:util";
import { parseSync } from "oxc-parser";

const TRANSLATIONS = "i18n/de";

/** A folder and its copy with German comments. */
interface Tree
{
    /** The folder with the English comments. */
    source: string;
    /** The copy with the German comments. */
    target: string;
    /** Where its translations are, below {@link TRANSLATIONS}: "" or a folder with a trailing slash. */
    translations: string;
}

const TREES: Tree[] = [
    { source: "src", target: "src-de", translations: "" },
    { source: "test", target: "test-de", translations: "test/" },
];
/** The longest line, as max-len in style-check.ts. */
const MAX_LINE = 128;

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
    /** The text lines without comment markers. Indentation inside the comment (code examples) is kept. */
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

/**
 * Splits a comment line into words to wrap at: spaces inside `code` and {@link …}
 * do not split.
 */
function wordsOf(line: string): string[]
{
    return line.match(/(?:`[^`]*`|\{@[^}]*\}|[^\s`{]+|[`{])+/g) ?? [];
}

/**
 * Wraps one comment line to `width` characters. Continuation lines of a tag
 * (`@param`) or list item (`- `) are indented two more spaces, as in src/.
 */
function wrap(line: string, width: number): string[]
{
    if (line.length <= width)
    {
        return [line];
    }
    const leading = /^\s*/.exec(line)?.[0] ?? "";
    const continuation = leading + (/^\s*(@|- )/.test(line) ? "  " : "");
    const wrapped: string[] = [];
    let current = leading;
    for (const word of wordsOf(line))
    {
        const candidate = current.trim() === "" ? current + word : `${current} ${word}`;
        if (candidate.length > width && current.trim() !== "")
        {
            wrapped.push(current);
            current = continuation + word;
        }
        else
        {
            current = candidate;
        }
    }
    wrapped.push(current);
    return wrapped;
}

/**
 * Writes a comment in the source's style, indented by `indent` from the second line
 * on. `column` is where the comment starts. A block or JSDoc comment is wrapped to
 * fit within MAX_LINE, a `//` comment is returned as it is.
 */
function render(
    kind: CommentText["kind"],
    lines: readonly string[],
    singleLine: boolean,
    indent: string,
    column: number,
): string
{
    if (kind === "line")
    {
        return `// ${lines.join(" ")}`;
    }
    const open = kind === "jsdoc" ? "/**" : "/*";
    const oneLine = `${open} ${lines[0] ?? ""} */`;
    if (singleLine && lines.length === 1 && column + oneLine.length <= MAX_LINE)
    {
        return oneLine;
    }
    const width = MAX_LINE - indent.length - " * ".length;
    const body = lines.flatMap((line) => wrap(line, width)).map((line) => `${indent} *${line === "" ? "" : ` ${line}`}`);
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
    /** The source file, e.g. src/index.ts. */
    file: string;
    /** Its translation file, relative to {@link TRANSLATIONS}. */
    json: string;
    id: string;
    english: string[];
}

const { all: translations, files: translationFiles } = await loadTranslations();
const used = new Set<string>();
const missing: Missing[] = [];
/** Path of a file in a target folder -> its content. */
const output = new Map<string, string>();
const problems: string[] = [];

for (const tree of TREES)
{
    for (const file of await filesIn(tree.source))
    {
        const sourcePath = `${tree.source}/${file}`;
        const targetPath = `${tree.target}/${file}`;
        const source = await readFile(sourcePath, "utf8");
        if (!file.endsWith(".ts"))
        {
            const translated = `${TRANSLATIONS}/${tree.translations}${file}`;
            if (!existsSync(translated))
            {
                problems.push(`${sourcePath}: no translation, add ${translated}`);
                continue;
            }
            const [header = "", ...rest] = (await readFile(translated, "utf8")).split("\n");
            const expected = hash(source);
            if (!header.includes(expected))
            {
                problems.push(`${sourcePath} changed: update ${translated} and put ${expected} in its first line`);
            }
            output.set(targetPath, rest.join("\n"));
            continue;
        }
        const json = `${tree.translations}${file.replace(/\.ts$/, ".json")}`;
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
                missing.push({ file: sourcePath, json, id, english: text.lines });
                result += original;
                continue;
            }
            used.add(id);
            const lineStart = source.lastIndexOf("\n", comment.start - 1) + 1;
            result += render(text.kind, german, text.singleLine, indentAt(source, comment.start), comment.start - lineStart);
        }
        const content = result + source.slice(position);
        content.split("\n").forEach((line, i) =>
        {
            if (line.length > MAX_LINE)
            {
                problems.push(`${targetPath}:${i + 1}: longer than ${MAX_LINE} characters, shorten its translation`);
            }
        });
        output.set(targetPath, content);
    }
}

for (const { file, id, english } of missing)
{
    problems.push(`${file}: comment ${id} has no translation: ${english.join(" ").slice(0, 80)}`);
}
const unused = [...translations.keys()].filter((id) => !used.has(id));

if (args.todo)
{
    const todo: Record<string, Record<string, Translation>> = {};
    for (const { json, id, english } of missing)
    {
        todo[json] = { ...todo[json], [id]: english.length === 1 ? english[0] ?? "" : english };
    }
    await writeFile(args.todo, `${JSON.stringify(todo, null, 2)}\n`);
    console.log(`${missing.length} untranslated comments written to ${args.todo}`);
}

if (args.check)
{
    for (const tree of TREES)
    {
        const existing = existsSync(tree.target) ? (await filesIn(tree.target)).map((file) => `${tree.target}/${file}`) : [];
        const wanted = [...output.keys()].filter((path) => path.startsWith(`${tree.target}/`));
        for (const path of new Set([...existing, ...wanted]))
        {
            const actual = existing.includes(path) ? await readFile(path, "utf8") : undefined;
            if (output.get(path) !== actual)
            {
                problems.push(`${path} is out of date, run node scripts/translate-src.ts`);
            }
        }
    }
    for (const id of unused)
    {
        problems.push(`translation ${id} belongs to no comment, run node scripts/translate-src.ts`);
    }
}
else if (problems.length === 0)
{
    for (const tree of TREES)
    {
        await rm(tree.target, { recursive: true, force: true });
    }
    for (const [path, content] of output)
    {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, content);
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
    const targets = TREES.map((tree) => `${tree.target}/`).join(" and ");
    console.log(`wrote ${targets} (${output.size} files, ${used.size} translated comments)`);
}

if (problems.length > 0)
{
    console.error(problems.join("\n"));
    console.error(`${problems.length} problem(s)`);
    process.exit(1);
}
