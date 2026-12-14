//! The site's JavaScript, CSS and pages' inline scripts and styles without their comments and the whitespace no
//! reader needs, made once at startup: browsers read the same program, in fewer bytes.
//!
//! A pass over tokens, not a parser. JavaScript keeps a line break unless the line ends with `;`, `,`, `{`, `(` or
//! `[`, or the next starts with `,`, `;`, `)`, `]` or `}`: automatic semicolon insertion reads none of those, so no
//! statement can change; the rest of the lines join. A `/` starts a regular expression where an operand may begin
//! (after an operator, an opening bracket, `}`, a keyword such as `return` but no property so named, or the `)`
//! closing an `if`, `for`, `while` or `with` head), and divides after an operand (a name, a number, another `)`,
//! `]`, a literal, `++`). It would misread only a division right after an object literal's `}`, which nothing
//! writes; a regular expression it reads where there is none is copied as written, or stops at its line's end: an
//! error. Pages keep their markup as written, comments included (`page_info`'s slots are comments).

use std::ops::Range;

/// A minifier of one language: its source minified, or why it can't be read.
type Minify = fn(&str) -> Result<String, String>;

/// What ends a JavaScript line.
const LINE_ENDS: [char; 4] = ['\n', '\r', '\u{2028}', '\u{2029}'];

/// A JavaScript program, or a module, minified.
pub(crate) fn js(src: &str) -> Result<String, String> {
    let bytes = src.as_bytes();
    let mut out = String::with_capacity(src.len());
    let mut at = 0;
    let mut gap = Gap::None;
    let mut operand_next = true;
    // Whether the last token was a regular expression, which a name after it mustn't join (`/x/ in o`).
    let mut after_regex = false;
    // For each open `{`: whether a template's `${` opened it, so its `}` resumes the template.
    let mut braces: Vec<bool> = Vec::new();
    // For each open `(`: whether it opened a statement's head, so an operand may follow its `)`.
    let mut parens: Vec<bool> = Vec::new();
    while let Some(&byte) = bytes.get(at) {
        match byte {
            b' ' | b'\t' | 0x0b | 0x0c => {
                gap = gap.max(Gap::Space);
                at += 1;
                continue;
            }
            b'\n' | b'\r' => {
                gap = Gap::Line;
                at += 1;
                continue;
            }
            b'/' if bytes.get(at + 1) == Some(&b'/') => {
                at = src[at..].find(LINE_ENDS).map_or(src.len(), |end| at + end);
                continue;
            }
            b'/' if bytes.get(at + 1) == Some(&b'*') => {
                let end = at
                    + 2
                    + src[at + 2..]
                        .find("*/")
                        .ok_or_else(|| unclosed("comment", src, at))?;
                // (A comment across lines is a line break to semicolon insertion.)
                let line = src[at..end].contains(LINE_ENDS);
                gap = gap.max(if line { Gap::Line } else { Gap::Space });
                at = end + 2;
                continue;
            }
            _ => {}
        }
        let (end, operand) = match byte {
            b'"' | b'\'' => (string_end(src, at)?, false),
            b'`' => template_end(src, at + 1, &mut braces)?,
            b'}' => match braces.pop() {
                Some(true) => template_end(src, at + 1, &mut braces)?,
                Some(false) => (at + 1, true),
                None => return Err(format!("Unmatched }} at line {}", line(src, at))),
            },
            b'/' if operand_next => (regex_end(src, at)?, false),
            b'{' => {
                braces.push(false);
                (at + 1, true)
            }
            b'(' => {
                let head = ["if", "for", "while", "with"].iter().any(|keyword| {
                    out.strip_suffix(keyword).is_some_and(|before| {
                        !before
                            .bytes()
                            .next_back()
                            .is_some_and(|byte| is_word(byte) || byte == b'.')
                    })
                });
                parens.push(head);
                (at + 1, true)
            }
            b')' => match parens.pop() {
                Some(head) => (at + 1, head),
                None => return Err(format!("Unmatched ) at line {}", line(src, at))),
            },
            b'+' | b'-' if bytes.get(at + 1) == Some(&byte) => (at + 2, false),
            b']' => (at + 1, false),
            _ if is_word(byte) => {
                let end = bytes[at..]
                    .iter()
                    .position(|&b| !is_word(b))
                    .map_or(src.len(), |len| at + len);
                // (A property is a name, whatever its spelling: `o.in / 2` divides.)
                (end, operand_follows(&src[at..end]) && !out.ends_with('.'))
            }
            _ => (at + 1, true),
        };
        if let Some(&last) = out.as_bytes().last() {
            let line = gap == Gap::Line && !b";,{([".contains(&last) && !b",;)]}".contains(&byte);
            if line {
                out.push('\n');
            } else if gap != Gap::None && (joins(last, byte) || (after_regex && is_word(byte))) {
                out.push(' ');
            }
        }
        out.push_str(&src[at..end]);
        after_regex = byte == b'/' && operand_next;
        operand_next = operand;
        gap = Gap::None;
        at = end;
    }
    Ok(out)
}

/// A stylesheet minified: whitespace around `{`, `}`, `;`, `,` and `>`, and after `:`, goes (never before a `:`,
/// as `a :hover` isn't `a:hover`); any other run of whitespace becomes one space, and a comment between two tokens
/// with no whitespace stays as `/**/` (`.a/**/.b` is `.a.b`, never `.a .b`).
pub(crate) fn css(src: &str) -> Result<String, String> {
    let bytes = src.as_bytes();
    let mut out = String::with_capacity(src.len());
    let mut at = 0;
    let (mut space, mut comment) = (false, false);
    // Whether the last token was punctuation that needs no space after it: true at the start.
    let mut after_punctuation = true;
    while let Some(&byte) = bytes.get(at) {
        let end = match byte {
            b' ' | b'\t' | b'\n' | b'\r' | 0x0c => {
                space = true;
                at += 1;
                continue;
            }
            b'/' if bytes.get(at + 1) == Some(&b'*') => {
                let end = src[at + 2..]
                    .find("*/")
                    .ok_or_else(|| unclosed("comment", src, at))?;
                comment = true;
                at += 2 + end + 2;
                continue;
            }
            b'"' | b'\'' => string_end(src, at)?,
            b'\\' => css_escape_end(src, at),
            // An unquoted `url(...)` holds no comment: what looks like one is part of the address.
            b'(' if at >= 3
                && bytes[at - 3..at].eq_ignore_ascii_case(b"url")
                && !src[at + 1..].trim_start().starts_with(['"', '\'']) =>
            {
                at + 1
                    + src[at..]
                        .find(')')
                        .ok_or_else(|| unclosed("url(", src, at))?
            }
            _ => at + src[at..].chars().next().map_or(1, char::len_utf8),
        };
        let punctuation = end == at + 1 && b"{};,>".contains(&byte);
        if !after_punctuation && !punctuation {
            if space {
                out.push(' ');
            } else if comment {
                out.push_str("/**/");
            }
        }
        out.push_str(&src[at..end]);
        after_punctuation = punctuation || byte == b':';
        (space, comment) = (false, false);
        at = end;
    }
    Ok(out)
}

/// A page with its inline scripts (classic or module) and styles minified, the rest as written.
pub(crate) fn html(src: &str) -> Result<String, String> {
    let mut out = String::with_capacity(src.len());
    // `out` holds `src` up to `copied`.
    let mut copied = 0;
    raw_texts(src, |name, kind, text| {
        let minify: Minify = match name {
            "script" if is_code(kind) => js,
            "style" => css,
            _ => return Ok(()),
        };
        out.push_str(&src[copied..text.start]);
        out.push_str(
            &minify(&src[text.clone()])
                .map_err(|e| format!("<{name}> at line {}: {e}", line(src, text.start)))?,
        );
        copied = text.end;
        Ok(())
    })?;
    out.push_str(&src[copied..]);
    Ok(out)
}

/// Each element of a page whose text is no markup (a script, a style, a `<textarea>`, `<title>`, `<iframe>`...), in
/// order: `visit` gets its name in lower case, its `type` and where its text is (`tags`).
pub(crate) fn raw_texts(
    src: &str,
    mut visit: impl FnMut(&str, Option<&str>, Range<usize>) -> Result<(), String>,
) -> Result<(), String> {
    tags(src, |name, attributes, text, _| match text {
        Some(text) => visit(name, attribute(attributes, "type"), text),
        None => Ok(()),
    })
}

/// Each start tag of a page, in order: `visit` gets its name in lower case, its attributes as written (one with no
/// value has `""`), where its text is for an element whose text is no markup (`raw_texts`), and where the tag starts. A tag's attribute
/// values, comments and such an element's text are never read as tags. An event handler in an attribute (`onclick`)
/// is an error: the site's policy runs a page's own scripts only (`website::policy`).
pub(crate) fn tags<'a>(
    src: &'a str,
    mut visit: impl FnMut(&str, &[(&'a str, &'a str)], Option<Range<usize>>, usize) -> Result<(), String>,
) -> Result<(), String> {
    // Tags are looked for from `from`.
    let mut from = 0;
    let mut attributes = Vec::new();
    while let Some(open) = src[from..].find('<').map(|found| from + found) {
        let rest = &src[open..];
        if rest.starts_with("<!--") {
            from = open
                + rest
                    .find("-->")
                    .ok_or_else(|| unclosed("<!--", src, open))?
                + 3;
            continue;
        }
        // (As a browser reads one: a letter opens a tag, whose name runs to whitespace, `/` or `>`.)
        if !rest[1..].starts_with(|first: char| first.is_ascii_alphabetic()) {
            from = open + 1;
            continue;
        }
        let name_len = rest[1..]
            .bytes()
            .take_while(|byte| !byte.is_ascii_whitespace() && !b"/>".contains(byte))
            .count();
        let name = rest[1..1 + name_len].to_ascii_lowercase();
        attributes.clear();
        let body = start_tag(src, open + 1 + name_len, &mut attributes)?;
        if !matches!(
            name.as_str(),
            "script" | "style" | "textarea" | "title" | "xmp" | "iframe" | "noembed" | "noframes"
        ) {
            visit(&name, &attributes, None, open)?;
            from = body;
            continue;
        }
        let end_tag = format!("</{name}");
        let close = body
            + src.as_bytes()[body..]
                .windows(end_tag.len())
                .position(|window| window.eq_ignore_ascii_case(end_tag.as_bytes()))
                .ok_or_else(|| unclosed(&name, src, open))?;
        visit(&name, &attributes, Some(body..close), open)?;
        from = close;
    }
    Ok(())
}

/// The value of a tag's attribute `name`: the first, as a browser reads a repeated one.
pub(crate) fn attribute<'a>(attributes: &[(&'a str, &'a str)], name: &str) -> Option<&'a str> {
    attributes
        .iter()
        .find(|(written, _)| written.eq_ignore_ascii_case(name))
        .map(|&(_, value)| value)
}

/// Where the start tag whose attributes begin at `at` ends, past its `>`, its `attributes` added.
fn start_tag<'a>(
    src: &'a str,
    mut at: usize,
    attributes: &mut Vec<(&'a str, &'a str)>,
) -> Result<usize, String> {
    let bytes = src.as_bytes();
    // Past the bytes from `at` that are `skipped`.
    let skip = |at: usize, skipped: fn(&u8) -> bool| {
        at + bytes[at..].iter().take_while(|byte| skipped(byte)).count()
    };
    loop {
        at = skip(at, |byte| byte.is_ascii_whitespace() || *byte == b'/');
        match bytes.get(at) {
            None => return Err(unclosed("tag", src, at)),
            Some(b'>') => return Ok(at + 1),
            Some(_) => {}
        }
        let name_end = skip(at + 1, |byte| {
            !byte.is_ascii_whitespace() && !b"=>/".contains(byte)
        });
        let name = &src[at..name_end];
        if name.len() > 2 && name.get(..2).is_some_and(|on| on.eq_ignore_ascii_case("on")) {
            return Err(format!(
                "An event handler in an attribute ({name}) at line {}: the site's policy runs only a page's own scripts, so add a listener in one",
                line(src, at)
            ));
        }
        at = skip(name_end, u8::is_ascii_whitespace);
        if bytes.get(at) != Some(&b'=') {
            attributes.push((name, ""));
            continue;
        }
        at = skip(at + 1, u8::is_ascii_whitespace);
        let value = match bytes.get(at) {
            Some(&quote @ (b'"' | b'\'')) => {
                let len = src[at + 1..]
                    .find(quote as char)
                    .ok_or_else(|| unclosed("attribute value", src, at))?;
                let value = &src[at + 1..at + 1 + len];
                at += len + 2;
                value
            }
            _ => {
                let end = skip(at, |byte| !byte.is_ascii_whitespace() && *byte != b'>');
                let value = &src[at..end];
                at = end;
                value
            }
        };
        attributes.push((name, value));
    }
}

/// Whether a script of `type` holds code (classic or module), not data (JSON, an import map) that keeps its text.
fn is_code(kind: Option<&str>) -> bool {
    kind.is_none_or(|kind| {
        let kind = kind.trim();
        kind.is_empty()
            || kind.eq_ignore_ascii_case("module")
            || kind.eq_ignore_ascii_case("text/javascript")
    })
}

/// What separates two tokens: nothing, spaces or comments on one line, or a line break.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Gap {
    None,
    Space,
    Line,
}

/// Whether an operand follows `word`, so a `/` after it starts a regular expression (`return /x/`).
fn operand_follows(word: &str) -> bool {
    matches!(
        word,
        "return"
            | "typeof"
            | "instanceof"
            | "in"
            | "of"
            | "new"
            | "delete"
            | "void"
            | "throw"
            | "case"
            | "do"
            | "else"
            | "yield"
            | "await"
            | "default"
    )
}

/// A byte of a name, a keyword or a number (any byte of a non-ASCII character, an escape's backslash).
fn is_word(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'$' | b'\\') || byte >= 0x80
}

/// Whether two tokens, `last` ending one and `next` starting the other, need a space between them to stay two:
/// two words, `+ +`, `- -`, `/ /` and `/ *` (a comment), `1 .x` (a fraction), `< !` and `- >` (HTML comments to a
/// classic script), and `< /` (`a < /script/` mustn't end an inline script).
fn joins(last: u8, next: u8) -> bool {
    (is_word(last) && is_word(next))
        || (last == next && matches!(last, b'+' | b'-' | b'/'))
        || matches!(
            (last, next),
            (b'/', b'*') | (b'<', b'!') | (b'-', b'>') | (b'<', b'/')
        )
        || (last.is_ascii_digit() && next == b'.')
}

/// Where the string opening at `at` ends, past its closing quote.
fn string_end(src: &str, at: usize) -> Result<usize, String> {
    let bytes = src.as_bytes();
    let mut end = at + 1;
    while let Some(&byte) = bytes.get(end) {
        end += 1;
        match byte {
            // (An escaped CRLF continues the line as one.)
            b'\\' if bytes[end..].starts_with(b"\r\n") => end += 2,
            b'\\' => end += 1,
            b'\n' | b'\r' => break,
            _ if byte == bytes[at] => return Ok(end),
            _ => {}
        }
    }
    Err(unclosed("string", src, at))
}

/// Where a CSS escape at `at` ends: up to six hex digits and the one whitespace that may end them (a CRLF counting
/// as one), else the one character escaped.
fn css_escape_end(src: &str, at: usize) -> usize {
    let bytes = src.as_bytes();
    let digits = bytes[at + 1..]
        .iter()
        .take(6)
        .take_while(|byte| byte.is_ascii_hexdigit())
        .count();
    if digits == 0 {
        return at + 1 + src[at + 1..].chars().next().map_or(0, char::len_utf8);
    }
    let end = at + 1 + digits;
    match bytes.get(end..) {
        Some([b'\r', b'\n', ..]) => end + 2,
        Some([b' ' | b'\t' | b'\n' | b'\r' | 0x0c, ..]) => end + 1,
        _ => end,
    }
}

/// Where the text of a template from `at` ends: past its closing backtick (an operand ends), or past a `${` (one
/// begins), whose `}` the caller resumes it from.
fn template_end(src: &str, at: usize, braces: &mut Vec<bool>) -> Result<(usize, bool), String> {
    let bytes = src.as_bytes();
    let mut end = at;
    while let Some(&byte) = bytes.get(end) {
        end += 1;
        match byte {
            b'\\' => end += 1,
            b'`' => return Ok((end, false)),
            b'$' if bytes.get(end) == Some(&b'{') => {
                braces.push(true);
                return Ok((end + 1, true));
            }
            _ => {}
        }
    }
    Err(unclosed("template", src, at))
}

/// Where the regular expression opening at `at` ends, past its closing `/` (its flags follow as a word).
fn regex_end(src: &str, at: usize) -> Result<usize, String> {
    let bytes = src.as_bytes();
    let mut end = at + 1;
    let mut class = false;
    while let Some(&byte) = bytes.get(end) {
        end += 1;
        match byte {
            b'\\' => end += 1,
            b'\n' | b'\r' => break,
            b'[' => class = true,
            b']' => class = false,
            b'/' if !class => return Ok(end),
            _ => {}
        }
    }
    Err(unclosed(
        "regular expression (or a division read as one)",
        src,
        at,
    ))
}

fn unclosed(what: &str, src: &str, at: usize) -> String {
    format!("Unclosed {what} at line {}", line(src, at))
}

pub(crate) fn line(src: &str, at: usize) -> usize {
    1 + src[..at].bytes().filter(|&byte| byte == b'\n').count()
}
