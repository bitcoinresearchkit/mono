# /// script
# requires-python = ">=3.12"
# dependencies = ["fonttools>=4.55", "brotli>=1.1"]
# ///
"""Metric-matched local fallbacks for every web face the pages declare, written to scripts/fallback-fonts.json.

Run it when a font file or a page's @font-face rules change (bun scripts/home.mjs fails, naming this script, while a
page declares a face the table doesn't hold as it is):

    uv run scripts/fallback-fonts.py

Each face (a font file with the weights, stretches and style an @font-face gives it) gets bands across those: the
closest local face (macOS and iOS ship the same ones) at every fifty of weight, and every 12.5% of stretch on a width
axis, sized to take the web face's room. (Every hundred left Archivo's heavy digits, which widen fast, 5% narrow at 750,
enough to rewrap a line beside them on Bottoms.) home.mjs writes them into each page as "<family> Fallback" faces, where they
hold the text while the web fonts load. With them go the characters each family's files draw on a page: where a stack
passes on from a family's fallback to another web font, the fallback claims only those, so what the family lacks
falls to that font once it loads.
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
# Neighbouring bands whose sizes are this close share one face.
SAME = 0.005
# A glyph whose advance, at a band, misses the fallback's (sized to the rest) by more than this, in ems, takes a face of
# its own there, sized to it: one glyph that far off moves a line's end by itself, as Times' "%" (0.28 em wide) did
# under Literata 650. (Faces site-wide, from 148 without: 166 at 0.2, 219 at 0.15, 472 at 0.1, where capitals split off.)
APART = 0.2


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
        # The weights it draws: what a face that declares none is given.
        wght, own = self.axes.get("wght"), font["OS/2"].usWeightClass
        self.weights = (wght.minValue, wght.maxValue) if wght else (own, own)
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

    def size(self, advance, face, apart=()):
        chars = [c for c in self.sample if c in face["advance"] and c not in apart]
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


def points(low, high, axis, step):
    """Where a face is measured across a range it's given: every step of it on its axis, the browser clamping what's
    asked to the axis; one point, the axis's own, without one."""
    if not axis:
        return [None]
    lo, hi = max(low, axis.minValue), min(high, axis.maxValue)
    if lo >= hi:
        return [min(max(low, axis.minValue), axis.maxValue)]
    return sorted({lo, hi, *(v for v in [math.ceil(lo / step) * step + i * step for i in range(int((hi - lo) / step) + 1)] if lo <= v <= hi)})


def near(a, b):
    return a == b or bool(a and b and abs(a / b - 1) < SAME)


def merged(rows):
    """Neighbouring weights of one stretch and local face, their sizes (and each glyph face's) within SAME of the first's, as one."""
    out = []
    for row in rows:
        last = out[-1] if out else None
        if last and (last["stretch"], last["local"]) == (row["stretch"], row["local"]) and near(row["size"], last["size"]) and last["glyphs"].keys() == row["glyphs"].keys() and all(near(size, last["glyphs"][r]) for r, size in row["glyphs"].items()):
            last["weight"] = [last["weight"][0], row["weight"][1]]
        else:
            out.append(dict(row))
    return out


def unicode_range(chars):
    """Characters as unicode-range spans."""
    codes, spans = sorted(map(ord, chars)), []
    for code in codes:
        if spans and spans[-1][1] == code - 1:
            spans[-1][1] = code
        else:
            spans.append([code, code])
    return ", ".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in spans)


def face_bands(font, weight, stretch):
    """A face's fallback bands across the weights and stretches it's given, each with its glyph faces: unicode-range →
    size, for the tabular digits and for each set of glyphs APART from the rest whose sizes go together."""
    if not font.family:
        return []  # (a subset for other scripts, Inter's rest: its text falls back as the system draws it)
    rows = []
    for s, s_lo, s_hi in bands(points(*stretch, font.axes.get("wdth"), 12.5), *stretch):
        for w, w_lo, w_hi in bands(points(*weight, font.axes.get("wght"), 50), *weight):
            advance, digit = font.at(w or 400, s or 100)
            face = closest(font.family, font.weight(w or 400), font.italic)
            ratio = {c: advance[c] / local for c, local in face["advance"].items() if c in advance}
            size = font.size(advance, face)[0]
            groups = []
            for c in sorted((c for c, local in face["advance"].items() if c in advance and abs(advance[c] - size * local) > APART), key=ratio.get):
                if groups and near(ratio[c], ratio[groups[-1][0]]):
                    groups[-1] += c
                else:
                    groups.append(c)
            glyphs = {unicode_range(g): sum(advance[c] for c in g) / sum(face["advance"][c] for c in g) for g in groups}
            # (Digits by their tabular width, the same for each.)
            if len(digit) == len(DIGITS):
                glyphs[unicode_range(DIGITS)] = sum(digit.values()) / sum(face["advance"][d] for d in DIGITS)
            rows.append({"weight": [w_lo, w_hi], "stretch": [s_lo, s_hi] if stretch != (100, 100) else None, "local": face["local"],
                         "size": font.size(advance, face, "".join(groups))[0], "glyphs": glyphs})
    # (Digits take a face of their own only where they sit apart from the letters' size: not in a monospace face.)
    digits = unicode_range(DIGITS)
    if all(digits not in r["glyphs"] or near(r["glyphs"][digits], r["size"]) for r in rows):
        for r in rows:
            r["glyphs"].pop(digits, None)
    rounded = lambda v: {k: rounded(x) for k, x in v.items()} if isinstance(v, dict) else round(v, 5) if isinstance(v, float) else v
    return [{k: rounded(v) for k, v in row.items() if v} for row in merged(rows)]


# (A tag's attributes as home.mjs reads them: any order, quoted either way or not at all.)
ATTRIBUTE = re.compile(r"""([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))""")


def stylesheets(page):
    """A page's own stylesheets' text: its faces and rules are its own."""
    for tag in re.findall(r"<link\b([^>]*)>", page, re.I):
        attrs = {m[0].lower(): m[1] or m[2] or m[3] for m in ATTRIBUTE.findall(tag)}
        if attrs.get("rel") == "stylesheet" and attrs.get("href", "").startswith("/"):
            yield (SITE / attrs["href"].split("?")[0].lstrip("/")).read_text()


def key(file, rule, weights):
    """A declared face's key, as home.mjs makes it: file, weights (the file's own where none are declared), stretches, style."""
    value = lambda prop, default: (m[1].strip() if (m := re.search(rf"{prop}:\s*([^;]+);", rule)) else default)
    weight = [float(n) for n in re.findall(r"[\d.]+", value("font-weight", "").replace("normal", "400").replace("bold", "700"))] or weights
    stretch = [float(n) for n in re.findall(r"[\d.]+", value("font-stretch", "100%").replace("normal", "100%"))]
    weight, stretch = (weight[0], weight[-1]), (stretch[0], stretch[-1])
    return f"{file} {weight[0]:g} {weight[1]:g} {stretch[0]:g} {stretch[1]:g} {value('font-style', 'normal')}", weight, stretch


def cover(font, files):
    """The characters a face's local face may hold for its family once the web fonts load: those the family's files
    draw, as unicode-range spans over the local face's characters (gaps it lacks bridged)."""
    local, own = set().union(*(f["chars"] for f in LOCAL[font.family])), set().union(*(set(f.cmap) for f in files))
    spans, start = [], None
    for c in sorted(local) + [None]:
        if c is not None and c in own:
            start, end = (c if start is None else start), c
        elif start is not None:
            spans.append(f"U+{start:X}" if start == end else f"U+{start:X}-{end:X}")
            start = None
    return ", ".join(spans)


def main():
    # (The pages home.mjs writes: the front page, the 404 and every page git knows; a new one once it's added.)
    known = subprocess.run(["git", "ls-files", "*/index.html"], cwd=SITE, capture_output=True, text=True, check=True).stdout.split()
    pages = [page for page in dict.fromkeys(["index.html", "404.html", *known]) if (SITE / page).exists()]
    web, table, families = {}, {"fonts": {}, "faces": {}, "cover": {}}, []
    for page in pages:
        own, family = (SITE / page).read_text(), {}
        for text in [own, *stylesheets(own)]:
            for rule in re.findall(r"@font-face\s*{([^}]*)}", text):
                if not (src := re.search(r"url\(\"?/([^\")]+\.woff2)", rule)):
                    continue
                file = src[1]
                if not (SITE / file).exists():
                    raise SystemExit(f"{page}: loads /{file}, no such file")
                if file not in web:
                    web[file] = Web(SITE / file)
                    table["fonts"][file] = {"sha256": hashlib.sha256((SITE / file).read_bytes()).hexdigest(), "weights": web[file].weights}
                name, weight, stretch = key(file, rule, web[file].weights)
                if name not in table["faces"]:
                    table["faces"][name] = {"vertical": [round(v, 5) for v in web[file].vertical], "bands": face_bands(web[file], weight, stretch)}
                family.setdefault(re.search(r"font-family:\s*[\"']?([^\"';]+)", rule)[1], set()).add(file)
        families += family.values()
    # (Keyed by a face's file among its family's files on a page, as home.mjs looks it up.)
    for files in families:
        for file in sorted(files):
            if web[file].family:
                table["cover"][f"{file} in {' '.join(sorted(files))}"] = cover(web[file], [web[f] for f in files])
    for name, face in sorted(table["faces"].items()):
        font = web[name.split(" ")[0]]
        print(f"{name}: {len(face['bands'])} bands → {font.family or 'none (no Latin)'}")
    for file, font in sorted(web.items()):
        if font.spreads:
            print(f"  {file} spread: {', '.join(f'{f} {v:.1%}' for f, v in sorted(font.spreads.items(), key=lambda kv: kv[1]))}")
    OUT.write_text(json.dumps(table, indent=1, ensure_ascii=False) + "\n")
    print(f"written {OUT.relative_to(REPO)}")


main()
