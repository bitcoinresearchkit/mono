# /// script
# requires-python = ">=3.12"
# dependencies = ["fonttools>=4.55", "brotli>=1.1"]
# ///
"""Metric-matched local fallbacks for the web fonts every page loads, written to scripts/fallback-fonts.json.

Run it when a font file, a page's @font-face rules, or the weights and stretches a page sets change (bun
scripts/home.mjs fails, naming this script, while a page loads a font file the table doesn't hold for it as it is):

    uv run scripts/fallback-fonts.py

For each page, each web face it declares gets "<family> Fallback" faces with the same descriptors: the closest local
face (macOS and iOS ship the same ones) at each weight and stretch the page sets, sized to take the web face's room.
home.mjs writes them into the page, where they hold the text while the web fonts load.
"""

import hashlib, json, math, re, subprocess
from pathlib import Path
from fontTools.ttLib import TTCollection, TTFont

REPO = Path(__file__).resolve().parent.parent
SITE, OUT = REPO / "website", REPO / "scripts" / "fallback-fonts.json"

# The method of capsize's createFontStack (packages/core/src/createFontStack.ts) and Next.js's next/font
# (packages/font/src/local/get-fallback-metrics-from-font-file.ts): size-adjust is the face's average advance over a
# weighted Latin sample ÷ the fallback's, the vertical metrics hhea's ÷ (UPM × size-adjust). The sample is capsize's
# English letter frequencies (@capsizecss/unpack 4.0.1, weightings.ts) without its digits: every page sets
# tabular-nums, so digits take faces of their own, sized to the face's tabular digit.
SAMPLE = {" ": .154, "e": .0922, "t": .0672, "a": .0668, "i": .0588, "n": .0578, "o": .0571, "r": .0526, "s": .0469, "h": .0351, "l": .0304, "d": .0298, "c": .0232, "u": .0207, "m": .0181, "f": .017, "p": .0163, "g": .0155, "y": .0123, "b": .0114, "w": .011, ",": .0083, ".": .0079, "v": .0076, "k": .0046, "T": .0041, "S": .0041, "A": .004, "|": .0038, "C": .0031, "M": .0025, "x": .0025, "P": .0023, "I": .0022, "[": .0021, "B": .002, "-": .0018, "U": .0016, "R": .0015, "F": .0015, "N": .0014, "'": .0014, "H": .0013, "D": .0013, '"': .0012, "L": .0012, "W": .0012, "z": .0011, "G": .0011, "E": .0011, "(": .001, ")": .001, "j": 9e-4, "J": 9e-4, "O": 9e-4, "q": 8e-4, ":": 8e-4, "]": 7e-4, "K": 7e-4, "=": 7e-4, "V": 5e-4, "Y": 3e-4, "$": 2e-4, "Z": 2e-4, "Q": 1e-4, "X": 1e-4, "á": 1e-4, "é": 1e-4, "/": 1e-4, "%": 1e-4, ";": 1e-4}
DIGITS = "0123456789"

# The local families a face may take, all on macOS, iOS and Windows but Menlo (macOS and iOS). A monospace face takes
# Menlo; any other the one whose advances, scaled, sit closest to its own over the sample, among those whose digits are
# all one width when its own are, so a number keeps its width.
MONO, PROPORTIONAL = "Menlo", ["Arial", "Times New Roman", "Georgia", "Verdana", "Trebuchet MS"]
SYSTEM = [Path("/System/Library/Fonts"), Path("/System/Library/Fonts/Supplemental")]
# Neighbouring weights whose sizes are this close share one face.
SAME = 0.003


def name(font, ids):
    return next((n for i in ids if (n := font["name"].getDebugName(i))), None)


def is_italic(font):
    return bool(font["OS/2"].fsSelection & 1)


def local_faces():
    """Family → its faces on this Mac: weight, italic, local() names, characters, advances by character in ems."""
    wanted, found = {MONO, *PROPORTIONAL}, {}
    for folder in SYSTEM:
        for path in sorted(folder.glob("*.tt[fc]")):
            for font in TTCollection(path).fonts if path.suffix == ".ttc" else [TTFont(path)]:
                if (family := name(font, [16, 1])) not in wanted:
                    continue
                cmap, hmtx = font.getBestCmap(), font["hmtx"].metrics
                found.setdefault(family, []).append({
                    "weight": font["OS/2"].usWeightClass, "italic": is_italic(font),
                    # (Chromium matches local() by PostScript or full name only, never by family.)
                    "local": list(dict.fromkeys([name(font, [6]), name(font, [4])])), "chars": set(cmap),
                    "advance": {c: hmtx[cmap[ord(c)]][0] / font["head"].unitsPerEm for c in [*SAMPLE, *DIGITS] if ord(c) in cmap},
                })
    if missing := sorted(wanted - found.keys()):
        raise SystemExit(f"no {', '.join(missing)} in {', '.join(map(str, SYSTEM))}: run this on a Mac")
    return found


LOCAL = local_faces()


def closest(family, weight, italic):
    """The local face nearest a weight, in the style asked (upright if the family has no italic)."""
    faces = LOCAL[family]
    styled = [f for f in faces if f["italic"] == italic] or [f for f in faces if not f["italic"]]
    return min(styled, key=lambda f: (abs(f["weight"] - weight), f["weight"]))


def equal(advance):
    return len({advance.get(d) for d in DIGITS}) == 1


class Web:
    """A web font file: its characters, vertical metrics, and advances at any point of its axes."""

    def __init__(self, path):
        self.font = font = TTFont(path)
        self.cmap, self.upm, hhea = font.getBestCmap(), font["head"].unitsPerEm, font["hhea"]
        self.sample = {c: w for c, w in SAMPLE.items() if ord(c) in self.cmap}
        self.axes = {a.axisTag: a for a in font["fvar"].axes} if "fvar" in font else {}
        self.italic, self.mono = is_italic(font), bool(font["post"].isFixedPitch)
        self.vertical = (hhea.ascent / self.upm, -hhea.descent / self.upm, hhea.lineGap / self.upm)
        self.tnum = {}
        gsub = font.get("GSUB")
        for record in gsub.table.FeatureList.FeatureRecord if gsub else []:
            if record.FeatureTag == "tnum":
                for index in record.Feature.LookupListIndex:
                    for sub in gsub.table.LookupList.Lookup[index].SubTable:
                        self.tnum.update(getattr(getattr(sub, "ExtSubTable", sub), "mapping", {}))
        self.spreads = {}
        self.family = self.pick()

    def clamp(self, tag, value):
        axis = self.axes.get(tag)
        return axis and min(max(value, axis.minValue), axis.maxValue)

    def weight(self, weight):
        return self.clamp("wght", weight) or self.font["OS/2"].usWeightClass

    def at(self, weight, stretch):
        """Advances in ems (the sample's, then the tabular digits') where the browser draws a weight and stretch asked of it."""
        location = {k: v for k, v in {"wght": self.clamp("wght", weight), "wdth": self.clamp("wdth", stretch)}.items() if v}
        glyphs = self.font.getGlyphSet(location=location) if location else self.font.getGlyphSet()
        width = lambda glyph: glyphs[glyph].width / self.upm
        return ({c: width(self.cmap[ord(c)]) for c in self.sample},
                {d: width(self.tnum.get(self.cmap[ord(d)], self.cmap[ord(d)])) for d in DIGITS if ord(d) in self.cmap})

    def size(self, advance, face):
        chars = [c for c in self.sample if c in face["advance"]]
        mean = lambda a: sum(self.sample[c] * a[c] for c in chars) / sum(self.sample[c] for c in chars)
        return mean(advance) / mean(face["advance"]), chars

    def pick(self):
        """The closest local family, judged at the font's default point by the weighted spread of the advance ratios."""
        if not self.sample:
            return None
        if self.mono:
            return MONO
        default = {t: a.defaultValue for t, a in self.axes.items()}
        advance, digits = self.at(default.get("wght", 400), default.get("wdth", 100))

        def spread(family):
            face = closest(family, self.weight(default.get("wght", 400)), self.italic)
            size, chars = self.size(advance, face)
            return math.sqrt(sum(self.sample[c] * (advance[c] / face["advance"][c] / size - 1) ** 2 for c in chars) / sum(self.sample[c] for c in chars))
        tabular = len(digits) == len(DIGITS) and equal(digits)
        candidates = [f for f in PROPORTIONAL if not tabular or all(equal(face["advance"]) for face in LOCAL[f])]
        self.spreads = {f: spread(f) for f in candidates}
        return min(candidates, key=self.spreads.get)


def bands(points, low, high):
    """Each point's range, from halfway to the point below to halfway to the one above, the ends open to low and high."""
    edges = [(a + b) / 2 for a, b in zip(points, points[1:])]
    return [(p, low if i == 0 else math.floor(edges[i - 1]) + 1, high if i == len(points) - 1 else math.floor(edges[i])) for i, p in enumerate(points)]


def ranges(chars, local):
    """Characters as a unicode-range, a span running on over what the local face lacks (no face of its draws those)."""
    spans, last = [], None
    for c in sorted(local):
        if c in chars:
            if spans and last in chars:
                spans[-1][1] = c
            else:
                spans.append([c, c])
        last = c
    return ", ".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in spans)


def span(lo, hi, unit=""):
    return f"{lo:g}{unit}" if lo == hi else f"{lo:g}{unit} {hi:g}{unit}"


def percent(x):
    return f"{x * 100:.2f}%"  # (Next.js's precision: 0.01% is 0.03 px of a 300 px line)


def merged(rows):
    """Neighbouring weights of one stretch and local face, their sizes within SAME of the first's, as one."""
    near = lambda a, b: a == b or (a and b and abs(a / b - 1) < SAME)
    out = []
    for row in rows:
        last = out[-1] if out else None
        if last and (last["stretch"], last["local"]) == (row["stretch"], row["local"]) and near(row["size"], last["size"]) and near(row["digits"], last["digits"]):
            last["weight"] = (last["weight"][0], row["weight"][1])
        else:
            out.append(dict(row))
    return out


def faces_for(family, weight, stretch, style, files, pairs, web):
    """A page's "<family> Fallback" rules for one of its web faces (one file, or several with the same descriptors)."""
    font = next((web[f] for f in files if web[f].family), None)
    if not font:
        return []  # (only subsets for other scripts, Inter's rest: their text falls back as the system draws it)
    # (The characters the fallback takes: what the web face has and the local one draws; no range when that's all the
    # local one has. A character the web face lacks goes on down the stack, as it does from the web face.)
    local = LOCAL[font.family][0]["chars"]
    chars = local & set().union(*(web[f].cmap for f in files))
    covered = None if chars == local else ranges(chars, local)
    # (Measured at each weight, and stretch on a width axis, the page's rules set, within the face's own ranges.)
    asked = {(min(max(s, stretch[0]), stretch[1]) if "wdth" in font.axes else None, min(max(w, weight[0]), weight[1])) for s, w in pairs}
    stretches = sorted({s for s, _ in asked if s is not None})
    rows = []
    for s, s_lo, s_hi in bands(stretches, *stretch) if stretches else [(None, None, None)]:
        for w, w_lo, w_hi in bands(sorted({w for t, w in asked if t == s}), *weight):
            advance, digit = font.at(w, 100 if s is None else s)
            face = closest(font.family, font.weight(w), font.italic)
            rows.append({"weight": (w_lo, w_hi), "stretch": s is not None and (s_lo, s_hi), "local": face["local"], "size": font.size(advance, face)[0],
                         "digits": len(digit) == len(DIGITS) and sum(digit.values()) / sum(face["advance"][d] for d in DIGITS)})
    # (Digits take a face of their own only where they sit apart from the letters' size, not in a monospace face; with
    # its letters' descriptors exactly, as a browser joins only faces described alike into one.)
    if all(not r["digits"] or abs(r["digits"] / r["size"] - 1) < SAME for r in rows):
        rows = [{**r, "digits": False} for r in rows]
    ascent, descent, gap = font.vertical
    rules = []
    for row in merged(rows):
        widths = row["stretch"] or (stretch if stretch != (100, 100) else None)
        for size, chars in [(row["size"], covered), *([(row["digits"], "U+30-39")] if row["digits"] else [])]:
            rules.append("\n".join([
                "@font-face {",
                f'  font-family: "{family} Fallback";',
                "  src: " + ", ".join(f'local("{n}")' for n in row["local"]) + ";",
                f"  font-weight: {span(*row['weight'])};",
                *([f"  font-stretch: {span(*widths, '%')};"] if widths else []),
                *([f"  font-style: {style};"] if style != "normal" else []),
                *([f"  unicode-range: {chars};"] if chars else []),
                f"  size-adjust: {percent(size)};",
                f"  ascent-override: {percent(ascent / size)};",
                f"  descent-override: {percent(descent / size)};",
                f"  line-gap-override: {percent(gap / size)};",
                "}",
            ]))
    return rules


def descriptor(rule, prop, default):
    m = re.search(rf"{prop}:\s*([^;]+);", rule)
    return (m[1].strip() if m else default).replace("normal", default).replace("bold", "700")


def number_range(text):
    a, b = (re.findall(r"[\d.]+", text) * 2)[:2]
    return float(a), float(b)


def main():
    pages = subprocess.run(["git", "ls-files", "*.html"], cwd=SITE, capture_output=True, text=True, check=True).stdout.split()
    web, table = {}, {"fonts": {}, "pages": {}}
    for page in pages:
        own = (SITE / page).read_text()
        # (A page's own stylesheets are part of it: their faces and rules count as its own.)
        texts = [own, *((SITE / href.split("?")[0]).read_text() for href in re.findall(r'<link\b[^>]*rel="stylesheet"[^>]*href="/([^"]+)"', own))]
        groups, pairs = {}, {(100.0, 400)}  # (text no rule weighs or stretches)
        for text in texts:
            text = re.sub(r"/\* fallback fonts \*/.*?/\* /fallback fonts \*/", "", text, flags=re.S)
            for rule in re.findall(r"@font-face\s*{([^}]*)}", text):
                if not (src := re.search(r"url\(\"?/([^\")]+\.woff2)", rule)):
                    continue
                file = src[1]
                if not (SITE / file).exists():
                    raise SystemExit(f"{page}: loads /{file}, no such file")
                if file not in web:
                    web[file] = Web(SITE / file)
                    table["fonts"][file] = hashlib.sha256((SITE / file).read_bytes()).hexdigest()
                key = (descriptor(rule, "font-family", "").strip("\"'"), number_range(descriptor(rule, "font-weight", "400")),
                       number_range(descriptor(rule, "font-stretch", "100%")), descriptor(rule, "font-style", "normal"))
                groups.setdefault(key, []).append(file)
            # (Each run of declarations between braces, nested rules' included, that sets a weight or a stretch; the one
            # it leaves unset counts as the default, though it may inherit another.)
            for run in re.split(r"[{}]", re.sub(r"@font-face\s*{[^}]*}", "", text)):
                weight = re.search(r"font-weight:\s*(\d+|bold|normal)\b", run) or re.search(r"\bfont:\s*(?:italic\s+)?(\d{3})\s", run)
                stretch = re.search(r"font-stretch:\s*([\d.]+)%", run)
                if weight or stretch:
                    pairs.add((float(stretch[1]) if stretch else 100.0, int({"bold": "700", "normal": "400"}.get(weight[1], weight[1])) if weight else 400))
        if not groups:
            continue
        rules = [rule for (family, weight, stretch, style), files in groups.items() for rule in faces_for(family, weight, stretch, style, files, pairs, web)]
        table["pages"][page] = {"loads": sorted({f for files in groups.values() for f in files}), "faces": rules}
        print(f"{page}: {len(rules)} faces, {sum(map(len, rules))} bytes")
    for file, font in sorted(web.items()):
        spreads = ", ".join(f"{f} {v:.1%}" for f, v in sorted(font.spreads.items(), key=lambda kv: kv[1]))
        print(f"  {file} → {font.family or 'none (no Latin)'}{f' (spread {spreads})' if spreads else ''}")
    OUT.write_text(json.dumps(table, indent=1, ensure_ascii=False) + "\n")
    print(f"written {OUT.relative_to(REPO)}")


main()
