// Proves the website's minifier (crates/bitview_website/src/minify.rs) never changes a program: every served script,
// stylesheet and page, minified by that very file, reads the same as written.
//   JavaScript: Bun.Transpiler (dead-code removal and inlining off) prints the same program from both.
//   CSS: Bun's CSS parser prints the same stylesheet from both.
//   Pages: lol-html (Bun's HTMLRewriter) reads the same doctype, tags, attributes, text and comments, with each inline
//   script and style compared as above.
// The minifier is compiled alone with rustc (it uses nothing outside its file), so no crate builds and nothing is
// served. Exits 1 naming every file that differs or can't be read, with why.
//
//   bun scripts/minify-check.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const CRATE = join(REPO, "crates/bitview_website");
// The site as the crate embeds it (its symlinks followed, as include_dir does).
const SITE = join(CRATE, "website");
const EDITION = readFileSync(join(REPO, "Cargo.toml"), "utf8").match(/^package\.edition = "(\d+)"/m)?.[1];
if (!EDITION) throw new Error("minify-check: no package.edition in Cargo.toml");

// Reads each path given after the output folder, from the site's root, and writes it minified at the same path there
// (by its extension, as the crate's content_type picks the minifier); a file it can't minify is named on stderr.
const DRIVER = `#[path = ${JSON.stringify(join(CRATE, "src/minify.rs"))}]
mod minify;
fn main() {
    let mut args = std::env::args().skip(1);
    let out = std::path::PathBuf::from(args.next().expect("output folder"));
    let mut failed = false;
    for path in args {
        let minify = match path.rsplit('.').next() {
            Some("js" | "mjs") => minify::js,
            Some("css") => minify::css,
            Some("html") => minify::html,
            _ => panic!("{path}: not a script, stylesheet or page"),
        };
        let result = std::fs::read_to_string(&path).map_err(|e| e.to_string()).and_then(|src| minify(&src));
        match result {
            Ok(minified) => {
                let to = out.join(&path);
                std::fs::create_dir_all(to.parent().unwrap()).unwrap();
                std::fs::write(to, minified).unwrap();
            }
            Err(error) => {
                eprintln!("{path}: the minifier failed: {error}");
                failed = true;
            }
        }
    }
    std::process::exit(failed as i32);
}
`;

const files = (await Array.fromAsync(new Bun.Glob("**/*.{js,mjs,css,html}").scan({ cwd: SITE, followSymlinks: true }))).sort();
if (!files.length) throw new Error(`minify-check: no scripts, stylesheets or pages under ${SITE}`);

const work = mkdtempSync(join(tmpdir(), "minify-check-"));
/** @type {string[]} */
const failures = [];
const inline = { scripts: 0, styles: 0 };
try {
    writeFileSync(join(work, "main.rs"), DRIVER);
    const out = join(work, "out");
    // (From the repository, so rustup picks its rust-toolchain.toml.)
    const rustc = Bun.spawnSync(["rustc", "--edition", EDITION, "-o", join(work, "minify"), join(work, "main.rs")], { cwd: REPO, stderr: "pipe" });
    if (rustc.exitCode !== 0) throw new Error(`minify-check: rustc failed on minify.rs:\n${rustc.stderr}`);
    const run = Bun.spawnSync([join(work, "minify"), out, ...files], { cwd: SITE, stderr: "pipe" });
    const refused = new Set();
    for (const line of run.stderr.toString().split("\n").filter(Boolean)) {
        failures.push(line);
        refused.add(line.slice(0, line.indexOf(": ")));
    }
    if (run.exitCode !== 0 && !refused.size) throw new Error(`minify-check: the minifier exited ${run.exitCode} naming no file`);

    // (Its whitespace minified: Bun keeps where a source breaks an object's or a list's lines, not what it reads.)
    const transpiler = new Bun.Transpiler({ loader: "js", minifyWhitespace: true, deadCodeElimination: false, inline: false, trimUnusedImports: false });
    /** A script's program as Bun prints it. @param {string} text */
    const js = (text) => transpiler.transformSync(text);
    /** A stylesheet as Bun's CSS parser prints it. @param {string} text */
    const css = async (text) => {
        const built = await Bun.build({ entrypoints: ["/s.css"], files: { "/s.css": text }, external: ["*"], throw: false });
        if (!built.success) throw new Error(built.logs.join("; "));
        // (Bun prints an @supports condition as written: the space after a declaration's colon, which no reader
        // needs, comes out of both. One before a colon stays, as `selector(a :hover)` needs it.)
        return (await built.outputs[0].text()).replace(/@supports [^{]*/g, (condition) => condition.replace(/:\s+/g, ":"));
    };
    /**
     * A page as lol-html reads it: a line per doctype, start tag with its attributes, end tag, comment and run of
     * text; an inline script's or style's text as its language prints it (counted in `tally`), and a <noscript>'s,
     * raw text to lol-html as to a browser running scripts, as a page, which it is to one that doesn't.
     * @param {string} html
     * @param {{ scripts: number, styles: number }} tally
     */
    const page = async (html, tally = { scripts: 0, styles: 0 }) => {
        /** @type {(string | Promise<string>)[]} */
        const read = [];
        let text = "";
        /** @type {((text: string) => string | Promise<string>) | null} */
        let raw = null;
        const flush = () => {
            if (text) read.push(raw ? raw(text) : `text ${JSON.stringify(text)}`);
            text = "";
        };
        await new HTMLRewriter()
            .onDocument({
                doctype: (d) => void (flush(), read.push(`doctype ${d.name} ${d.publicId} ${d.systemId}`)),
                comments: (c) => void (flush(), read.push(`comment ${JSON.stringify(c.text)}`)),
                text: (t) => void (text += t.text),
            })
            .on("*", {
                element: (el) => {
                    flush();
                    read.push(`<${el.tagName} ${JSON.stringify([...el.attributes])}>`);
                    const type = el.getAttribute("type")?.trim().toLowerCase();
                    const code = type === undefined || ["", "module", "text/javascript"].includes(type);
                    raw = el.tagName === "style" ? (t) => (tally.styles++, css(t))
                        : el.tagName === "script" && code ? (t) => (tally.scripts++, js(t))
                        : el.tagName === "noscript" ? (t) => page(t, tally)
                        : null;
                    if (el.canHaveContent) el.onEndTag((end) => void (flush(), (raw = null), read.push(`</${end.name}>`)));
                },
            })
            .transform(new Response(html))
            .text();
        flush();
        // (An inline script or style with nothing but comments and whitespace prints nothing, as its minified one has no text.)
        return (await Promise.all(read)).filter(Boolean).join("\n");
    };
    /** @type {Record<string, (text: string, tally?: typeof inline) => string | Promise<string>>} */
    const readers = { js, mjs: js, css, html: page };

    for (const file of files) {
        if (refused.has(file)) continue;
        const read = readers[/** @type {string} */ (file.split(".").pop())];
        const before = readFileSync(join(SITE, file), "utf8");
        const after = readFileSync(join(out, file), "utf8");
        let a, b;
        try {
            a = await read(before, inline);
        } catch (error) {
            failures.push(`${file}: the original can't be read: ${why(error)}`);
            continue;
        }
        try {
            b = await read(after);
        } catch (error) {
            failures.push(`${file}: the minified file can't be read, the original can: ${why(error)}`);
            continue;
        }
        if (a !== b) failures.push(`${file}: it reads otherwise minified: ${difference(a, b)}`);
    }
} finally {
    rmSync(work, { recursive: true, force: true });
}

/**
 * What a parser refused: Bun's first message, with its line (of the script or style itself, inline ones included).
 * @param {unknown} error
 */
function why(error) {
    const first = /** @type {{ errors?: { message: string, position?: { line: number, lineText: string } }[] }} */ (error).errors?.[0];
    if (!first) return String(error);
    // (Bun's lineText is already cut to the part around the error.)
    const at = first.position;
    return at ? `${first.message} at line ${at.line}: ${JSON.stringify(at.lineText.slice(0, 120))}` : first.message;
}

/** Where two printings part, with what leads up to it. @param {string} a @param {string} b */
function difference(a, b) {
    let at = 0;
    while (at < a.length && a[at] === b[at]) at++;
    const from = Math.max(0, at - 60);
    return `${JSON.stringify(a.slice(from, at + 60))} became ${JSON.stringify(b.slice(from, at + 60))}`;
}

if (failures.length) {
    console.error(`minify-check: ${failures.length} of ${files.length} files changed by the minifier or unreadable:`);
    for (const failure of failures) console.error(`  ${failure}`);
    process.exit(1);
}
console.log(`minify-check: ${files.length} files (with ${inline.scripts} inline scripts, ${inline.styles} inline styles) read the same minified`);
