"""Editor v2 element tree: conversion, rendering, JS/Python parity and validation (docs/editor-v2/spec.md)."""
import copy
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from build import slide_markup  # noqa: E402
from deck import migrate, validate  # noqa: E402
from theme import normalize_deck_theme, resolve_deck_theme  # noqa: E402
import tree  # noqa: E402

NODE = shutil.which("node")
# Attributes the legacy JS and Python renderers already set differently (not part of the tree).
LEGACY_ATTR_DIFFERENCES = ("data-field", "draggable", "decoding", "preload", "muted", "loop", "playsinline", "data-autoplay")


def real_deck():
    return validate(migrate(json.loads((ROOT / "slides.json").read_text())))


def js(payload):
    out = subprocess.run([NODE, str(ROOT / "tests" / "tree-outline.mjs"), json.dumps(payload)],
                         capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def js_eval(script, data=None):
    out = subprocess.run([NODE, "--input-type=module", "-e", script, json.dumps(data)], capture_output=True, text=True,
                         check=True, cwd=ROOT)
    return json.loads(out.stdout)


def _decls(value):
    parts, depth, cur = [], 0, ""
    for ch in value:
        depth += ch == "("
        depth -= ch == ")"
        if ch == ";" and depth == 0:
            parts.append(cur)
            cur = ""
        else:
            cur += ch
    parts.append(cur)
    return "; ".join(f"{k.strip()}: {re.sub(r'[ \t\n\r\f]+', ' ', v.strip())}"
                     for k, v in (d.split(":", 1) for d in parts if ":" in d))


def canon(markup, ignore=(), skip_diagrams=False):
    """Markup as a comparable string: attributes sorted and decoded, classes sorted, declarations kept in order,
    whitespace runs as one space (none at an element's edges or directly inside <section>), comments dropped."""

    def walk(node):
        if "comment" in node:
            return ""
        if "text" in node:
            return re.sub(r"[ \t\n\r\f]+", " ", tree.decode_entities(node["text"]))
        attrs = {}
        for k, v in tree.parse_attrs(node["attrs"]):
            if k in attrs or k in ignore:
                continue
            v = tree.decode_entities(v or "")
            if k == "class":
                v = " ".join(sorted(v.split()))
            elif k == "style":
                v = _decls(v)
            if v or k not in ("class", "style"):
                attrs[k] = v
        kids = [(c, walk(c)) for c in node["children"]]
        if skip_diagrams and "diagram-svg" in attrs.get("class", "").split():
            kids = []
        kids = [(c, s) for c, s in kids if s != ""]
        blank = lambda pair: "text" in pair[0] and not pair[1].strip()
        while kids and blank(kids[0]):
            kids.pop(0)
        while kids and blank(kids[-1]):
            kids.pop()
        if node["name"] == "section":
            kids = [k for k in kids if not blank(k)]
        attr_text = "".join(f' {k}="{attrs[k]}"' for k in sorted(attrs))
        return f"<{node['name']}{attr_text}>" + "".join(s for _, s in kids) + f"</{node['name']}>"

    return "".join(walk(c) for c in tree.parse_html(markup)["children"])


def section_content(markup):
    """A section's children, inside a bare <section> (the section's own attributes differ by design: JS applies
    custom-ground classes at render time, index.html at page load)."""
    return "<section>" + markup[markup.index(">") + 1:markup.rindex("</section>")] + "</section>"


def numbers(slides):
    out, n = {}, 0
    for s in slides:
        if s["kind"] == "divider":
            n += 1
            out[s["id"]] = n
    return out


SCENE = ('<div class="ft-slide" data-default-title-size="56" style="width: 1280px; height: 720px">\n'
         '<h2 data-id="hero-title" data-slot="title" style="font-size: var(--title-size, 56px)">T</h2>\n'
         '<p data-slot="sub">S</p><p data-slot="body-item" data-item-index="1">B</p>\n'
         '<figure class="card  lift" style="margin: 0"><img data-id="media:assets/x.png" src="assets/x.png" alt="A &amp; B">'
         '<figcaption><strong>Cap</strong> tion</figcaption></figure>\n'
         '<svg viewBox="0 0 10 10" stroke-opacity="0.5"><circle cx="5" cy="5" r="4"/></svg>'
         '<span aria-hidden="true" style="display:block;height:8px"></span>\n'
         '<div data-dc-group=""><span>one</span> <span>two</span></div>\n</div>')

FIXTURES = [
    {"id": "f-text", "kind": "text", "title": "A *title*", "sub": "Sub ✦ star", "body": "Para\n\n- One\n- Two",
     "notes": "", "animate": "seq", "boxes": {"title": {"x": 4, "w": 600}, "mark": {"y": -6, "scale": 1.2}}},
    {"id": "f-div", "kind": "divider", "title": "Section", "notes": "", "boxes": {"sub": {"y": 8}}},
    {"id": "f-two", "kind": "visual", "title": "Two", "notes": "", "layout": "two-up", "mediaSrc": "assets/a.png",
     "media2": "Second", "boxes": {"media2": {"scale": 0.8}}},
    {"id": "f-cards", "kind": "text", "title": "Cards", "notes": "", "layout": "cards", "body": "1. One — first\n2. Two: second"},
    {"id": "f-frame", "kind": "visual", "title": "Embed", "notes": "", "html": "<svg></svg>", "media": "Diagram"},
    {"id": "f-scene", "kind": "visual", "title": "Scene title", "sub": "Scene sub", "body": "- a\n- b\n- c",
     "notes": "", "layout": "media-bleed", "hideText": True, "html": SCENE, "boxes": {"title": {"y": -10}, "media": {"x": 4}}},
]

EVERY_STYLE = {
    "x": 10, "y": -5.5, "w": 320, "h": 200, "scale": 1.25, "rotate": -12.5, "position": "absolute", "left": 40,
    "top": 60, "z": 3, "alignSelf": "center", "grow": 1, "display": "flex", "direction": "row", "wrap": "wrap",
    "gap": 24, "rowGap": 8, "columnGap": 12, "align": "center", "justify": "space-between", "columns": 3,
    "padding": [8, 16, 8, 16], "font": "lyon", "fontSize": "heading", "fontWeight": 650, "lineHeight": 1.1,
    "tracking": -0.012, "textAlign": "center", "textWrap": "balance", "color": "a1/60", "bulletSize": 80,
    "bulletColor": "a2", "bulletIndent": 1.5, "itemGap": 14, "background": "paper/90", "borderWidth": "hairline",
    "borderStyle": "dashed", "borderColor": "ink/20", "borderSides": "y", "radius": 10,
    "shadow": {"x": 0, "y": 14, "blur": 36, "spread": -14, "color": "fg/30"}, "fit": "cover", "focus": "top-left",
    "opacity": 85, "blur": 2, "blend": "multiply",
}


def styled_slide():
    """A tree slide whose nodes use every style key, on every node type."""
    s = copy.deepcopy(FIXTURES[0])
    s.pop("boxes")
    t = tree.derive_tree(s)
    t["nodes"][0]["style"] = {"gap": 32, "padding": 12}
    t["nodes"][0]["children"][0]["style"] = dict(EVERY_STYLE)
    t["nodes"][0]["children"][2]["style"] = {"bulletSize": 120, "bulletColor": "a3/50", "bulletIndent": 2, "itemGap": 20}
    # "g" holds an image (matched by src), so its data-id must not render; "k" holds only text, so it keeps one.
    t["nodes"].append({"id": "k", "type": "frame", "attrs": {"data-id": "keep"}, "children": [
        {"id": "t2", "type": "text", "tag": "p", "text": "Kept"}]})
    t["nodes"].append({"id": "g", "type": "frame", "attrs": {"data-id": "grp"}, "style": {"display": "grid", "columns": 2, "shadow": "frame", "z": 2},
                       "children": [
                           {"id": "t1", "type": "text", "tag": "p", "text": "Literal **bold** ==accent==", "style": {"fontSize": 28}},
                           {"id": "i1", "type": "image", "src": "assets/x.png", "attrs": {"alt": "x"}, "style": {"radius": 999, "fit": "contain"}, "space": True},
                           {"id": "v1", "type": "svg", "attrs": {"viewbox": "0 0 4 4"}, "markup": "<rect width=\"4\" height=\"4\"/>", "style": {"rotate": 45}},
                       ]})
    t["mark"] = {"style": {"x": 12, "rotate": 15, "color": "a2", "opacity": 50}}
    s["layout"] = "split-right"
    s["mediaSrc"] = "assets/y.png"
    t["nodes"][1]["style"] = {"w": 500, "radius": 16, "shadow": "soft", "borderWidth": 2}
    s["tree"] = t
    return s


class HtmlTreeTests(unittest.TestCase):
    def test_round_trip_is_exact(self):
        cases = ["", "plain", "<p>a</p></div>stray", "<div><p>unclosed", "<!-- c --><img src='a'>x<br/>",
                 '<a title="x > y">t</a>', "< not a tag <3", SCENE]
        cases += [s["html"] for s in real_deck()["slides"] if s.get("html")]
        for html in cases:
            self.assertEqual(tree.serialize_html(tree.parse_html(html)), html)

    def test_structure_attrs_and_entities(self):
        root = tree.parse_html('<div class="a"><p>x</p></span><img src="i"></div>')
        div = root["children"][0]
        self.assertEqual([c.get("name", "#text") for c in div["children"]], ["p", "#text", "img"])
        self.assertEqual(tree.parse_attrs(' A="1" b=\'2\' c=3 d'), [("a", "1"), ("b", "2"), ("c", "3"), ("d", None)])
        self.assertEqual(tree.decode_entities("&amp;&lt;&#39;&#x41;&nbsp;&bogus;"), "&<'A &bogus;")

    @unittest.skipUnless(NODE, "node is not installed")
    def test_javascript_tokenizer_matches(self):
        cases = [SCENE, "<p>a</p></div>stray", "<!-- c --><img src='a'>x<br/>"] + [s["html"] for s in real_deck()["slides"] if s.get("html")]
        script = ("import { tokenize, parseAttrs, decodeEntities } from './js/html-tree.js';"
                  "const cases = JSON.parse(process.argv[1]);"
                  "console.log(JSON.stringify(cases.map((c) => tokenize(c).map((t) => [t.t, t.raw, t.name ?? null,"
                  " t.attrs === undefined ? null : parseAttrs(t.attrs).map(([k, v]) => [k, v === null ? null : decodeEntities(v)])]))));")
        expected = [[[t["t"], t["raw"], t.get("name"),
                      None if "attrs" not in t else [[k, None if v is None else tree.decode_entities(v)] for k, v in tree.parse_attrs(t["attrs"])]]
                     for t in tree.tokenize(c)] for c in cases]
        self.assertEqual(js_eval(script, cases), expected)


class VocabularyTests(unittest.TestCase):
    def test_colour_tokens(self):
        self.assertEqual(tree.colour_css("a1"), "var(--theme-a1)")
        self.assertEqual(tree.colour_css("a3/40"), "color-mix(in srgb, var(--theme-a3-fill, var(--theme-a3)) 40%, transparent)")
        self.assertEqual(tree.colour_css("fg/15"), "color-mix(in srgb, var(--slide-fg) 15%, transparent)")
        for bad in ("#fff", "a1/100", "a1/33", "red", "", None, "a4"):
            self.assertIsNone(tree.colour_css(bad))

    def test_node_css_emits_tokens_in_order(self):
        css = tree.node_css(EVERY_STYLE)
        self.assertEqual(css["classes"], ["has-box", "box-w", "box-z"])
        self.assertEqual(css["vars"], [("--box-x", "10px"), ("--box-y", "-5.5px"), ("--box-w", "320px"), ("--box-scale", "1.25")])
        decls = dict(css["decls"])
        self.assertEqual(decls["rotate"], "-12.5deg")
        self.assertEqual(decls["font-family"], "'Lyon Text', Georgia, serif")
        self.assertEqual(decls["font-size"], "var(--heading-content-size)")
        self.assertEqual(decls["border-width"], "0.5px 0")
        self.assertEqual(decls["border-style"], "dashed")
        self.assertEqual(decls["box-shadow"], "0px 14px 36px -14px color-mix(in srgb, var(--slide-fg) 30%, transparent)")
        self.assertEqual(decls["grid-template-columns"], "repeat(3, minmax(0, 1fr))")
        self.assertEqual(decls["--slide-bullet-size"], "0.8em")
        self.assertEqual(decls["--list-gap"], "14px")
        self.assertEqual(decls["opacity"], "0.85")
        self.assertEqual(decls["object-position"], "left top")
        self.assertEqual([k for k, _ in css["decls"]][:3], ["height", "rotate", "position"])
        media = tree.node_css({"radius": 10, "fit": "cover", "x": 2}, media=True)
        self.assertEqual(media["inner"], [("border-radius", "10px"), ("object-fit", "cover")])
        self.assertEqual(media["decls"], [])
        self.assertEqual(tree.node_css({"bogus": 1, "x": "10", "color": "#fff"}), {"classes": [], "vars": [], "decls": [], "inner": []})

    @unittest.skipUnless(NODE, "node is not installed")
    def test_javascript_vocabulary_and_css_match(self):
        styles = [EVERY_STYLE, {"borderColor": "a1", "borderStyle": "dotted"}, {"shadow": "lifted", "padding": 4},
                  {"fontSize": 72, "fontWeight": 300, "display": "none"}, {"x": 0.05, "scale": 0.255}, {"bogus": 2}]
        script = ("import * as t from './js/tree.js'; const styles = JSON.parse(process.argv[1]);"
                  "console.log(JSON.stringify({ props: t.STYLE_PROPS, tables: [t.COLOUR_BASES, t.COLOUR_ALPHAS, t.TYPE_SCALE,"
                  " t.TYPE_ROLES, t.WEIGHTS, t.SHADOW_PRESETS, t.TAGS, t.RESERVED_IDS, t.FONT_STACKS, t.SLOTS, t.ITEM_SLOTS],"
                  " css: styles.flatMap((s) => [t.nodeCss(s), t.nodeCss(s, { media: true })]) }));")
        out = js_eval(script, styles)
        self.assertEqual(out["props"], tree.STYLE_PROPS)
        self.assertEqual(list(out["props"]), list(tree.STYLE_PROPS))
        py_tables = [list(tree.COLOUR_BASES), list(tree.COLOUR_ALPHAS), list(tree.TYPE_SCALE), list(tree.TYPE_ROLES),
                     list(tree.WEIGHTS), list(tree.SHADOW_PRESETS), list(tree.TAGS), list(tree.RESERVED_IDS), tree.FONT_STACKS,
                     {k: list(v) for k, v in tree.SLOTS.items()}, list(tree.ITEM_SLOTS)]
        self.assertEqual(out["tables"], py_tables)
        py_css = [c for s in styles for c in (tree.node_css(s), tree.node_css(s, media=True))]
        as_lists = lambda c: {k: [list(p) if isinstance(p, tuple) else p for p in v] for k, v in c.items()}
        self.assertEqual(out["css"], [as_lists(c) for c in py_css])


class ConversionTests(unittest.TestCase):
    def test_layout_slides_derive_bound_nodes(self):
        t = tree.derive_tree(FIXTURES[0])
        self.assertEqual([n["id"] for n in t["nodes"]], ["copy", "media"])
        copy_node = t["nodes"][0]
        self.assertEqual([(n["id"], n["slot"], n.get("morph")) for n in copy_node["children"]],
                         [("title", "title", True), ("sub", "sub", True), ("body", "body", True)])
        self.assertEqual(copy_node["children"][0]["style"], {"x": 4, "w": 600})
        self.assertEqual(t["mark"], {"style": {"y": -6, "scale": 1.2}})
        self.assertEqual([n["id"] for n in tree.derive_tree(FIXTURES[1])["nodes"]], ["sub", "title"])
        pair = tree.derive_tree(FIXTURES[2])["nodes"][1]
        self.assertEqual((pair["slot"], [c["id"] for c in pair["children"]]), ("pair", ["media", "media2"]))
        self.assertEqual(pair["children"][1]["style"], {"scale": 0.8})
        self.assertEqual(tree.derive_tree(FIXTURES[4])["nodes"][1], {"id": "media", "type": "embed", "slot": "html"})

    def test_scenes_parse_into_nodes(self):
        t = tree.derive_tree(FIXTURES[5])
        frame = t["nodes"][1]
        self.assertEqual((frame["class"], frame["style"]), ("custom-html ft-inline", {"x": 4}))
        scene = frame["children"][0]
        self.assertEqual((scene["id"], scene["class"], scene["attrs"]), ("div", "ft-slide", {"data-default-title-size": "56"}))
        kids = scene["children"]
        self.assertEqual([k["id"] for k in kids], ["hero-title", "sub-2", "body-item-1", "figure", "svg", "span", "div-2"])
        title = kids[0]
        self.assertEqual((title["type"], title["slot"], title["tag"], title["style"], title["attrs"]),
                         ("text", "title", "h2", {"y": -10}, {"data-id": "hero-title", "data-slot": "title"}))
        self.assertNotIn("space", kids[0])
        self.assertTrue(kids[1]["space"])
        self.assertNotIn("space", kids[2])
        self.assertEqual((kids[2]["item"], kids[2]["attrs"]["data-item-index"]), (1, "1"))
        figure = kids[3]
        self.assertEqual(figure["class"], "card lift")
        img, cap = figure["children"]
        self.assertEqual((img["type"], img["src"], img["attrs"]), ("image", "assets/x.png", {"data-id": "media:assets/x.png", "alt": "A & B"}))
        self.assertEqual((cap["type"], cap["html"]), ("text", "<strong>Cap</strong> tion"))
        self.assertEqual((kids[4]["type"], kids[4]["attrs"]["stroke-opacity"], kids[4]["markup"]), ("svg", "0.5", '<circle cx="5" cy="5" r="4"/>'))
        self.assertEqual([c["id"] for c in kids[6]["children"]], ["span-2", "span-3"])
        self.assertTrue(kids[6]["children"][1]["space"])

    def test_unsafe_html_becomes_an_embed(self):
        slide = {"id": "x", "kind": "visual", "title": "", "notes": "", "html": '<div class="ft-slide"><p onclick="x">a</p></div>'}
        self.assertEqual(tree.derive_tree(slide)["nodes"][1], {"id": "media", "type": "embed", "slot": "html"})

    def test_unconvertible_scenes_raise(self):
        for html in ('<div class="ft-slide"><a href="x">l</a></div>', '<div class="ft-slide"><p tabindex="0">a</p></div>',
                     '<div class="ft-slide"><p style="background: url(x.png)">a</p></div>',
                     '<div class="ft-slide"><canvas></canvas></div>'):
            slide = {"id": "x", "kind": "visual", "title": "", "notes": "", "html": html}
            with self.assertRaises(ValueError, msg=html):
                tree.derive_tree(slide)

    def test_materialize_folds_boxes_and_keeps_scene_source(self):
        s = copy.deepcopy(FIXTURES[5])
        t = tree.materialize(s)
        self.assertIs(s["tree"], t)
        self.assertNotIn("boxes", s)
        self.assertEqual(s["html"], SCENE)
        self.assertIs(tree.materialize(s), t)
        validate({"version": 2, "title": "T", "slides": [s]})

    def test_every_real_slide_converts_and_renders_as_before(self):
        deck = real_deck()
        normal = normalize_deck_theme(deck.get("theme"))
        resolved = resolve_deck_theme(normal) if normal else None
        nums = numbers(deck["slides"])
        for slide in deck["slides"] + copy.deepcopy(FIXTURES):
            with self.subTest(slide=slide["id"]):
                legacy = slide_markup(slide, nums.get(slide["id"]), resolved)
                converted = copy.deepcopy(slide)
                tree.materialize(converted)
                tree.validate_tree(converted, slide["id"])
                self.assertEqual(canon(slide_markup(converted, nums.get(slide["id"]), resolved)), canon(legacy))

    def test_render_without_trees_is_unchanged(self):
        deck = real_deck()
        for slide in [s for s in deck["slides"] if "tree" not in s][:5]:
            self.assertNotIn("data-node", slide_markup(slide, 1))


@unittest.skipUnless(NODE, "node is not installed")
class ParityTests(unittest.TestCase):
    """JS (tests/tree-outline.mjs, a small DOM) against Python, for the real deck and the fixtures."""

    @classmethod
    def setUpClass(cls):
        deck = real_deck()
        cls.theme = deck.get("theme")
        cls.slides = deck["slides"] + copy.deepcopy(FIXTURES) + [styled_slide()]
        normal = normalize_deck_theme(cls.theme)
        cls.resolved = resolve_deck_theme(normal) if normal else None
        cls.nums = numbers(cls.slides)

    def test_derived_trees_match(self):
        js_trees = js({"slides": [s for s in self.slides if "tree" not in s], "derive": True})
        py_trees = [tree.derive_tree(s) for s in self.slides if "tree" not in s]
        self.assertEqual(js_trees, py_trees)

    def test_javascript_conversion_renders_as_before(self):
        plain = [s for s in self.slides if "tree" not in s]
        legacy = js({"slides": plain, "mode": "legacy", "theme": self.theme})
        derived = js({"slides": plain, "mode": "tree", "theme": self.theme})
        for slide, a, b in zip(plain, legacy, derived):
            with self.subTest(slide=slide["id"]):
                self.assertEqual(canon(b), canon(a))

    def test_tree_renders_match_python(self):
        rendered = js({"slides": self.slides, "mode": "tree", "theme": self.theme})
        for slide, markup in zip(self.slides, rendered):
            with self.subTest(slide=slide["id"]):
                converted = copy.deepcopy(slide)
                tree.materialize(converted)
                py = slide_markup(converted, self.nums.get(slide["id"]), self.resolved)
                self.assertEqual(canon(section_content(markup), LEGACY_ATTR_DIFFERENCES, skip_diagrams=True),
                                 canon(section_content(py), LEGACY_ATTR_DIFFERENCES, skip_diagrams=True))

    def test_frames_over_matched_children_drop_their_data_id(self):
        rendered = js({"slides": [styled_slide()], "mode": "legacy", "theme": self.theme})[0]
        py = slide_markup(styled_slide(), None, self.resolved)
        for markup in (rendered, py):
            self.assertNotIn('data-id="grp"', markup)
            self.assertIn('data-id="keep"', markup)
        self.assertFalse(tree.carries_match_key({"id": "a", "type": "text", "text": "x"}))
        self.assertTrue(tree.carries_match_key({"id": "a", "type": "frame", "children": [
            {"id": "b", "type": "svg", "markup": '<g data-id="x"></g>'}]}))
        self.assertTrue(tree.carries_match_key({"id": "a", "type": "text", "slot": "title", "morph": True}))

    def test_canvas_addresses_every_node_alike(self):
        rendered = js({"slides": self.slides, "mode": "address", "theme": self.theme})
        for slide, markup in zip(self.slides, rendered):
            with self.subTest(slide=slide["id"]):
                converted = copy.deepcopy(slide)
                tree.materialize(converted)
                # The canvas leaves out speaker notes.
                py = re.sub(r'<aside class="notes">.*?</aside>', "", slide_markup(converted, self.nums.get(slide["id"]), self.resolved, address=True), flags=re.S)
                pick = lambda m: re.findall(r'data-node="([^"]+)" data-node-type="([^"]+)"', m)
                self.assertEqual(pick(markup), pick(py))
                self.assertEqual(canon(section_content(markup), LEGACY_ATTR_DIFFERENCES, skip_diagrams=True),
                                 canon(section_content(py), LEGACY_ATTR_DIFFERENCES, skip_diagrams=True))
        styled = rendered[-1]
        for node_id in ("copy", "title", "body", "media", "g", "t1", "i1", "v1", "mark"):
            self.assertIn(f'data-node="{node_id}"', styled)

    def test_styles_render_the_same_css(self):
        s = styled_slide()
        markup = js({"slides": [s], "mode": "legacy", "theme": self.theme})[0]
        py = slide_markup(s, None, self.resolved)
        self.assertEqual(canon(section_content(markup), LEGACY_ATTR_DIFFERENCES), canon(section_content(py), LEGACY_ATTR_DIFFERENCES))
        self.assertIn("rotate: -12.5deg", py)
        self.assertIn("--slide-bullet-size: 1.2em", py)
        self.assertIn('class="theme-mark', py)
        self.assertRegex(py, r'class="theme-mark[^"]* has-box" style="--box-x: 12px; rotate: 15deg; color: var\(--theme-a2\); opacity: 0\.5;"')
        self.assertRegex(py, r'<img src="assets/y\.png"[^>]* style="border-width: 2px; border-style: solid; border-color: color-mix')
        self.assertNotIn("data-node", py)


class ValidationTests(unittest.TestCase):
    def deck_with(self, mutate):
        s = styled_slide()
        mutate(s)
        return {"version": 2, "title": "T", "slides": [s]}

    def test_valid_trees_pass(self):
        validate(self.deck_with(lambda s: None))
        for slide in copy.deepcopy(real_deck()["slides"] + FIXTURES):
            tree.materialize(slide)
            validate({"version": 2, "title": "T", "slides": [slide]})

    def test_bad_trees_are_rejected_with_the_node(self):
        def node(s, i=0):
            return s["tree"]["nodes"][-1]["children"][i]

        cases = {
            "unknown field": lambda s: node(s).update(bogus=1),
            "without an id": lambda s: node(s).update(id="Bad Id"),
            "used twice": lambda s: node(s).update(id="title"),
            "used twice ": lambda s: node(s).update(id="mark"),
            "type must be": lambda s: node(s).update(type="widget"),
            "tag is not allowed": lambda s: node(s).update(tag="script"),
            "class must be": lambda s: node(s).update({"class": "a\"b"}),
            "attribute onclick": lambda s: node(s).update(attrs={"onclick": "x"}),
            "attribute href": lambda s: node(s, 2).update(attrs={"href": "x"}),
            "css must be": lambda s: node(s).update(css="background: url(x)"),
            "css must be ": lambda s: node(s).update(css="} body { color: red"),
            "unknown setting: bogus": lambda s: node(s).update(style={"bogus": 1}),
            "style color has an invalid value": lambda s: node(s).update(style={"color": "#ff0000"}),
            "style fontSize has an invalid value": lambda s: node(s).update(style={"fontSize": 23}),
            "style x has an invalid value": lambda s: node(s).update(style={"x": True}),
            "slot is not one": lambda s: node(s).update(type="text", slot="pair"),
            "item must be": lambda s: node(s).update(item=2),
            "exactly one of": lambda s: node(s).update(html="<b>x</b>"),
            "only images and videos have src": lambda s: node(s).update(src="a.png"),
            "relative path or an HTTP": lambda s: node(s, 1).update(src="javascript:alert(1)"),
            "html has something unsafe": lambda s: [node(s).pop("text"), node(s).update(html='<img onerror="x">')],
            "markup must be safe": lambda s: node(s, 2).update(markup="<script>x</script>"),
            "only frames have children": lambda s: node(s).update(children=[]),
            "space must be": lambda s: node(s).update(space=False),
            "morph is only": lambda s: node(s).update(morph=True),
            "boxes belong in the tree": lambda s: s.update(boxes={"title": {"x": 1}}),
            "tree mark must be": lambda s: s["tree"].update(mark={"x": 1}),
            "tree must be": lambda s: s["tree"].update(v=2),
            "needs a slot": lambda s: s["tree"]["nodes"][1].pop("slot"),
        }
        for message, mutate in cases.items():
            with self.subTest(message=message):
                with self.assertRaisesRegex(ValueError, re.escape(message.strip())):
                    validate(self.deck_with(mutate))
        try:
            validate(self.deck_with(lambda s: node(s).update(style={"bogus": 1})))
        except ValueError as err:
            self.assertIn("Slide 1 node t1", str(err))


if __name__ == "__main__":
    unittest.main()
