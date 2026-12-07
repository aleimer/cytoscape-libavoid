/**
 * Code style rules for src/ that oxlint and dprint do not cover:
 *   node scripts/style-check.ts         lists the violations, exits with 1 if there are any
 *   node scripts/style-check.ts --fix   also turns multi-line `//` comments into JSDoc
 *
 * - every interface has a JSDoc comment
 * - comments of more than one line are JSDoc comments, not several `//` lines
 * - file-level constants holding values are UPPER_CASE (functions and classes
 *   assigned to a constant keep their names)
 * - every variable, destructuring, parameter and property has a type annotation
 *   (as @typescript-eslint/typedef with all options on)
 * - class members in the default order of @typescript-eslint/member-ordering
 * - lines of at most MAX_LINE characters (as ESLint's max-len), also in src-de/,
 *   test/, test-de/, scripts/ and demo/: dprint does not wrap comments and strings
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseSync } from "oxc-parser";

const ROOT = "src";
/** The folders checked for line length only. */
const LENGTH_ROOTS = ["src-de", "test", "test-de", "scripts", "demo"];
const MAX_LINE = 128;
const CONSTANT_NAME = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;
const FIX = process.argv.includes("--fix");

/** A node of oxc-parser's ESTree AST, as far as this script reads it. */
interface AstNode
{
    type: string;
    start: number;
    end: number;
    [key: string]: unknown;
}

/** A comment as oxc-parser returns it: `value` without the `//` or `/*`. */
interface AstComment
{
    type: "Line" | "Block";
    value: string;
    start: number;
    end: number;
}

/** All .ts files below a folder. */
async function filesIn(folder: string): Promise<string[]>
{
    const entries = await readdir(folder, { withFileTypes: true });
    const nested = await Promise.all(
        entries.map((entry) =>
        {
            const path = join(folder, entry.name);
            if (entry.isDirectory())
            {
                return filesIn(path);
            }
            return Promise.resolve(entry.name.endsWith(".ts") ? [path] : []);
        }),
    );
    return nested.flat();
}

/** The 1-based line of an offset. */
const lineOf = (source: string, offset: number): number => source.slice(0, offset).split("\n").length;

/** Runs of standalone `//` comment lines with at least two lines: [first line index, last line index]. */
function lineCommentRuns(lines: readonly string[]): Array<[number, number]>
{
    const runs: Array<[number, number]> = [];
    const isComment = (line: string | undefined): boolean => line !== undefined && /^\s*\/\/(?!\/)/.test(line);
    for (let i = 0; i < lines.length; i++)
    {
        if (!isComment(lines[i]))
        {
            continue;
        }
        let last = i;
        while (isComment(lines[last + 1]))
        {
            last++;
        }
        if (last > i)
        {
            runs.push([i, last]);
        }
        i = last;
    }
    return runs;
}

/** The lines of a `//` comment run as one JSDoc comment, at the same indentation. */
function asJsDoc(lines: readonly string[]): string[]
{
    const indent = /^\s*/.exec(lines[0] ?? "")?.[0] ?? "";
    const texts = lines.map((line) => line.trim().replace(/^\/\/ ?/, ""));
    return [`${indent}/**`, ...texts.map((text) => (text ? `${indent} * ${text}` : `${indent} *`)), `${indent} */`];
}

/** True if a JSDoc comment ends right before `offset`, with only whitespace in between. */
function hasJsDoc(source: string, comments: readonly AstComment[], offset: number): boolean
{
    return comments.some(
        (comment) =>
            comment.type === "Block" && comment.value.startsWith("*") && source.slice(comment.end, offset).trim() === "",
    );
}

/**
 * True if a constant's value is a function or class, which keeps its camelCase /
 * PascalCase name. Only the value itself counts, as in Teamscale: a conditional that
 * picks one of two functions is a value. Write a function declaration instead.
 */
function holdsFunction(declarator: AstNode): boolean
{
    let init = declarator["init"] as AstNode | null;
    while (init && (init.type === "TSAsExpression" || init.type === "TSSatisfiesExpression"))
    {
        init = init["expression"] as AstNode;
    }
    return !!init && ["ArrowFunctionExpression", "FunctionExpression", "ClassExpression"].includes(init.type);
}

/** The names a declarator declares: one identifier or those of a destructuring pattern. */
function declaredNames(pattern: AstNode): string[]
{
    if (pattern.type === "Identifier")
    {
        return [pattern["name"] as string];
    }
    if (pattern.type === "ObjectPattern")
    {
        return (pattern["properties"] as AstNode[]).flatMap((property) =>
            declaredNames((property["value"] ?? property["argument"]) as AstNode)
        );
    }
    if (pattern.type === "ArrayPattern")
    {
        return (pattern["elements"] as Array<AstNode | null>).flatMap((element) => (element ? declaredNames(element) : []));
    }
    return [];
}

/** Calls `visit` for every AST node below `node`, with its parent. */
function walk(node: AstNode, visit: (node: AstNode, parent: AstNode | undefined) => void, parent?: AstNode): void
{
    visit(node, parent);
    for (const [key, value] of Object.entries(node))
    {
        if (key === "typeAnnotation" || key === "returnType")
        {
            continue; // types hold no declarations that need one
        }
        for (const child of Array.isArray(value) ? value : [value])
        {
            if (child && typeof child === "object" && typeof (child as AstNode).type === "string")
            {
                walk(child as AstNode, visit, node);
            }
        }
    }
}

/** The binding a parameter or declarator declares, without its default value or `public` modifier. */
function bindingOf(node: AstNode): AstNode
{
    if (node.type === "TSParameterProperty")
    {
        return bindingOf(node["parameter"] as AstNode);
    }
    return node.type === "AssignmentPattern" ? (node["left"] as AstNode) : node;
}

/**
 * Like @typescript-eslint/typedef with all options on: every variable, destructuring,
 * parameter and class or interface property has a type annotation. Loop variables of
 * `for … of` / `for … in` cannot have one and are left out.
 */
function typedefProblems(path: string, source: string, program: AstNode): string[]
{
    const problems: string[] = [];
    const report = (node: AstNode, what: string): void =>
    {
        problems.push(`${path}:${lineOf(source, node.start)}: ${what} has no type annotation`);
    };
    const nameOf = (node: AstNode): string => (node.type === "Identifier" ? `'${String(node["name"])}'` : "destructuring");
    walk(program, (node, parent) =>
    {
        if (node.type === "VariableDeclarator")
        {
            const loopHead = parent && (parent as AstNode & { parentLoop?: boolean; }).parentLoop;
            const id = node["id"] as AstNode;
            if (!loopHead && !id["typeAnnotation"])
            {
                report(node, `variable ${nameOf(id)}`);
            }
        }
        if (node.type === "ForOfStatement" || node.type === "ForInStatement")
        {
            const left = node["left"] as AstNode;
            if (left.type === "VariableDeclaration")
            {
                (left as AstNode & { parentLoop?: boolean; }).parentLoop = true;
            }
        }
        if (/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|TSDeclareFunction)$/.test(node.type))
        {
            for (const param of node["params"] as AstNode[])
            {
                const binding = bindingOf(param);
                if (!binding["typeAnnotation"] && !(binding.type === "Identifier" && binding["name"] === "this"))
                {
                    report(param, `parameter ${nameOf(binding)}`);
                }
            }
        }
        if ((node.type === "PropertyDefinition" || node.type === "TSPropertySignature") && !node["typeAnnotation"])
        {
            const key = node["key"] as AstNode;
            report(node, `property '${String(key["name"] ?? key["value"])}'`);
        }
    });
    return problems;
}

/**
 * Like @typescript-eslint/member-ordering with its default order: index signatures,
 * fields, constructor, accessors, methods. Within each, static before instance, then
 * public, protected, private. As in that rule, a property holding a function (an
 * arrow-function listener) counts as a method, so it comes after the constructor.
 */
function memberOrderProblems(path: string, source: string, program: AstNode): string[]
{
    const problems: string[] = [];
    const GROUPS = ["signature", "field", "constructor", "accessor", "method"];
    const ACCESS = ["public", "protected", "private", "#private"];
    const describe = (member: AstNode): { label: string; rank: number; } =>
    {
        const group = member.type === "TSIndexSignature" ?
            "signature" :
            member.type === "MethodDefinition" ?
            (member["kind"] === "constructor" ? "constructor" : member["kind"] === "method" ? "method" : "accessor") :
            /^(ArrowFunctionExpression|FunctionExpression)$/.test(String((member["value"] as AstNode | null)?.type)) ?
            "method" :
            "field";
        const key = member["key"] as AstNode | undefined;
        const access = key?.type === "PrivateIdentifier" ? "#private" : String(member["accessibility"] ?? "public");
        const scope = member["static"] ? "static" : "instance";
        const name = key ? String(key["name"] ?? key["value"]) : "[index]";
        const rank = GROUPS.indexOf(group) * 100 + (member["static"] ? 0 : 10) + ACCESS.indexOf(access);
        return { label: `${access} ${scope} ${group} '${name}'`, rank };
    };
    walk(program, (node) =>
    {
        if (node.type !== "ClassBody")
        {
            return;
        }
        let latest: { label: string; rank: number; } | undefined = undefined;
        for (const member of node["body"] as AstNode[])
        {
            if (member.type === "StaticBlock")
            {
                continue;
            }
            const current = describe(member);
            if (latest && current.rank < latest.rank)
            {
                problems.push(`${path}:${lineOf(source, member.start)}: ${current.label} should come before ${latest.label}`);
            }
            if (!latest || current.rank > latest.rank)
            {
                latest = current;
            }
        }
    });
    return problems;
}

/** The violations in one file. With --fix, rewrites its `//` comment runs first. */
async function check(path: string): Promise<string[]>
{
    let source = await readFile(path, "utf8");
    const problems: string[] = [];

    const lines = source.split("\n");
    const runs = lineCommentRuns(lines);
    if (FIX && runs.length > 0)
    {
        for (const [first, last] of [...runs].reverse())
        {
            lines.splice(first, last - first + 1, ...asJsDoc(lines.slice(first, last + 1)));
        }
        source = lines.join("\n");
        await writeFile(path, source);
    }
    else
    {
        for (const [first] of runs)
        {
            problems.push(`${path}:${first + 1}: comment of several lines: use /** … */`);
        }
    }

    const { program, comments, errors } = parseSync(path, source);
    if (errors.length > 0)
    {
        return [`${path}: does not parse: ${errors[0]?.message}`];
    }
    for (const statement of program.body as unknown as AstNode[])
    {
        const declaration = statement.type === "ExportNamedDeclaration" && statement["declaration"] ?
            (statement["declaration"] as AstNode) :
            statement;
        if (declaration.type === "TSInterfaceDeclaration" && !hasJsDoc(source, comments, statement.start))
        {
            const name = (declaration["id"] as AstNode)["name"] as string;
            problems.push(`${path}:${lineOf(source, statement.start)}: interface ${name} has no JSDoc comment`);
        }
        if (declaration.type === "VariableDeclaration" && declaration["kind"] === "const")
        {
            for (const declarator of declaration["declarations"] as AstNode[])
            {
                if (holdsFunction(declarator))
                {
                    continue;
                }
                for (const name of declaredNames(declarator["id"] as AstNode))
                {
                    if (!CONSTANT_NAME.test(name))
                    {
                        problems.push(`${path}:${lineOf(source, declarator.start)}: constant ${name} is not UPPER_CASE`);
                    }
                }
            }
        }
    }
    const ast = program as unknown as AstNode;
    problems.push(...typedefProblems(path, source, ast), ...memberOrderProblems(path, source, ast));
    return problems;
}

/** Lines longer than MAX_LINE characters. */
async function longLines(path: string): Promise<string[]>
{
    const lines = (await readFile(path, "utf8")).split("\n");
    return lines.flatMap((line, i) =>
        line.length > MAX_LINE ? [`${path}:${i + 1}: ${line.length} characters, at most ${MAX_LINE}`] : []
    );
}

const sources = await filesIn(ROOT);
const others = (await Promise.all(LENGTH_ROOTS.map(filesIn))).flat();
const problems = [
    ...(await Promise.all(sources.map(check))).flat(),
    ...(await Promise.all([...sources, ...others].map(longLines))).flat(),
];
for (const problem of problems)
{
    console.log(problem);
}
if (problems.length > 0)
{
    console.log(`\n${problems.length} style problem(s)`);
    process.exitCode = 1;
}
