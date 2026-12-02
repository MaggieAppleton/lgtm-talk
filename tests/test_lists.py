"""Editor v2 slice 6: lists. Detach text keeps a slide identical (JS and Python renders), and itemGap validates."""
import copy
import json
from pathlib import Path
import subprocess
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_tree import NODE, ROOT, LEGACY_ATTR_DIFFERENCES, canon, js, numbers, real_deck, section_content
from build import slide_markup
from deck import validate
from theme import normalize_deck_theme, resolve_deck_theme  # noqa: E402
import tree  # noqa: E402

LIST_FIXTURES = [
    {"id": "l-bullets", "kind": "text", "title": "Bullets", "notes": "", "body": "- One *em*\n- Two ==accent==\n- **Three** & <four>"},
    {"id": "l-mixed", "kind": "text", "title": "Mixed", "notes": "", "body": "Lead line\nsecond line\n\n- a\n- b\n\n1. first\n2. second"},
    {"id": "l-cards-num", "kind": "text", "title": "Cards", "notes": "", "layout": "cards", "body": "1. One — first\n2. **Two** second\n3. Three"},
    {"id": "l-cards", "kind": "text", "title": "Cards", "notes": "", "layout": "cards", "body": "- One: first\n- Two"},
    {"id": "l-anim", "kind": "text", "title": "Anim", "notes": "", "animate": "seq", "body": "- x\n- y",
     "boxes": {"body": {"x": 12, "w": 480}}, "style": {"bulletSize": 80}},
    {"id": "l-hidden", "kind": "visual", "title": "Hidden", "notes": "", "hideText": True, "animate": "seq",
     "mediaSrc": "assets/a.png", "body": "- hidden"},
]

DETACH_SCRIPT = """
const { materialize } = await import(process.cwd() + '/js/tree.js');
const { detachBody } = await import(process.cwd() + '/js/commands/detach-text.js');
const slides = JSON.parse(process.argv[1]);
console.log(JSON.stringify(slides.map((s) => {
  const c = structuredClone(s);
  materialize(c);
  return detachBody(c.tree, c) ? c : null;
})));
"""


def detach(slides):
    out = subprocess.run([NODE, "--input-type=module", "-e", DETACH_SCRIPT, json.dumps(slides)],
                         capture_output=True, text=True, check=True, cwd=ROOT)
    return json.loads(out.stdout)


def walk(nodes):
    for n in nodes:
        yield n
        yield from walk(n.get("children", []))


@unittest.skipUnless(NODE, "node is not installed")
class DetachTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        deck = real_deck()
        cls.theme = deck.get("theme")
        normal = normalize_deck_theme(cls.theme)
        cls.resolved = resolve_deck_theme(normal) if normal else None
        slides = deck["slides"] + copy.deepcopy(LIST_FIXTURES)
        cls.nums = numbers(slides)
        pairs = zip(slides, detach(slides))
        cls.pairs = [(s, d) for s, d in pairs if d is not None]

    def test_detaches_every_bound_body(self):
        ids = [s["id"] for s, _ in self.pairs]
        for f in LIST_FIXTURES:
            self.assertIn(f["id"], ids)
        self.assertGreater(len(ids), len(LIST_FIXTURES))
        for _, d in self.pairs:
            with self.subTest(slide=d["id"]):
                validate({"version": 2, "title": "T", "slides": [d]})
                nodes = list(walk(d["tree"]["nodes"]))
                self.assertFalse([n for n in nodes if n.get("slot") == "body" and "tag" not in n])
                body = next(n for n in nodes if n["id"] == "body")
                self.assertEqual((body["type"], body["class"]), ("frame", "body"))

    def test_keeps_style_and_magic_move_key(self):
        d = dict((s["id"], d) for s, d in self.pairs)
        anim = next(n for n in walk(d["l-anim"]["tree"]["nodes"]) if n["id"] == "body")
        self.assertEqual(anim["style"], {"x": 12, "w": 480})
        self.assertEqual(anim["attrs"]["data-id"], "seq:body")
        hidden = next(n for n in walk(d["l-hidden"]["tree"]["nodes"]) if n["id"] == "body")
        self.assertNotIn("data-id", hidden["attrs"])

    def test_python_render_is_unchanged(self):
        for slide, detached in self.pairs:
            with self.subTest(slide=slide["id"]):
                before = slide_markup(slide, self.nums.get(slide["id"]), self.resolved)
                after = slide_markup(detached, self.nums.get(slide["id"]), self.resolved)
                self.assertEqual(canon(after, ("data-field",)), canon(before, ("data-field",)))

    def test_javascript_render_is_unchanged(self):
        before = js({"slides": [s for s, _ in self.pairs], "mode": "legacy", "theme": self.theme})
        after = js({"slides": [d for _, d in self.pairs], "mode": "legacy", "theme": self.theme})
        for (slide, _), a, b in zip(self.pairs, before, after):
            with self.subTest(slide=slide["id"]):
                self.assertEqual(canon(b, ("data-field",)), canon(a, ("data-field",)))

    def test_detached_renders_match_python(self):
        rendered = js({"slides": [d for _, d in self.pairs], "mode": "address", "theme": self.theme})
        for (slide, detached), markup in zip(self.pairs, rendered):
            with self.subTest(slide=slide["id"]):
                py = slide_markup(detached, self.nums.get(slide["id"]), self.resolved, address=True)
                py = py[:py.find('<aside class="notes">')] + "</section>" if '<aside class="notes">' in py else py
                self.assertEqual(canon(section_content(markup), LEGACY_ATTR_DIFFERENCES, skip_diagrams=True),
                                 canon(section_content(py), LEGACY_ATTR_DIFFERENCES, skip_diagrams=True))


class ItemGapTests(unittest.TestCase):
    def test_item_gap_emits_list_gap(self):
        self.assertEqual(tree.node_css({"itemGap": 12.25})["decls"], [("--list-gap", "12.3px")])
        self.assertEqual(tree.style_of({"itemGap": 201, "bulletSize": 90}), {"bulletSize": 90})

    def test_deck_rejects_bad_item_gap(self):
        s = copy.deepcopy(LIST_FIXTURES[0])
        tree.materialize(s)
        s["tree"]["nodes"][0]["children"][1]["style"] = {"itemGap": -4}
        with self.assertRaises(ValueError):
            validate({"version": 2, "title": "T", "slides": [s]})
        s["tree"]["nodes"][0]["children"][1]["style"] = {"itemGap": 24}
        validate({"version": 2, "title": "T", "slides": [s]})


if __name__ == "__main__":
    unittest.main()
