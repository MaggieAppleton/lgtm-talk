import copy
from html.parser import HTMLParser
import http.client
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from deck import BODY_STYLE_RANGES, HEADING_STYLE_RANGES, SUB_STYLE_RANGES, ConflictError, DeckStore, migrate, validate
from build import (LAYOUTS, body_style_vars, box_vars, css_number, deck_type_vars, heading_style_vars,
                   hydrate_slotted_scene, inline_diagram, is_diagram_svg, is_inline_scene, is_slotted_scene,
                   layout_classes, layout_of, render, slide_markup, style_attrs,
                   style_classes, style_vars, sub_style_vars, text_hidden)
from server import SlideServer, asset_name, public_path
from theme import resolve_deck_theme


class DeckTests(unittest.TestCase):
    def setUp(self):
        self.original = [
            {"section": "First", "slides": [
                {"kind": "title", "title": "A talk", "notes": "Welcome"},
                {"kind": "text", "title": "An idea", "notes": "Details", "custom": 3},
            ]},
            {"section": "Second", "slides": [
                {"kind": "demo", "title": "A demo", "notes": "Play", "media": "Clip"},
            ]},
        ]
        self.deck = migrate(self.original)

    def test_migration_preserves_content_and_divider_positions(self):
        self.assertEqual([s["title"] for s in self.deck["slides"]],
                         ["A talk", "First", "An idea", "Second", "A demo"])
        self.assertEqual(self.deck["slides"][2]["custom"], 3)
        self.assertEqual(migrate(self.original), self.deck)
        self.assertEqual(migrate(self.deck), self.deck)

    def test_full_legacy_deck_has_44_slides_with_unique_stable_ids(self):
        # Keep this fixture independent of the live deck that the user edits.
        data = [{"section": f"Section {section}", "slides": [
            {"kind": "title" if section == index == 0 else "text",
             "title": f"Slide {section}-{index}", "notes": f"Notes {section}-{index}"}
            for index in range(count)
        ]} for section, count in enumerate([9, 8, 16, 7])]
        deck = migrate(data)
        self.assertEqual(len(deck["slides"]), 44)
        self.assertEqual(len({s["id"] for s in deck["slides"]}), 44)
        original = [slide for section in data for slide in section["slides"]]
        migrated = [slide for slide in deck["slides"] if slide["kind"] != "divider"]
        self.assertEqual([(s["title"], s["notes"]) for s in migrated],
                         [(s["title"], s["notes"]) for s in original])

    def test_invalid_decks_are_rejected(self):
        for modify in [
            lambda d: d["slides"].clear(),
            lambda d: d["slides"].append(copy.deepcopy(d["slides"][0])),
            lambda d: d["slides"][0].update(notes=123),
            lambda d: d["slides"][0].update(mediaSrc="javascript:alert(1)"),
            lambda d: d["slides"][0].update(kind="unknown"),
            lambda d: d["slides"][0].update(kind=[]),
        ]:
            with self.subTest(modify=modify):
                deck = copy.deepcopy(self.deck)
                modify(deck)
                with self.assertRaises(ValueError):
                    validate(deck)

    def test_save_reorders_html_and_prevents_stale_writes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "slides.json").write_text(json.dumps(self.deck))
            store = DeckStore(root)
            snapshot = store.read()
            changed = copy.deepcopy(snapshot["deck"])
            changed["slides"].reverse()
            result = store.save(changed, snapshot["revision"])
            self.assertNotEqual(result["revision"], snapshot["revision"])
            page = (root / "index.html").read_text()
            self.assertLess(page.index('>A demo</h2>'), page.index('>A talk</h1>'))
            with self.assertRaises(ConflictError):
                store.save(self.deck, snapshot["revision"])
            before = (root / "slides.json").read_bytes()
            invalid = copy.deepcopy(changed)
            invalid["slides"][0]["notes"] = None
            with self.assertRaises(ValueError):
                store.save(invalid, result["revision"])
            self.assertEqual((root / "slides.json").read_bytes(), before)

    def test_generated_presentation_shows_the_slide_alone(self):
        page = render(self.deck)
        for setting in ("margin:0,", "controls:false", "progress:false", "slideNumber:false", "embedded:false"):
            self.assertIn(setting, page)
        self.assertNotIn("notes-toggle", page)
        self.assertIn(".reveal .backgrounds{display:none;}", page)
        self.assertIn("plugins:[RevealNotes]", page)
        self.assertIn(".reveal.overview .slides{overflow:visible;}", page)
        self.assertIn("if(e.key!=='Escape')return;", page)

    def test_speaker_view_is_served(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "speaker.html").write_text("ok")
            self.assertEqual(public_path(root, "/speaker.html"), root.resolve() / "speaker.html")

    def test_render_escapes_text_and_sandboxes_custom_html(self):
        self.deck["slides"][0].update(title="<script>unsafe</script>",
                                      html='<script>alert(1)</script><svg></svg>')
        page = render(self.deck)
        self.assertIn("&lt;script&gt;unsafe&lt;/script&gt;", page)
        self.assertIn('sandbox=""', page)
        self.assertIn("srcdoc=", page)
        self.assertNotIn("<script>alert(1)</script>", page)

    def test_body_uses_shared_paragraph_and_bullet_structure(self):
        slide = self.deck["slides"][0]
        slide["body"] = "First <paragraph>\nSecond line\n\n- One\n* Two"
        markup = slide_markup(slide)
        self.assertIn('<div class="body" data-field="body" data-plain="false">', markup)
        self.assertIn('<p>First &lt;paragraph&gt;<br>Second line</p>', markup)
        self.assertIn('<ul><li>One</li><li>Two</li></ul>', markup)

    def test_heading_emphasis_preserves_breaks_and_escapes_html(self):
        slide = self.deck["slides"][0]
        slide["title"] = 'A *lighter <phrase>*\n& an unmatched * and **literal**'
        markup = slide_markup(slide)
        self.assertIn('<h1>A <span class="heading-em">lighter &lt;phrase&gt;</span>\n&amp; an unmatched * and **literal**</h1>', markup)
        self.assertNotIn('<phrase>', markup)

    def test_media_wrappers_types_and_custom_visual_precedence(self):
        slide = self.deck["slides"][0]
        slide.update(media="Description", mediaSrc="assets/demo.MP4?version=1")
        markup = slide_markup(slide)
        self.assertIn('class="media-frame video"', markup)
        self.assertIn('muted loop playsinline preload="auto" data-autoplay', markup)
        slide["mediaType"] = "image"
        self.assertIn('class="media-frame image"', slide_markup(slide))
        slide["html"] = '<style>svg {color: red;}</style><svg></svg>'
        markup = slide_markup(slide)
        self.assertIn('class="custom-html"', markup)
        self.assertIn('sandbox=""', markup)
        self.assertNotIn('class="media-frame', markup)
        self.assertNotIn('class="media visual"', markup)

    def test_background_and_divider_use_shared_styles_and_contrast(self):
        slide = self.deck["slides"][1]
        slide.pop("sub")
        slide.update(background="#ffffff", body="Not displayed", media="Not displayed")
        markup = slide_markup(slide, 3)
        # The old white default is a legacy value: the divider takes the section role's ground.
        self.assertIn('class="k-divider divider theme role-section mark-margin mark-shape-print on-dark"', markup)
        self.assertIn('<p class="num is-auto">3</p>', markup)
        self.assertIn('data-background-color="#673C34"', markup)
        self.assertNotIn('has-media', markup)
        self.assertNotIn('Not displayed', markup)
        page = render(self.deck)
        self.assertIn('href="css/slides.css"', page)
        self.assertIn('href="css/theme.css"', page)
        self.assertIn('fonts.googleapis.com/css2?family=Inter+Tight', page)
        self.assertIn('<script src="js/theme-data.js"></script>\n<script src="js/theme-runtime.js"></script>', page)
        self.assertIn("DeckThemeRuntime.applyCustom(section)", page)
        self.assertIn("DeckThemeRuntime.clearMarks(s)", page)
        self.assertNotIn("#0f3b3a", page.lower())

    def test_public_paths_block_traversal_hidden_and_external_symlinks(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "editor.html").write_text("editor")
            self.assertEqual(public_path(root, "/"), root.resolve() / "editor.html")
            for path in ["/.git/config", "/.lane/trees/foo", "/../secret", "/%2e%2e/secret", "/slides.json"]:
                self.assertIsNone(public_path(root, path))
            (root / "escape").symlink_to(root.parent)
            self.assertIsNone(public_path(root, "/escape/secret"))
            (root / "assets").mkdir()
            (root / "slides-link.json").write_text("private")
            (root / "assets" / "source.json").symlink_to(root / "slides-link.json")
            self.assertIsNone(public_path(root, "/assets/source.json"))

    def test_asset_name_does_not_accept_paths_or_active_documents(self):
        self.assertTrue(asset_name("../hello%20world.PNG").endswith(".png"))
        for name in ["evil.html", "script.js", "no-extension"]:
            with self.assertRaises(ValueError):
                asset_name(name)

    def test_failed_source_write_restores_generated_page(self):
        import deck as deck_module
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "slides.json"
            source.write_text(json.dumps(self.deck))
            output = root / "index.html"
            output.write_text("original page")
            store = DeckStore(root)
            snapshot = store.read()
            original_write = deck_module.atomic_write

            def fail_source(path, content):
                if Path(path).name == "slides.json":
                    raise OSError("disk full")
                original_write(path, content)

            with patch("deck.atomic_write", side_effect=fail_source):
                with self.assertRaises(OSError):
                    store.save(self.deck, snapshot["revision"])
            self.assertEqual(output.read_text(), "original page")
            self.assertEqual(store.read(), snapshot)


ROOT = Path(__file__).resolve().parents[1]
OUTLINE_KEEP = ["class", "data-slide-id", "data-theme-role", "data-background-slot", "data-title-font",
                "data-body-font", "data-plain", "data-cards", "data-auto-animate", "data-auto-animate-id",
                "data-auto-animate-easing", "data-auto-animate-duration", "data-id", "src", "alt", "title",
                "aria-label", "role", "sandbox", "srcdoc", "muted", "loop", "playsinline", "data-autoplay"]


STYLE_PROPS = re.compile(r"^--(slide-(title-size|sub-size|body-size|split|media-pad|media-bg)|box-(x|y|w|scale))$")
SLOT_COLOUR_PROPS = re.compile(r"^--slide-(small-mark|label)$")


def style_outline(value):
    """Inline declarations from slide.style and slide.boxes, in order, as render-outline.mjs prints them."""
    pairs = [part.split(":", 1) for part in (value or "").split(";") if ":" in part]
    return " ".join(
        f"{k.strip()}: {v.strip()};"
        for k, v in pairs
        if STYLE_PROPS.match(k.strip()) or (SLOT_COLOUR_PROPS.match(k.strip()) and v.strip().startswith("var(--theme-"))
    )


class Outline(HTMLParser):
    """The same outline tests/render-outline.mjs prints for renderSection(): tags, kept attributes, merged text.
    Theme decoration is skipped."""
    VOID = {"img", "br"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = ["root", {}, []]
        self.stack = [self.root]
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = (attrs.get("class") or "").split()
        if self.skip or "theme-decor" in classes or "inline-mark-svg" in classes:
            if tag not in self.VOID:
                self.skip += 1
            return
        node = [tag, {k: ("" if attrs[k] is None else attrs[k]) for k in OUTLINE_KEEP if k in attrs}, []]
        style = style_outline(attrs.get("style"))
        if style:
            node[1]["style"] = style
        self.stack[-1][2].append(node)
        if "ft-inline" in classes:
            self.skip += 1
        elif tag not in self.VOID:
            self.stack.append(node)

    def handle_endtag(self, tag):
        if self.skip:
            if tag not in self.VOID:
                self.skip -= 1
        elif tag not in self.VOID:
            self.stack.pop()

    def handle_data(self, data):
        if self.skip or not data.strip():
            return
        kids = self.stack[-1][2]
        if kids and isinstance(kids[-1], str):
            kids[-1] += data
        else:
            kids.append(data)


def outline(markup):
    parser = Outline()
    parser.feed(markup)
    return parser.root[2][0]


LAYOUT_SLIDES = [
    {"id": "slide-1-1", "kind": "title", "title": "LGTM *talk*",
     "sub": "Maggie Appleton ✦ GitHub Next ✦ LGTM Seattle 2026", "notes": "", "layout": "center"},
    {"id": "d", "kind": "divider", "title": "Section", "notes": "", "layout": "two-up", "hideText": True},
    {"id": "s", "kind": "text", "title": "Stacked", "sub": "Sub", "body": "Para\n\n- One\n- Two", "notes": "n"},
    {"id": "r", "kind": "visual", "title": "Split right", "notes": "", "layout": "split-right",
     "mediaSrc": "assets/a.png", "media": "Alt text"},
    {"id": "l", "kind": "demo", "title": "Split left", "notes": "", "layout": "split-left", "media": "A demo to come"},
    {"id": "c", "kind": "text", "title": "Centred\nstatement", "body": "Quiet line", "notes": "", "layout": "center"},
    {"id": "o", "kind": "visual", "title": "Kept for labels", "notes": "", "layout": "media-only",
     "mediaSrc": "assets/clip.mp4", "media": "A clip"},
    {"id": "b", "kind": "visual", "title": "Bleed", "notes": "", "layout": "media-bleed", "mediaSrc": "https://x.test/p.jpg"},
    {"id": "ov", "kind": "visual", "title": "Overlay", "sub": "Caption", "notes": "", "layout": "media-overlay",
     "mediaSrc": "assets/a.png", "media": "Full bleed backdrop"},
    {"id": "ovh", "kind": "visual", "title": "Hidden overlay", "notes": "", "layout": "media-overlay",
     "hideText": True, "mediaSrc": "assets/a.png"},
    {"id": "2", "kind": "visual", "title": "Two up", "notes": "", "layout": "two-up", "mediaSrc": "assets/a.png",
     "mediaSrc2": "assets/b.webm", "media2": "Second"},
    {"id": "2e", "kind": "demo", "title": "Two up, empty", "notes": "", "layout": "two-up", "hideText": True},
    {"id": "cg", "kind": "text", "title": "The tools", "notes": "", "layout": "cards",
     "body": "- Futures cone — map possible futures\n- Weak signals – spot <themes> & patterns\n- Next order: ask what happens — then what\n- Title only item"},
    {"id": "h", "kind": "visual", "title": "Hidden", "sub": "Gone", "notes": "", "hideText": True,
     "html": "<svg></svg>", "media": "Diagram"},
    {"id": "ft", "kind": "visual", "title": "Ported scene", "notes": "", "layout": "media-bleed", "hideText": True,
     "html": '<div class="ft-slide"><h2>Hello</h2><p class="fragment">World</p></div>'},
    {"id": "ba", "kind": "text", "title": "Accent body", "notes": "",
     "body": "We need to ==think like fortune tellers== right now."},
    {"id": "u", "kind": "text", "title": "Unknown layout", "notes": "", "layout": "nonsense"},
]


class LayoutTests(unittest.TestCase):
    def deck(self, **extra):
        return {"version": 2, "title": "T", "slides": copy.deepcopy(LAYOUT_SLIDES[:-1]), **extra}

    def test_heading_font_is_validated_and_marks_the_reveal_root(self):
        validate(self.deck())
        validate(self.deck(headingFont="allo"))
        self.assertNotIn("data-heading-font", render(self.deck(headingFont="allo")))
        self.assertIn('<div class="reveal" data-heading-font="lyon">', render(self.deck(headingFont="lyon")))
        self.assertIn('<div class="reveal" data-heading-font="family">', render(self.deck(headingFont="family")))
        for bad in ["Lyon", "Family", "serif", None, 1]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate(self.deck(headingFont=bad))

    def test_layout_hide_text_and_second_media_are_validated(self):
        for layout in LAYOUTS:
            deck = self.deck()
            deck["slides"][2]["layout"] = layout
            validate(deck)
        for field, value in [("layout", "grid"), ("layout", 3), ("hideText", "yes"), ("hideText", 1),
                             ("mediaSrc2", "javascript:alert(1)"), ("mediaSrc2", "//evil.test/a.png"),
                             ("mediaType2", "audio"), ("media2", 5)]:
            with self.subTest(field=field, value=value):
                deck = self.deck()
                deck["slides"][2][field] = value
                with self.assertRaises(ValueError):
                    validate(deck)

    def test_layout_classes_and_hidden_text(self):
        by_id = {s["id"]: s for s in LAYOUT_SLIDES}
        self.assertEqual(layout_classes(by_id["s"]), ["layout-stack"])
        self.assertEqual(layout_classes(by_id["d"]), [])
        self.assertEqual(layout_of(by_id["u"]), "stack")
        self.assertEqual(layout_classes(by_id["o"]), ["layout-media-only", "text-hidden", "has-media"])
        self.assertEqual(layout_classes(by_id["ov"]), ["layout-media-overlay", "has-media"])
        self.assertEqual(layout_classes(by_id["ovh"]), ["layout-media-overlay", "text-hidden", "has-media"])
        self.assertEqual(layout_classes(by_id["2e"]), ["layout-two-up", "text-hidden", "has-media"])
        self.assertTrue(text_hidden(by_id["b"]))
        self.assertFalse(text_hidden(by_id["ov"]))
        self.assertTrue(text_hidden(by_id["ovh"]))
        self.assertFalse(text_hidden(by_id["d"]))
        ov_markup = slide_markup(by_id["ov"])
        self.assertIn('<div class="slide-copy"><h2>Overlay</h2><p class="sub">Caption</p></div>', ov_markup)
        self.assertIn('<div class="media-frame image"><img src="assets/a.png" alt="Full bleed backdrop"', ov_markup)
        self.assertIn('<div class="slide-copy is-hidden"><h2>Hidden overlay</h2></div>', slide_markup(by_id["ovh"]))
        markup = slide_markup(by_id["h"])
        self.assertIn('<div class="slide-copy is-hidden"><h2>Hidden</h2><p class="sub">Gone</p></div>', markup)
        self.assertIn('class="custom-html"', markup)
        self.assertIn('title="Diagram"', markup)

    def test_cards_layout_splits_bullets_and_sets_data_cards(self):
        by_id = {s["id"]: s for s in LAYOUT_SLIDES}
        self.assertEqual(layout_classes(by_id["cg"]), ["layout-cards"])
        self.assertFalse(text_hidden(by_id["cg"]))
        markup = slide_markup(by_id["cg"])
        self.assertIn('<ul data-cards="4">', markup)
        self.assertIn('<li><span class="card-title">Futures cone</span><span class="card-desc">map possible futures</span></li>', markup)
        self.assertIn('<li><span class="card-title">Weak signals</span><span class="card-desc">spot &lt;themes&gt; &amp; patterns</span></li>', markup)
        self.assertIn('<li><span class="card-title">Next order</span><span class="card-desc">ask what happens — then what</span></li>', markup)
        self.assertIn('<li><span class="card-title">Title only item</span></li>', markup)
        # Non-cards slides keep plain <li> markup with no data-cards or card spans.
        stack_markup = slide_markup(by_id["s"])
        self.assertNotIn("data-cards", stack_markup)
        self.assertNotIn("card-title", stack_markup)

    def test_two_up_renders_both_slots_with_a_placeholder_for_the_missing_one(self):
        by_id = {s["id"]: s for s in LAYOUT_SLIDES}
        markup = slide_markup(by_id["2"])
        self.assertIn('<div class="media-pair"><div class="media-frame image"><img src="assets/a.png"', markup)
        self.assertIn('<video src="assets/b.webm" muted loop playsinline preload="auto" data-autoplay aria-label="Second" data-id="media:assets/b.webm">', markup)
        empty = slide_markup(by_id["2e"])
        self.assertEqual(empty.count('class="media demo is-empty"'), 2)
        self.assertIn('<span data-field="media2"></span>', empty)
        # Second media is only used by two-up.
        single = dict(by_id["r"], mediaSrc2="assets/b.png")
        self.assertNotIn("assets/b.png", slide_markup(single))

    def test_deck_theme_is_validated(self):
        good = [{}, {"preset": "pine"}, {"preset": "default"}, {"palette": {"paper": "#ABCDEF", "a3": "#abcdef"}},
                {"palettes": {"walnut": {"a2": "#87C3C4"}, "pine": {"paper": "#fbfaf7"}}},
                {"grounds": {"title": "a3", "content": "#112233"}},
                {"preset": "stone", "palette": {"ink": "#000000"}, "grounds": {"section": "paper"}},
                {"preset": "walnut", "palettes": {"walnut": {"a2": "#87C3C4"}}, "grounds": {"section": "paper"}},
                {"smallMark": "a3"}, {"smallMark": "match"}, {"smallMark": "paper"}, {"smallMark": "ink"},
                {"smallMark": "a1"}, {"smallMark": "a2"}]
        for theme in good:
            validate(self.deck(theme=theme))
        bad = [[], "pine", {"preset": "teal"}, {"preset": 3}, {"rhythm": "dark"}, {"palette": []},
               {"palette": {"paper": "red"}}, {"palette": {"paper": "#fff"}}, {"palette": {"a4": "#000000"}},
               {"palette": {"paper": "#12345G"}}, {"palettes": []}, {"palettes": {"teal": {"paper": "#112233"}}},
               {"palettes": {"pine": []}}, {"palettes": {"pine": {"a4": "#000000"}}},
               {"palettes": {"pine": {"a1": "red"}}}, {"palettes": {"pine": {"a1": "#fff"}}},
               {"grounds": {"title": "accent"}}, {"grounds": {"slide": "ink"}},
               {"grounds": {"content": "#abc"}}, {"grounds": {"content": None}}, {"grounds": "dark"},
               {"smallMark": "auto"}, {"smallMark": "a4"}, {"smallMark": "A3"}, {"smallMark": "#ffffff"},
               {"smallMark": None}, {"smallMark": 3}]
        for theme in bad:
            with self.subTest(theme=theme), self.assertRaises(ValueError):
                validate(self.deck(theme=theme))

    def test_no_deck_theme_adds_nothing_to_the_page(self):
        page = render(self.deck())
        self.assertIn('<html lang="en-GB">', page)
        self.assertNotIn("data-deck-theme", page)
        self.assertNotIn('id="deck-theme"', page)
        self.assertNotIn("applyDeckTheme", page)
        self.assertIn("for(const section of sections) DeckThemeRuntime.applyCustom(section);", page)
        # A theme that changes nothing renders the identical page (including saved edits on inactive presets).
        for theme in ({}, {"preset": "default"}, {"grounds": {"title": "ink"}}, {"smallMark": "a3"},
                      {"preset": "default", "palettes": {"walnut": {"a2": "#87C3C4"}}}):
            self.assertEqual(render(self.deck(theme=theme)), page)

    def test_deck_theme_recolours_the_generated_page(self):
        theme = {"preset": "pine", "palette": {"a2": "#c0ffee"}, "grounds": {"content": "ink", "section": "#123456"}}
        page = render(self.deck(theme=theme))
        self.assertIn('<html lang="en-GB" data-deck-theme="pine">', page)
        style = re.search(r'<style id="deck-theme">\n\[data-deck-theme\] \{ (.*?) \}\n</style>', page)
        self.assertIsNotNone(style)
        self.assertIn("--theme-paper: #ECE9DD; --theme-ink: #22271F;", style[1])
        self.assertIn("--theme-a2: #C0FFEE;", style[1])
        self.assertIn("--role-content-bg: #22271F; --role-content-fg: #ECE9DD;", style[1])
        self.assertIn("--role-section-bg: #123456;", style[1])
        self.assertIn('DeckThemeRuntime.applyDeckTheme(document.documentElement,'
                      '{"preset":"pine","palettes":{"pine":{"a2":"#C0FFEE"}},"grounds":{"section":"#123456","content":"ink"}});', page)
        self.assertNotIn("DeckThemeRuntime.applyCustom(section)", page)
        # Static grounds and contrast classes follow the scheme.
        self.assertIn('theme role-content mark-none mark-shape-asterisk on-dark" data-slide-id="s" data-theme-role="content"'
                      ' data-background-color="#22271F"', page)
        self.assertIn('theme role-title mark-margin mark-shape-sawtooth on-dark" data-slide-id="slide-1-1" data-theme-role="title"'
                      ' data-background-color="#22271F"', page)
        self.assertIn('theme role-section mark-margin mark-shape-asterisk on-dark" data-slide-id="d" data-theme-role="section"'
                      ' data-background-color="#123456"', page)
        self.assertIn('theme role-diagram mark-none mark-shape-sawtooth on-light" data-slide-id="r"', page)

    def test_deck_theme_grain_validation_and_static_export(self):
        valid = {
            "grain": {
                "light": {"amount": 55, "light": 0, "blend": "multiply", "tint": "ink", "scale": 100},
                "dark": {"amount": 30, "light": 11, "blend": "soft-light", "lightTint": "paper", "scale": 125},
            }
        }
        validate(self.deck(theme=valid))
        # Default-only grain produces byte-identical HTML to no deck.theme.
        baseline = render(self.deck())
        default_grain = {"grain": {"light": {"amount": 30, "light": 10.8, "blend": "soft-light", "tint": "a1", "lightTint": "paper", "scale": 100}}}
        self.assertEqual(render(self.deck(theme=default_grain)), baseline)
        # Customized grain emits [data-deck-theme] and per-tone grain custom properties in index.html.
        page = render(self.deck(theme=valid))
        self.assertIn('<html lang="en-GB" data-deck-theme="default">', page)
        self.assertIn("--grain-light-dark-opacity: 0.55;", page)
        self.assertIn("--grain-light-light-opacity: 0;", page)
        self.assertIn("--grain-light-blend: multiply;", page)
        self.assertIn("--grain-dark-light-opacity: 0.11;", page)
        self.assertIn("--grain-dark-scale: 213.3333px;", page)
        # Invalid grain shapes and bounds are rejected cleanly.
        for bad in (
            {"grain": "heavy"},
            {"grain": {"mid": {"amount": 40}}},
            {"grain": {"light": "multiply"}},
            {"grain": {"light": {"amount": 101}}},
            {"grain": {"light": {"amount": True}}},
            {"grain": {"light": {"light": -1}}},
            {"grain": {"dark": {"scale": 40}}},
            {"grain": {"dark": {"scale": 300}}},
            {"grain": {"light": {"blend": "overlay"}}},
            {"grain": {"light": {"tint": "#000000"}}},
            {"grain": {"dark": {"lightTint": "cream"}}},
            {"grain": {"light": {"unknown": 1}}},
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate(self.deck(theme=bad))

    def test_inline_scene_and_body_accent_security_and_parity(self):
        safe = '<div class="ft-slide"><h2>Title</h2><img src="assets/a.webp" alt=""></div>'
        self.assertTrue(is_inline_scene(safe))
        self.assertIn('<div class="custom-html ft-inline"><div class="ft-slide"><h2>Title</h2>', slide_markup({
            "id": "ft1", "kind": "visual", "title": "T", "notes": "", "layout": "media-bleed", "hideText": True, "html": safe
        }))
        unsafe_cases = [
            "<svg></svg>",
            '<div class="ft-slide"><script>alert(1)</script></div>',
            '<div class="ft-slide"><style>body{}</style></div>',
            '<div class="ft-slide"><img src="x" onerror="alert(1)"></div>',
            '<div class="ft-slide"><a href="javascript:alert(1)">x</a></div>',
            '<div class="ft-slide"><iframe src="https://x.test"></iframe></div>',
            '<div class="other">x</div>',
        ]
        for bad in unsafe_cases:
            with self.subTest(bad=bad):
                self.assertFalse(is_inline_scene(bad))
                m = slide_markup({"id": "bad", "kind": "visual", "title": "T", "notes": "", "html": bad})
                self.assertIn('<iframe sandbox=""', m)
                self.assertNotIn("ft-inline", m)
        accented = slide_markup({"id": "ba1", "kind": "text", "title": "T", "notes": "",
                                 "body": "Keep ==fortune <tellers>== crisp."})
        self.assertIn('<p>Keep <span class="body-accent">fortune &lt;tellers&gt;</span> crisp.</p>', accented)
        if shutil.which("node"):
            script = (
                "import { isInlineScene } from './js/slides.js';"
                "const cases = JSON.parse(process.argv[1]);"
                "console.log(JSON.stringify(cases.map((c) => isInlineScene(c))));"
            )
            cases = [safe, *unsafe_cases]
            out = subprocess.run(["node", "--input-type=module", "-e", script, json.dumps(cases)],
                                 capture_output=True, text=True, check=True, cwd=ROOT)
            self.assertEqual(json.loads(out.stdout), [is_inline_scene(c) for c in cases])

    def test_slotted_inline_scene_hydration_and_js_python_parity(self):
        template = (
            '<div class="ft-slide" data-default-title-size="60" data-default-sub-size="28" data-default-body-size="20">'
            '<h1 data-id="ft-h" data-slot="title">Fallback</h1>'
            '<p data-slot="sub">Fallback sub</p>'
            '<div class="grid">'
            '<div class="card" data-id="c0"><div data-slot="body-item" data-item-index="0">Old 0</div></div>'
            '<div class="card" data-id="c1"><p data-slot="body-item" data-item-index="1">Old 1</p></div>'
            '</div>'
            '</div>'
        )
        slide = {
            "id": "slotted-1",
            "kind": "visual",
            "layout": "media-bleed",
            "title": "Second & *third* ==order==",
            "sub": "Ripple <effects>",
            "body": "First **bold** item\n\nSecond line\n---\nSecond ==accent== & *italic*",
            "html": template,
            "style": {"titleSize": 64, "subSize": 30, "bodySize": 22, "titleFont": "lyon", "bodyFont": "family"},
            "notes": "",
        }
        self.assertTrue(is_slotted_scene(template))
        self.assertFalse(is_slotted_scene('<div class="ft-slide"><p>No slots</p></div>'))
        self.assertFalse(is_slotted_scene('<div class="ft-slide" data-slot="title"><script>alert(1)</script></div>'))

        hydrated = hydrate_slotted_scene(template, slide)
        self.assertIn('<h1 data-id="ft-h" data-slot="title">Second &amp; <span class="heading-em">third</span> <span class="body-accent">order</span></h1>', hydrated)
        self.assertIn('<p data-slot="sub">Ripple &lt;effects&gt;</p>', hydrated)
        self.assertIn('<div data-slot="body-item" data-item-index="0"><p>First <strong>bold</strong> item</p><p>Second line</p></div>', hydrated)
        self.assertIn('<p data-slot="body-item" data-item-index="1">Second <span class="body-accent">accent</span> &amp; <em>italic</em></p>', hydrated)

        markup = slide_markup(slide)
        self.assertIn("--slide-title-size: 64px; --slide-sub-size: 30px; --slide-body-size: 22px;", markup)
        self.assertIn('data-title-font="lyon" data-body-font="family"', markup)
        self.assertIn(hydrated, markup)

        # Dual-column title-item / sub-item / body-item parity with JS.
        dual_tpl = (
            '<div class="ft-slide">'
            '<h2 data-slot="title-item" data-item-index="0"></h2>'
            '<h2 data-slot="title-item" data-item-index="1"></h2>'
            '<p data-slot="sub-item" data-item-index="0"></p>'
            '<p data-slot="sub-item" data-item-index="1"></p>'
            '<div data-slot="body-item" data-item-index="0"></div>'
            '<div data-slot="body-item" data-item-index="1"></div>'
            '<span data-slot="body-item-title" data-item-index="1"></span>'
            '<p data-slot="body-item-desc" data-item-index="1"></p>'
            '</div>'
        )
        dual_slide = {
            "id": "slotted-2",
            "title": "Invert it / Split it",
            "sub": "Turn it upside down | Separate into parts",
            "body": "1. One **idea**\n2. **Two** \u2014 More ==ideas==",
        }
        dual = hydrate_slotted_scene(dual_tpl, dual_slide)
        self.assertIn('<span data-slot="body-item-title" data-item-index="1">Two</span>', dual)
        self.assertIn('<p data-slot="body-item-desc" data-item-index="1">More <span class="body-accent">ideas</span></p>', dual)
        if shutil.which("node"):
            script = (
                "import { isSlottedScene, hydrateSlottedScene } from './js/slides.js';"
                "const [tpl1, s1, tpl2, s2] = JSON.parse(process.argv[1]);"
                "console.log(JSON.stringify([isSlottedScene(tpl1), hydrateSlottedScene(tpl1, s1), hydrateSlottedScene(tpl2, s2)]));"
            )
            out = subprocess.run(
                ["node", "--input-type=module", "-e", script, json.dumps([template, slide, dual_tpl, dual_slide])],
                capture_output=True, text=True, check=True, cwd=ROOT,
            )
            js_is_slotted, js_h1, js_h2 = json.loads(out.stdout)
            self.assertTrue(js_is_slotted)
            self.assertEqual(js_h1, hydrated)
            self.assertEqual(js_h2, hydrate_slotted_scene(dual_tpl, dual_slide))

    def test_slotted_scene_boxes_render_on_slots_and_match_js(self):
        tpl = (
            '<div class="ft-slide" data-default-title-size="56">'
            '<div style="position: absolute; left: 88px">'
            '<h2 data-id="t" data-slot="title" style="margin: 0; max-width: 18em;">x</h2>'
            '<p class="lede" data-slot="sub">y</p>'
            '<div data-slot="body">z</div>'
            '</div></div>'
        )
        slide = {
            "id": "boxed", "kind": "visual", "layout": "media-bleed", "notes": "", "title": "Wilder bets", "sub": "Some ship", "body": "Plain",
            "html": tpl,
            "boxes": {"title": {"x": 12.345, "y": -40, "w": 520}, "sub": {"scale": 1.2}, "media": {"x": 4}},
        }
        out = hydrate_slotted_scene(tpl, slide)
        self.assertIn('<h2 data-id="t" data-slot="title" style="margin: 0; max-width: 18em; --box-x: 12.3px; '
                      '--box-y: -40px; --box-w: 520px" class="has-box box-w">Wilder bets</h2>', out)
        self.assertIn('<p class="lede has-box" data-slot="sub" style="--box-scale: 1.2">Some ship</p>', out)
        self.assertIn('<div data-slot="body"><p>Plain</p></div>', out)
        # Untouched slides hydrate exactly as before, and the static deck carries the boxed title.
        plain = dict(slide, boxes={"media": {"x": 4}})
        self.assertIn('<h2 data-id="t" data-slot="title" style="margin: 0; max-width: 18em;">', hydrate_slotted_scene(tpl, plain))
        self.assertIn("--box-w: 520px", slide_markup(slide))
        if shutil.which("node"):
            script = (
                "import { hydrateSlottedScene } from './js/slides.js';"
                "const [tpl, a, b] = JSON.parse(process.argv[1]);"
                "console.log(JSON.stringify([hydrateSlottedScene(tpl, a), hydrateSlottedScene(tpl, b)]));"
            )
            res = subprocess.run(
                ["node", "--input-type=module", "-e", script, json.dumps([tpl, slide, plain])],
                capture_output=True, text=True, check=True, cwd=ROOT,
            )
            js_a, js_b = json.loads(res.stdout)
            self.assertEqual(js_a, out)
            self.assertEqual(js_b, hydrate_slotted_scene(tpl, plain))

    def test_numbered_cards_render_pills_and_match_js(self):
        slide = {
            "id": "nc",
            "kind": "text",
            "layout": "cards",
            "title": "The tools",
            "body": "1. **The futures cone** — A way to think\n2. **Weak signals** Spot emerging themes\n3. **Play** — Run *weird* exercises",
            "notes": "",
        }
        markup = slide_markup(slide)
        self.assertIn('<ul class="is-numbered" data-cards="3">', markup)
        self.assertIn('<span class="card-num">01</span><span class="card-title">The futures cone</span><span class="card-desc">A way to think</span>', markup)
        self.assertIn('<span class="card-num">02</span><span class="card-title">Weak signals</span><span class="card-desc">Spot emerging themes</span>', markup)
        self.assertIn('<span class="card-num">03</span><span class="card-title">Play</span><span class="card-desc">Run <em>weird</em> exercises</span>', markup)
        if shutil.which("node"):
            out = subprocess.run(["node", str(ROOT / "tests" / "render-outline.mjs"), json.dumps([slide])],
                                 capture_output=True, text=True, check=True, cwd=ROOT)
            self.assertEqual(outline(markup), json.loads(out.stdout)[0])

    def test_inline_subtitle_stars_use_distinct_jig_svg_and_escape_html(self):
        slide = {"id": "slide-1-1", "kind": "title", "title": "Talk",
                 "sub": "Maggie ✦ <GitHub Next> ✦ LGTM Seattle 2026", "notes": ""}
        markup = slide_markup(slide)
        self.assertIn("mark-shape-sawtooth", markup)
        self.assertEqual(markup.count('class="inline-mark inline-mark-print" aria-hidden="true"'), 2)
        self.assertEqual(markup.count('class="inline-mark-svg is-shape-print"'), 2)
        self.assertIn("&lt;GitHub Next&gt;", markup)
        # Overriding the slide's corner mark switches the inline star so they never match.
        override = {**slide, "style": {"markShape": "print"}}
        override_markup = slide_markup(override)
        self.assertIn("mark-shape-print", override_markup)
        self.assertIn('class="inline-mark inline-mark-asterisk" aria-hidden="true"', override_markup)
        self.assertNotIn("inline-mark-print", override_markup)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_render_the_same_structure_with_a_deck_theme(self):
        theme = {"preset": "slate", "grounds": {"title": "paper", "content": "ink", "diagram": "a3", "section": "#FFFFFF"}}
        resolved = resolve_deck_theme(theme)
        out = subprocess.run(["node", str(ROOT / "tests" / "render-outline.mjs"), json.dumps(LAYOUT_SLIDES), json.dumps(theme)],
                             capture_output=True, text=True, check=True, cwd=ROOT)
        number = 0
        for slide, js_outline in zip(LAYOUT_SLIDES, json.loads(out.stdout)):
            number += slide["kind"] == "divider"
            with self.subTest(slide=slide["id"]):
                self.assertEqual(outline(slide_markup(slide, number, resolved)), js_outline)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_render_the_same_structure(self):
        out = subprocess.run(["node", str(ROOT / "tests" / "render-outline.mjs"), json.dumps(LAYOUT_SLIDES)],
                             capture_output=True, text=True, check=True, cwd=ROOT)
        js = json.loads(out.stdout)
        number = 0
        for slide, js_outline in zip(LAYOUT_SLIDES, js):
            number += slide["kind"] == "divider"
            with self.subTest(slide=slide["id"]):
                self.assertEqual(outline(slide_markup(slide, number)), js_outline)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_agree_on_layout_rules(self):
        script = (
            "import { layoutOf, textHidden, layoutClasses, LAYOUTS, headingFontOf } from './js/slides.js';"
            "const slides = JSON.parse(process.argv[1]);"
            "console.log(JSON.stringify({ layouts: LAYOUTS, rows: slides.map((s) => [layoutOf(s), textHidden(s), layoutClasses(s)]),"
            " fonts: [headingFontOf({}), headingFontOf({ headingFont: 'lyon' }), headingFontOf({ headingFont: 'family' }), headingFontOf(null)] }));"
        )
        out = subprocess.run(["node", "--input-type=module", "-e", script, json.dumps(LAYOUT_SLIDES)],
                             capture_output=True, text=True, check=True, cwd=ROOT)
        js = json.loads(out.stdout)
        self.assertEqual(js["layouts"], list(LAYOUTS))
        self.assertEqual(js["rows"], [[layout_of(s), text_hidden(s), layout_classes(s)] for s in LAYOUT_SLIDES])
        self.assertEqual(js["fonts"], ["allo", "lyon", "family", "allo"])

    def test_typography_and_lyon_tokens(self):
        css = (ROOT / "css" / "talk.css").read_text()
        for token in ["--heading-title-size: 96px", "--heading-content-size: 60px", "--body-size: 24px",
                      "--heading-title-leading: 1.04", "--heading-content-leading: 1.08", "--body-leading: 1.38"]:
            self.assertIn(token, css)
        for face in ["Regular", "RegularItalic", "Semibold", "SemiboldItalic", "Bold", "BoldItalic", "Black", "BlackItalic"]:
            self.assertIn(f"LyonText-{face}-Trial.otf", css)
        self.assertIn('[data-heading-font="lyon"]', css)
        self.assertIn('--font-heading: "Lyon Text", Georgia, serif;', css)
        for face in ["Light", "LightItalic", "Regular", "Italic", "Medium", "MediumItalic", "Bold", "BoldItalic",
                     "Heavy", "HeavyItalic", "Black", "BlackItalic"]:
            self.assertIn(f"TestFamily-{face}.otf", css)
        self.assertIn('[data-heading-font="family"]', css)
        self.assertIn('--font-heading: "Test Family", Georgia, serif;', css)


TWEAK_SLIDES = [
    {"id": "ts", "kind": "text", "title": "Sized", "sub": "Sub", "body": "Body", "notes": "",
     "style": {"titleSize": 80.04, "subSize": 30, "bodySize": 20.25, "align": "center", "valign": "bottom"},
     "boxes": {"title": {"x": -12.34, "y": 40, "w": 640}, "sub": {"y": -0.04}, "body": {"x": 8}}},
    {"id": "tr", "kind": "visual", "title": "Split", "notes": "", "layout": "split-right", "mediaSrc": "assets/a.png",
     "style": {"splitRatio": 38, "mediaFit": "cover", "mediaPad": 24, "align": "right"},
     "boxes": {"media": {"scale": 1.255, "x": 10}}},
    {"id": "td", "kind": "divider", "title": "Part", "notes": "",
     "style": {"titleSize": 120, "subSize": 40, "align": "center", "valign": "top", "titleFont": "lyon", "bodyFont": "family"},
     "boxes": {"title": {"x": 20}, "sub": {"y": 8}}},
    {"id": "tf", "kind": "visual", "title": "Chart", "sub": "Annotations", "notes": "",
     "style": {"titleFont": "allo", "bodyFont": "family"}},
    {"id": "t2", "kind": "visual", "title": "Two", "notes": "", "layout": "two-up", "hideText": True,
     "mediaSrc": "assets/a.png", "style": {"mediaPad": 0, "splitRatio": 60, "mediaFit": "contain"},
     "boxes": {"media": {"scale": 0.5}, "media2": {"x": -30, "y": 12.5, "w": 300}}},
    {"id": "th", "kind": "visual", "title": "Custom", "notes": "", "html": "<svg></svg>",
     "style": {"mediaPad": 64.25}, "boxes": {"media": {"scale": 2.5}}},
    {"id": "tp", "kind": "demo", "title": "Placeholder", "notes": "", "media": "Clip", "style": {},
     "boxes": {"media": {"y": -720}, "title": {}}},
    {"id": "tm", "kind": "visual", "title": "Split white panel", "sub": "Half and half", "notes": "",
     "layout": "split-right", "mediaSrc": "assets/a.png",
     "style": {"splitRatio": 50, "mediaBg": "#FFFFFF"}},
    {"id": "tl", "kind": "visual", "title": "Split left panel", "notes": "",
     "layout": "split-left", "mediaSrc": "assets/a.png",
     "style": {"mediaBg": "#112233", "mediaPad": 32}},
    {"id": "tslot", "kind": "visual", "title": "Split slot panel", "notes": "",
     "layout": "split-right", "mediaSrc": "assets/a.png",
     "style": {"mediaBg": "a2"}},
    {"id": "ta3", "kind": "visual", "title": "Split a3 panel", "notes": "",
     "layout": "split-left", "mediaSrc": "assets/a.png",
     "style": {"mediaBg": "a3"}},
    {"id": "tn", "kind": "visual", "title": "Stack ignores mediaBg", "notes": "",
     "mediaSrc": "assets/a.png", "style": {"mediaBg": "#ffffff"}},
    {"id": "tmark", "kind": "text", "title": "Centered with mark", "body": "- One\n- Two", "notes": "",
     "layout": "center", "style": {"bodyAlign": "left", "markShape": "asterisk"},
     "boxes": {"mark": {"x": 24, "y": -16, "scale": 1.4}}},
    {"id": "tmarg", "kind": "divider", "title": "Moved margin mark", "notes": "",
     "boxes": {"mark": {"x": -40, "y": 18, "scale": 0.8}}},
    {"id": "tc1", "kind": "text", "title": "Custom small mark & subtitle", "sub": "Sub", "notes": "",
     "style": {"smallMarkColor": "a1", "labelColor": "a3"}},
    {"id": "tcd", "kind": "divider", "title": "Styled divider", "notes": "",
     "style": {"smallMarkColor": "a2", "labelColor": "ink"}},
    {"id": "tbody", "kind": "text", "title": "Ink body, faded, big stars", "body": "- One\n- Two", "notes": "",
     "style": {"bodyColor": "ink", "bodyOpacity": 80, "bulletSize": 75}},
    {"id": "tcopy", "kind": "visual", "title": "Faded copy, captioned shot", "body": "Words", "notes": "",
     "layout": "split-right", "mediaSrc": "assets/a.png", "mediaCaption": " githubnext.com ",
     "style": {"copyOpacity": 80, "mediaEdge": "bleed"}},
]


DIAGRAMS = sorted((ROOT / "assets" / "diagrams").glob("*.svg"))
# A diagram path that matches the trusted shape but has no file: build.py keeps the <img>, as js/slides.js renders
# before its fetch lands, so the two outlines can be compared.
DIAGRAM_SLIDES = [
    {"id": "dg", "kind": "visual", "title": "Cone", "notes": "", "mediaSrc": "assets/diagrams/not-a-real-diagram.svg",
     "media": "The futures cone", "boxes": {"media": {"x": 12, "scale": 1.2}}},
    {"id": "dn", "kind": "visual", "title": "Unlabelled", "notes": "", "layout": "media-only",
     "mediaSrc": "assets/diagrams/not-a-real-diagram.svg"},
    {"id": "up", "kind": "visual", "title": "Upload", "notes": "", "mediaSrc": "assets/upload-1.svg", "media": "Upload"},
]


class DiagramTests(unittest.TestCase):
    def test_only_curated_diagram_paths_are_trusted(self):
        self.assertTrue(is_diagram_svg("assets/diagrams/futures-cone.svg"))
        self.assertTrue(is_diagram_svg("assets/diagrams/ripple-2.svg"))
        for bad in ["assets/diagrams/../slides.svg", "assets/diagrams/../../etc/x.svg", "assets/foo.svg",
                    "assets/diagrams/Upper.svg", "assets/diagrams/a_b.svg", "assets/diagrams/sub/x.svg",
                    "/assets/diagrams/x.svg", "./assets/diagrams/x.svg", "https://x.test/assets/diagrams/x.svg",
                    "assets/diagrams/x.svg?v=1", "assets/diagrams/x.svg#a", "assets/diagrams/x.svg\n", "assets/diagrams/.svg",
                    "assets/diagrams/x.png", "", None, 3]:
            with self.subTest(src=bad):
                self.assertFalse(is_diagram_svg(bad))
                self.assertIsNone(inline_diagram(bad) if isinstance(bad, str) else None)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_trusts_the_same_paths(self):
        cases = ["assets/diagrams/futures-cone.svg", "assets/diagrams/../x.svg", "assets/foo.svg",
                 "https://x.test/assets/diagrams/x.svg", "assets/diagrams/x.svg?v=1", "assets/diagrams/A.svg"]
        script = ("globalThis.document={createElement:()=>({})};const {isDiagramSvg}=await import('./js/slides.js');"
                  "console.log(JSON.stringify(JSON.parse(process.argv[1]).map(isDiagramSvg)));")
        out = subprocess.run(["node", "--input-type=module", "-e", script, json.dumps(cases)],
                             cwd=ROOT, capture_output=True, text=True, check=True).stdout
        self.assertEqual(json.loads(out), [is_diagram_svg(c) for c in cases])

    def test_real_diagrams_are_inlined_and_uploads_stay_images(self):
        slide = {"id": "x", "kind": "visual", "title": "Cone", "notes": "", "mediaSrc": "assets/diagrams/futures-cone.svg",
                 "media": "The futures cone"}
        markup = slide_markup(slide)
        self.assertIn('<div class="media-frame image diagram-svg" data-id="media:assets/diagrams/futures-cone.svg" role="img" aria-label="The futures cone">'
                      '<svg class="diagram-inline" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"', markup)
        self.assertNotIn("<img", markup)
        self.assertNotIn("<?xml", markup)
        self.assertIn("var(--diag-a3, #C9C27F)", markup)
        upload = slide_markup(DIAGRAM_SLIDES[2])
        self.assertIn('<div class="media-frame image"><img src="assets/upload-1.svg" alt="Upload"', upload)
        self.assertNotIn("<svg", upload.split('class="theme-decor"')[1].split("</div></div>", 1)[1])
        missing = slide_markup(DIAGRAM_SLIDES[0])
        self.assertIn('<img src="assets/diagrams/not-a-real-diagram.svg"', missing)
        self.assertIn('class="media-frame image diagram-svg has-box" data-id="media:assets/diagrams/not-a-real-diagram.svg"'
                      ' style="--box-x: 12px; --box-scale: 1.2;" role="img"', missing)
        # An unlabelled diagram keeps its own accessible name.
        unlabelled = inline_diagram("assets/diagrams/method-flow.svg")
        self.assertTrue(unlabelled.startswith('<svg class="diagram-inline" xmlns='))
        self.assertIn('role="img" aria-label="Four steps', unlabelled)

    def test_xml_declaration_is_stripped_and_unsafe_files_are_not_inlined(self):
        with tempfile.TemporaryDirectory() as tmp, patch("build.ROOT", Path(tmp)):
            folder = Path(tmp) / "assets" / "diagrams"
            folder.mkdir(parents=True)
            (folder / "ok.svg").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<!-- note -->\n<svg xmlns="http://www.w3.org/2000/svg"></svg>\n')
            (folder / "bad.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>')
            (folder / "script.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
            self.assertEqual(inline_diagram("assets/diagrams/ok.svg", "L"),
                             '<svg class="diagram-inline" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"></svg>')
            self.assertIsNone(inline_diagram("assets/diagrams/bad.svg"))
            self.assertIsNone(inline_diagram("assets/diagrams/script.svg"))

    def test_curated_diagrams_are_token_driven_with_unique_ids(self):
        self.assertEqual(len(DIAGRAMS), 13)
        seen = {}
        for path in DIAGRAMS:
            text = path.read_text()
            with self.subTest(diagram=path.name):
                root = ET.fromstring(text)
                self.assertEqual(root.tag, "{http://www.w3.org/2000/svg}svg")
                self.assertEqual(root.get("font-family"), "var(--font-slide, Allo, system-ui, sans-serif)")
                bare = re.sub(r"var\(--(?:diag|theme)-[a-z0-9-]+, #[0-9A-Fa-f]{6}\)", "", text)
                self.assertEqual(re.findall(r"#[0-9A-Fa-f]{6}\b", bare), [])
                self.assertNotRegex(text, r"<script|\son\w+=")
                for i in re.findall(r'\bid="([^"]+)"', text):
                    self.assertTrue(i.startswith(f"diag-{path.stem}-"), i)
                    self.assertNotIn(i, seen, f"also in {seen.get(i)}")
                    seen[i] = path.name
                for ref in re.findall(r"url\(#([^)]+)\)", text):
                    self.assertIn(ref, seen)
                self.assertIsNotNone(inline_diagram(f"assets/diagrams/{path.name}"))

    def test_diagram_tokens_are_defined_for_light_and_dark_grounds(self):
        css = (ROOT / "css" / "slides.css").read_text()
        used = set()
        for path in DIAGRAMS:
            used |= set(re.findall(r"var\((--diag-[a-z0-9-]+)", path.read_text()))
        light = css_block(css, ".reveal section")
        for token in used:
            with self.subTest(token=token):
                self.assertIn(token, light)
        dark = css_block(css, ".reveal section.on-dark")
        self.assertIn("--diag-card", dark)
        self.assertIn(".reveal .media-frame.diagram-svg > svg", css)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_render_the_same_diagram_frames(self):
        out = subprocess.run(["node", str(ROOT / "tests" / "render-outline.mjs"), json.dumps(DIAGRAM_SLIDES)],
                             capture_output=True, text=True, check=True, cwd=ROOT)
        for slide, js_outline in zip(DIAGRAM_SLIDES, json.loads(out.stdout)):
            with self.subTest(slide=slide["id"]):
                self.assertEqual(outline(slide_markup(slide)), js_outline)


class TweakTests(unittest.TestCase):
    def deck(self):
        return {"version": 2, "title": "T", "slides": copy.deepcopy(TWEAK_SLIDES)}

    def test_style_and_boxes_are_validated(self):
        validate(self.deck())
        bad = [
            ("style", []), ("style", {"titleSize": 27}), ("style", {"titleSize": 161}), ("style", {"titleSize": "80"}),
            ("style", {"titleSize": True}), ("style", {"titleSize": float("nan")}), ("style", {"subSize": 73}),
            ("style", {"bodySize": 13}), ("style", {"splitRatio": 76}), ("style", {"mediaPad": -1}),
            ("style", {"align": "justify"}), ("style", {"bodyAlign": "justify"}), ("style", {"bodyAlign": ""}),
            ("style", {"valign": "middle"}), ("style", {"mediaFit": "fill"}),
            ("style", {"titleFont": "helvetica"}), ("style", {"titleFont": ""}), ("style", {"titleFont": 1}),
            ("style", {"titleFont": ["allo"]}), ("style", {"bodyFont": "Lyon"}), ("style", {"bodyFont": None}),
            ("style", {"mediaBg": "#fff"}), ("style", {"mediaBg": "white"}), ("style", {"mediaBg": "ffffff"}),
            ("style", {"mediaBg": "rgb(255,255,255)"}), ("style", {"mediaBg": "a4"}), ("style", {"mediaBg": "Paper"}),
            ("style", {"mediaBg": 123}), ("style", {"mediaBg": None}),
            ("style", {"smallMarkColor": "a4"}), ("style", {"smallMarkColor": "#ffffff"}),
            ("style", {"smallMarkColor": "auto"}), ("style", {"smallMarkColor": None}),
            ("style", {"labelColor": "a4"}), ("style", {"labelColor": "#000000"}),
            ("style", {"labelColor": "Paper"}), ("style", {"labelColor": 1}),
            ("style", {"colour": "red"}), ("boxes", []), ("boxes", {"notes": {}}), ("boxes", {"title": 3}),
            ("boxes", {"title": {"z": 1}}), ("boxes", {"title": {"x": 1281}}), ("boxes", {"title": {"y": -721}}),
            ("boxes", {"body": {"w": 119}}), ("boxes", {"media": {"scale": 0.2}}), ("boxes", {"media": {"scale": 2.6}}),
            ("boxes", {"mark": {"x": 1281}}), ("boxes", {"mark": {"scale": 3.0}}),
            ("boxes", {"media2": {"x": "1px; color: red"}}), ("boxes", {"sub": {"y": float("inf")}}),
        ]
        for field, value in bad:
            with self.subTest(field=field, value=value):
                deck = self.deck()
                deck["slides"][0][field] = value
                with self.assertRaises(ValueError):
                    validate(deck)

    def test_css_numbers_round_half_up_to_one_decimal(self):
        self.assertEqual([css_number(v) for v in [80, 80.04, 80.05, -12.34, -0.04, 0.0, 20.25, 1280]],
                         ["80", "80", "80.1", "-12.3", "0", "0", "20.3", "1280"])
        self.assertEqual(css_number(1.255, 2), "1.25")
        self.assertEqual(css_number(0.5, 2), "0.5")

    def test_style_and_box_markup(self):
        by_id = {s["id"]: s for s in TWEAK_SLIDES}
        markup = slide_markup(by_id["ts"])
        self.assertIn('class="k-text layout-stack align-center valign-bottom theme', markup)
        self.assertIn('style="--slide-title-size: 80px; --slide-sub-size: 30px; --slide-body-size: 20.3px;"', markup)
        self.assertIn('<h2 class="has-box box-w" style="--box-x: -12.3px; --box-y: 40px; --box-w: 640px;">', markup)
        self.assertIn('<p class="sub has-box" style="--box-y: 0px;">', markup)
        self.assertIn('<div class="body has-box" data-field="body" data-plain="true" style="--box-x: 8px;">', markup)
        split = slide_markup(by_id["tr"])
        self.assertIn("layout-split-right has-media align-right fit-cover theme", split)
        self.assertIn("--slide-split: 38%; --slide-media-pad: 24px;", split)
        self.assertIn('<div class="media-frame image has-box" style="--box-x: 10px; --box-scale: 1.25;">', split)
        panel = slide_markup(by_id["tm"])
        self.assertIn("layout-split-right has-media has-media-bg theme", panel)
        self.assertIn("--slide-split: 50%; --slide-media-bg: #ffffff;", panel)
        left_panel = slide_markup(by_id["tl"])
        self.assertIn("layout-split-left has-media has-media-bg theme", left_panel)
        self.assertIn("--slide-media-bg: #112233; --slide-media-pad: 32px;", left_panel)
        slot_panel = slide_markup(by_id["tslot"])
        self.assertIn("layout-split-right has-media has-media-bg theme", slot_panel)
        self.assertIn("--slide-media-bg: var(--theme-a2);", slot_panel)
        a3_panel = slide_markup(by_id["ta3"])
        self.assertIn("layout-split-left has-media has-media-bg theme", a3_panel)
        self.assertIn("--slide-media-bg: var(--theme-a3-fill, var(--theme-a3));", a3_panel)
        non_split = slide_markup(by_id["tn"])
        self.assertNotIn("has-media-bg", non_split)
        self.assertNotIn("--slide-media-bg", non_split)
        # Per-slide smallMarkColor and labelColor emit semantic --theme-* CSS vars (including on dividers and custom bgs).
        tc1 = slide_markup(by_id["tc1"])
        self.assertIn("--slide-small-mark: var(--theme-a1);", tc1)
        self.assertIn("--slide-label: var(--theme-a3-fill, var(--theme-a3));", tc1)
        tc2 = slide_markup({"id": "tc2", "kind": "text", "title": "Slot bg with overrides", "sub": "Sub", "notes": "",
                            "background": "ink", "style": {"smallMarkColor": "a3", "labelColor": "paper"}})
        self.assertIn("--slide-small-mark: var(--theme-a3-fill, var(--theme-a3));", tc2)
        self.assertIn("--slide-label: var(--theme-paper);", tc2)
        # Per-slide body colour, body opacity and bullet star size.
        self.assertEqual(style_vars(by_id["tbody"]), [("--slide-body", "var(--theme-ink)"),
                                                      ("--slide-body-opacity", "0.8"), ("--slide-bullet-size", "0.75em")])
        self.assertIn(("--slide-copy-opacity", "0.8"), style_vars(by_id["tcopy"]))
        captioned = slide_markup(by_id["tcopy"])
        self.assertIn('<div class="media-frame image has-caption"><p class="media-caption">githubnext.com</p><img', captioned)
        tcd = slide_markup(by_id["tcd"], 3)
        self.assertIn("--slide-small-mark: var(--theme-a2);", tcd)
        self.assertIn("--slide-label: var(--theme-ink);", tcd)
        # Dividers take a title size, subtitle size (for section kicker/subtitle), and title font; their elements can still be moved.
        divider = slide_markup(by_id["td"], 2)
        self.assertEqual(style_vars(by_id["td"]), [("--slide-title-size", "120px"), ("--slide-sub-size", "40px")])
        self.assertEqual(style_classes(by_id["td"]), [])
        self.assertEqual(style_attrs(by_id["td"]), [("data-title-font", "lyon")])
        self.assertIn('data-title-font="lyon"', divider)
        self.assertNotIn("data-body-font", divider)
        self.assertIn('<p class="num is-auto has-box" style="--box-y: 8px;">2</p>', divider)
        self.assertIn('<h2 class="has-box" style="--box-x: 20px;">', divider)
        # Per-slide title and body font attributes appear in both slide_markup and rendered HTML.
        fonts = slide_markup(by_id["tf"])
        self.assertEqual(style_attrs(by_id["tf"]), [("data-title-font", "allo"), ("data-body-font", "family")])
        self.assertIn('data-title-font="allo" data-body-font="family"', fonts)
        page = render({"version": 2, "title": "Fonts", "headingFont": "family", "slides": [by_id["tf"], by_id["td"]]})
        self.assertIn('data-heading-font="family"', page)
        self.assertIn('data-title-font="allo" data-body-font="family"', page)
        self.assertIn('data-title-font="lyon"', page)
        # A split ratio outside split layouts, and empty style or boxes, emit nothing.
        self.assertNotIn("--slide-split", slide_markup(by_id["t2"]))
        empty = slide_markup(by_id["tp"])
        self.assertIn("<h2>Placeholder</h2>", empty)
        self.assertIn('<div class="media demo has-box" style="--box-y: -720px;">', empty)
        # A custom ground's colour comes first, then the tweaks.
        custom = slide_markup(dict(by_id["th"], background="#123456"))
        self.assertIn('style="--slide-bg: #123456; --slide-media-pad: 64.3px;"', custom)
        self.assertNotIn("data-background-slot", custom)
        self.assertIn('<div class="custom-html has-box" style="--box-scale: 2.5;">', custom)
        # bodyAlign emits body-align-* and boxes.mark attaches .has-box + --box-* to .theme-mark (.is-label & .is-margin).
        mark_slide = slide_markup(by_id["tmark"])
        self.assertIn("layout-center body-align-left theme", mark_slide)
        self.assertIn('class="theme-mark is-label has-box" style="--box-x: 24px; --box-y: -16px; --box-scale: 1.4;"', mark_slide)
        margin_slide = slide_markup(by_id["tmarg"], 1)
        self.assertIn('class="theme-mark is-margin has-box" style="--box-x: -40px; --box-y: 18px; --box-scale: 0.8;"', margin_slide)
        # JS applyMarkBox matches Python apply_mark_box for both label and margin marks.
        if shutil.which("node"):
            script = (
                "globalThis.document={createElement:()=>({})};"
                "const {applyMarkBox}=await import('./js/slides.js');"
                "const {themeOf,decorMarkup}=await import('./js/theme.js');"
                "const slides=JSON.parse(process.argv[1]);"
                "console.log(JSON.stringify(slides.map((s)=>applyMarkBox(decorMarkup(themeOf(s)), s))));"
            )
            sample = [by_id["tmark"], by_id["tmarg"], by_id["ts"]]
            out = subprocess.run(["node", "--input-type=module", "-e", script, json.dumps(sample)],
                                 capture_output=True, text=True, check=True, cwd=ROOT).stdout
            from build import apply_mark_box
            from theme import decor_markup, theme_of
            self.assertEqual(json.loads(out), [apply_mark_box(decor_markup(theme_of(s)), s) for s in sample])

    def test_palette_slots_validate_and_export_across_deck_themes(self):
        deck = self.deck()
        for slot in ("paper", "ink", "a1", "a2", "a3"):
            deck["slides"][0]["background"] = slot
            deck["slides"][1]["style"] = {"mediaBg": slot, "smallMarkColor": slot, "labelColor": slot}
            validate(deck)
        slides = [
            {"id": "s-a2", "kind": "text", "title": "Changes", "notes": "", "background": "a2"},
            {"id": "s-ink", "kind": "visual", "title": "Chart", "notes": "", "background": "ink"},
            {"id": "s-a3", "kind": "text", "title": "Accent 3", "notes": "", "background": "a3"},
            {"id": "s-split", "kind": "visual", "title": "Split", "notes": "", "layout": "split-right",
             "mediaSrc": "assets/a.png", "style": {"mediaBg": "paper"}},
        ]
        pine_page = render({"version": 2, "title": "Pine", "theme": {"preset": "pine"}, "slides": slides})
        self.assertIn('data-slide-id="s-a2" data-theme-role="content" data-background-color="#A8AF8A" data-background-slot="a2"', pine_page)
        self.assertIn('style="--slide-bg: #A8AF8A;"', pine_page)
        self.assertIn('data-slide-id="s-ink" data-theme-role="diagram" data-background-color="#22271F" data-background-slot="ink"', pine_page)
        self.assertIn('style="--slide-bg: #22271F;"', pine_page)
        self.assertIn('data-slide-id="s-a3" data-theme-role="content" data-background-color="#B98B47" data-background-slot="a3"', pine_page)
        self.assertIn('style="--slide-bg: #B98B47;"', pine_page)
        self.assertIn('--slide-media-bg: var(--theme-paper);', pine_page)
        # On a 4-colour palette without a3 (stone), slot a3 falls back to a1 (#A4472B).
        stone_page = render({"version": 2, "title": "Stone", "theme": {"preset": "stone"}, "slides": slides})
        self.assertIn('data-slide-id="s-a3" data-theme-role="content" data-background-color="#A4472B" data-background-slot="a3"', stone_page)
        self.assertIn('style="--slide-bg: #A4472B;"', stone_page)
        self.assertIn('data-slide-id="s-a2" data-theme-role="content" data-background-color="#B5AD9C" data-background-slot="a2"', stone_page)
        self.assertIn('style="--slide-bg: #B5AD9C;"', stone_page)

    def test_unvalidated_strings_never_reach_css(self):
        slide = {"id": "x", "kind": "text", "title": "T", "notes": "",
                 "style": {"titleSize": "80px;}</style><script>", "align": "left;color:red",
                           "titleFont": '" onclick="alert(1)', "bodyFont": "comic-sans"},
                 "boxes": {"title": {"x": "1px;}", "y": float("nan"), "w": 5000, "scale": True}}}
        markup = slide_markup(slide)
        self.assertEqual(style_vars(slide), [])
        self.assertEqual(style_classes(slide), [])
        self.assertEqual(style_attrs(slide), [])
        self.assertEqual(box_vars(slide, "title"), [])
        self.assertNotIn("script", markup)
        self.assertNotIn("onclick", markup)
        self.assertNotIn("data-title-font", markup)
        self.assertNotIn("data-body-font", markup)
        self.assertNotIn("has-box", markup)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_render_tweaks_identically(self):
        out = subprocess.run(["node", str(ROOT / "tests" / "render-outline.mjs"), json.dumps(TWEAK_SLIDES)],
                             capture_output=True, text=True, check=True, cwd=ROOT)
        number = 0
        for slide, js_outline in zip(TWEAK_SLIDES, json.loads(out.stdout)):
            number += slide["kind"] == "divider"
            with self.subTest(slide=slide["id"]):
                self.assertEqual(outline(slide_markup(slide, number)), js_outline)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_format_css_numbers_alike(self):
        values = [0, 0.05, 0.15, 0.25, 0.35, 1.005, 1.255, 2.675, -0.05, -0.04, -12.35, 80.05, 1279.95, 640.45, 33.3333]
        script = ("import { cssNumber } from './js/slides.js';"
                  "const v = JSON.parse(process.argv[1]);"
                  "console.log(JSON.stringify([v.map((n) => cssNumber(n)), v.map((n) => cssNumber(n, 2))]));")
        out = subprocess.run(["node", "--input-type=module", "-e", script, json.dumps(values)],
                             capture_output=True, text=True, check=True, cwd=ROOT)
        self.assertEqual(json.loads(out.stdout), [[css_number(v) for v in values], [css_number(v, 2) for v in values]])


HEADING_STYLE_DECKS = [
    {},
    {"headingStyle": {}},
    {"headingStyle": {"weight": 700}},
    {"headingFont": "lyon", "headingStyle": {"weight": 900, "size": 72.25, "tracking": -0.0125, "leading": 1.1}},
    {"headingFont": "family", "headingStyle": {"leading": 0.85, "tracking": 0.06, "size": 110, "weight": 100}},
    {"headingStyle": {"size": 36, "tracking": -0.06, "leading": 1.5, "weight": 300.0}},
    {"headingStyle": {"weight": 650.5, "size": "72px", "tracking": None, "leading": True, "extra": 1}},
    {"headingStyle": "bold"},
]

DECK_SUB_BODY_CASES = [
    {},
    {"subFont": "lyon", "subStyle": {"weight": 600, "size": 28.25, "tracking": 0.015, "leading": 1.5}},
    {"bodyFont": "family", "bodyStyle": {"weight": 500, "size": 20.5, "tracking": -0.0125, "leading": 1.6}},
    {
        "headingFont": "lyon", "headingStyle": {"weight": 700, "size": 64},
        "subFont": "family", "subStyle": {"weight": 300, "size": 30, "tracking": 0.08, "leading": 1.9},
        "bodyFont": "lyon", "bodyStyle": {"weight": 400, "size": 14, "tracking": -0.06, "leading": 0.95},
    },
    {"subStyle": {"weight": 450.5, "size": 90, "tracking": True, "leading": "1.4", "extra": 1}},
    {"bodyStyle": {"weight": 99, "size": 60, "tracking": None, "leading": 2.1}},
    {"subStyle": "italic", "bodyStyle": ["size"]},
]


def css_block(css, selector):
    """Custom properties declared in the first rule for `selector` in talk.css."""
    body = css[css.index(selector + " {"):].split("}", 1)[0]
    return dict(re.findall(r"(--[\w-]+):\s*([^;]+);", body))


class HeadingStyleTests(unittest.TestCase):
    def deck(self, **extra):
        return {"version": 2, "title": "T", "slides": [{"id": "a", "kind": "text", "title": "A", "notes": ""}], **extra}

    def test_heading_style_is_validated(self):
        validate(self.deck())
        validate(self.deck(headingStyle={}))
        validate(self.deck(headingStyle={"weight": 700, "size": 72.5, "tracking": -0.02, "leading": 1.1}))
        validate(self.deck(headingStyle={"weight": 900.0, "size": 36, "tracking": 0.06, "leading": 0.85}))
        bad = [
            "bold", [], None, {"colour": "red"}, {"weight": True}, {"weight": 650.5}, {"weight": 99}, {"weight": 901},
            {"weight": "700"}, {"size": 35.9}, {"size": 111}, {"size": float("nan")}, {"size": float("inf")},
            {"size": "60px"}, {"tracking": -0.061}, {"tracking": 0.07}, {"tracking": False}, {"leading": 0.84},
            {"leading": 1.51}, {"leading": float("-inf")}, {"leading": None},
        ]
        for value in bad:
            with self.subTest(value=value), self.assertRaises(ValueError):
                validate(self.deck(headingStyle=value))

    def test_reveal_root_carries_only_validated_numbers(self):
        self.assertIn('<div class="reveal"><div class="slides">', render(self.deck()))
        self.assertIn('<div class="reveal"><div class="slides">', render(self.deck(headingStyle={})))
        page = render(self.deck(headingFont="lyon", headingStyle={"weight": 700, "size": 72.25, "tracking": -0.02,
                                                                    "leading": 1.1}))
        self.assertIn('<div class="reveal" data-heading-font="lyon" style="--heading-weight: 700; '
                      '--heading-content-size: 72.3px; --heading-tracking: -0.02em; --heading-content-leading: 1.1; '
                      '--heading-title-leading: 1.1;"><div class="slides">', page)
        self.assertIn('<div class="reveal" style="--heading-tracking: 0.035em;">',
                      render(self.deck(headingStyle={"tracking": 0.035})))
        # Values that skip validation still never reach CSS.
        self.assertEqual(heading_style_vars({"headingStyle": {"weight": "700;color:red", "size": True, "x": 1}}), [])
        self.assertEqual(heading_style_vars({"headingStyle": ["weight"]}), [])

    def test_sub_and_body_typography_are_validated(self):
        validate(self.deck(subFont="allo", bodyFont="allo"))
        validate(self.deck(subFont="lyon", subStyle={"weight": 600, "size": 28.5, "tracking": 0.08, "leading": 1.9}))
        validate(self.deck(bodyFont="family", bodyStyle={"weight": 500.0, "size": 14, "tracking": -0.06, "leading": 0.95}))
        validate(self.deck(subStyle={"size": 72}, bodyStyle={"size": 56}))
        for field in ("subFont", "bodyFont"):
            for bad in ("comic", "", None, 42, ["lyon"]):
                with self.subTest(field=field, bad=bad), self.assertRaises(ValueError):
                    validate(self.deck(**{field: bad}))
        bad_sub = [
            "italic", [], None, {"colour": "red"}, {"weight": True}, {"weight": 450.5}, {"weight": 99}, {"weight": 901},
            {"size": 13.9}, {"size": 72.1}, {"size": float("nan")}, {"size": "24px"}, {"tracking": -0.061},
            {"tracking": 0.081}, {"leading": 0.94}, {"leading": 1.91}, {"leading": None},
        ]
        for value in bad_sub:
            with self.subTest(subStyle=value), self.assertRaises(ValueError):
                validate(self.deck(subStyle=value))
        bad_body = [
            "normal", [], None, {"colour": "red"}, {"weight": False}, {"weight": 400.2}, {"weight": 99}, {"weight": 901},
            {"size": 13.9}, {"size": 56.1}, {"size": float("inf")}, {"tracking": -0.07}, {"tracking": 0.09},
            {"leading": 0.94}, {"leading": 1.91},
        ]
        for value in bad_body:
            with self.subTest(bodyStyle=value), self.assertRaises(ValueError):
                validate(self.deck(bodyStyle=value))

    def test_reveal_root_emits_deck_sub_and_body_attributes_and_vars(self):
        self.assertNotIn("data-deck-sub-font", render(self.deck(subFont="allo")))
        self.assertNotIn("data-deck-body-font", render(self.deck(bodyFont="allo")))
        page = render(self.deck(
            subFont="lyon",
            subStyle={"weight": 600, "size": 28.25, "tracking": 0.015, "leading": 1.5},
            bodyFont="family",
            bodyStyle={"weight": 500, "size": 20.5, "tracking": -0.01, "leading": 1.6},
        ))
        self.assertIn(
            '<div class="reveal" data-deck-sub-font="lyon" data-deck-body-font="family" '
            'style="--sub-weight: 600; --byline-weight: 600; --sub-size: 28.3px; --sub-tracking: 0.015em; '
            '--sub-leading: 1.5; --body-weight: 500; --body-size: 20.5px; --body-tracking: -0.01em; '
            '--body-leading: 1.6;"><div class="slides">',
            page,
        )
        # Font preload script reads deck-level fonts as well as per-slide fonts.
        self.assertIn("root?.dataset.deckSubFont,root?.dataset.deckBodyFont", page)
        self.assertEqual(sub_style_vars({"subStyle": {"weight": "600;color:red", "size": 999}}), [])
        self.assertEqual(body_style_vars({"bodyStyle": {"size": 72, "leading": True}}), [])

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_agree_on_heading_style(self):
        script = (
            "import { HEADING_STYLE_RANGES, SUB_STYLE_RANGES, BODY_STYLE_RANGES, "
            "headingStyleVars, subStyleVars, bodyStyleVars, deckTypeVars } from './js/slides.js';"
            "const [headingDecks, subBodyDecks] = JSON.parse(process.argv[1]);"
            "console.log(JSON.stringify({"
            " ranges: { heading: HEADING_STYLE_RANGES, sub: SUB_STYLE_RANGES, body: BODY_STYLE_RANGES },"
            " headingVars: headingDecks.map(headingStyleVars),"
            " subVars: subBodyDecks.map(subStyleVars),"
            " bodyVars: subBodyDecks.map(bodyStyleVars),"
            " deckVars: subBodyDecks.map(deckTypeVars)"
            "}));"
        )
        out = subprocess.run(
            ["node", "--input-type=module", "-e", script, json.dumps([HEADING_STYLE_DECKS, DECK_SUB_BODY_CASES])],
            capture_output=True, text=True, check=True, cwd=ROOT,
        )
        js = json.loads(out.stdout)
        self.assertEqual(js["ranges"]["heading"], {k: list(v) for k, v in HEADING_STYLE_RANGES.items()})
        self.assertEqual(js["ranges"]["sub"], {k: list(v) for k, v in SUB_STYLE_RANGES.items()})
        self.assertEqual(js["ranges"]["body"], {k: list(v) for k, v in BODY_STYLE_RANGES.items()})
        self.assertEqual(js["headingVars"], [[list(pair) for pair in heading_style_vars(d)] for d in HEADING_STYLE_DECKS])
        self.assertEqual(js["subVars"], [[list(pair) for pair in sub_style_vars(d)] for d in DECK_SUB_BODY_CASES])
        self.assertEqual(js["bodyVars"], [[list(pair) for pair in body_style_vars(d)] for d in DECK_SUB_BODY_CASES])
        self.assertEqual(js["deckVars"], [[list(pair) for pair in deck_type_vars(d)] for d in DECK_SUB_BODY_CASES])

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_face_defaults_match_talk_css(self):
        script = (
            "import { HEADING_FACES, SUB_FACES, BODY_FACES } from './js/slides.js';"
            "console.log(JSON.stringify({ heading: HEADING_FACES, sub: SUB_FACES, body: BODY_FACES }));"
        )
        all_faces = json.loads(subprocess.run(["node", "--input-type=module", "-e", script],
                                              capture_output=True, text=True, check=True, cwd=ROOT).stdout)
        faces = all_faces["heading"]
        css = (ROOT / "css" / "talk.css").read_text()
        root = css_block(css, ":root")
        for font, selector in [("allo", ":root"), ("lyon", '[data-heading-font="lyon"]'),
                               ("family", '[data-heading-font="family"]')]:
            tokens = {**root, **css_block(css, selector)}
            face = faces[font]
            with self.subTest(role="heading", font=font):
                self.assertEqual(float(tokens["--heading-weight"]), face["weight"])
                self.assertEqual(tokens["--heading-content-size"], f'{face["size"]}px')
                self.assertEqual(float(tokens["--heading-tracking"].removesuffix("em")), face["tracking"])
                self.assertEqual(float(tokens["--heading-content-leading"]), face["leading"])
                if font != "allo":
                    self.assertEqual(tokens["--heading-em-weight"], "var(--heading-weight)")
                    self.assertTrue(all(w in face_weights(css, face) for w, _ in face["weights"]))
        for role, attr, prefix in (("sub", "data-deck-sub-font", "--sub"), ("body", "data-deck-body-font", "--body")):
            for font, selector in [("allo", ":root"), ("lyon", f'[{attr}="lyon"]'), ("family", f'[{attr}="family"]')]:
                tokens = {**root, **css_block(css, selector)}
                face = all_faces[role][font]
                with self.subTest(role=role, font=font):
                    self.assertEqual(float(tokens[f"{prefix}-weight"]), face["weight"])
                    self.assertEqual(tokens[f"{prefix}-size"], f'{face["size"]}px')
                    self.assertEqual(float(tokens[f"{prefix}-tracking"].removesuffix("em")), face["tracking"])
                    self.assertEqual(float(tokens[f"{prefix}-leading"]), face["leading"])
                    if font != "allo":
                        self.assertTrue(all(w in face_weights(css, face) for w, _ in face["weights"]))
        # Per-slide title font overrides match each face's own defaults; per-slide body font resets both body and
        # sub tokens to that face's defaults without touching --font-slide.
        allo_override = css_block(css, '[data-title-font="allo"]')
        for token in ("--font-heading", "--heading-weight", "--heading-em-weight", "--heading-em-style",
                      "--heading-title-leading", "--heading-content-leading", "--heading-tracking", "--heading-axes"):
            self.assertEqual(allo_override[token], root[token], token)
        self.assertIn('[data-title-font="lyon"],\n[data-heading-font="lyon"] {', css)
        self.assertIn('[data-title-font="family"],\n[data-heading-font="family"] {', css)
        for font, expected_family in [("allo", "var(--font-slide)"), ("lyon", '"Lyon Text", Georgia, serif'),
                                      ("family", '"Test Family", Georgia, serif')]:
            body_override = css_block(css, f'[data-body-font="{font}"]')
            self.assertEqual(body_override["--font-body"], expected_family)
            self.assertEqual(body_override["--font-sub"], expected_family)
            self.assertIn("--sub-weight", body_override)
            self.assertIn("--sub-leading", body_override)
            self.assertIn("--sub-tracking", body_override)
            self.assertIn("--sub-axes", body_override)
            self.assertNotIn("--font-slide", body_override)


def face_weights(css, face):
    """Upright weights talk.css declares for the face's family."""
    family = "Lyon Text" if any(name == "Semibold" for _, name in face["weights"]) else "Test Family"
    return {int(w) for w in re.findall(rf'font-family: "{family}";[^}}]*font-weight: (\d+); font-style: normal;', css)}


class AnimateTests(unittest.TestCase):
    def deck(self, slides):
        return {"version": 2, "title": "T", "slides": slides}

    def test_rise_fragments_fade_up_in_deck_motion_and_respect_reduced_motion(self):
        css = (ROOT / "css" / "slides.css").read_text()
        rule = css[css.index(".reveal .fragment.rise {"):].split("}", 1)[0]
        self.assertIn("0.75s cubic-bezier(0.22, 1, 0.36, 1)", rule)
        self.assertIn("translateY(", rule)
        reduced = css[css.index(".reveal .fragment.rise {"):]
        self.assertRegex(reduced, r"prefers-reduced-motion: reduce\)\s*\{\s*\.reveal \.fragment\.rise \{ transform: none")

    def test_animate_field_is_validated(self):
        for good in [True, False, "scout", "stage-1", "a" * 40, "Scout vs. ostrich"]:
            with self.subTest(good=good):
                validate(self.deck([{"id": "a", "kind": "visual", "title": "A", "notes": "", "animate": good}]))
        for bad in ["", "   ", " scout", "scout ", "a" * 41, "a\nb", "a\x00b", "a\x7fb", 123, None, ["scout"]]:
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    validate(self.deck([{"id": "a", "kind": "visual", "title": "A", "notes": "", "animate": bad}]))

    def test_auto_animate_markup_and_reveal_defaults(self):
        stage1 = {"id": "s1", "kind": "visual", "title": "Everyone needs a scout", "sub": "Centered subtitle.",
                  "body": "Body copy.", "notes": "", "layout": "center", "themeRole": "transition", "animate": "scout"}
        stage2 = {"id": "s2", "kind": "visual", "title": "Everyone needs a scout", "sub": "Centered subtitle.",
                  "notes": "", "layout": "split-right", "themeRole": "transition", "animate": "scout",
                  "mediaSrc": "assets/research/scout.jpg", "media": "Book cover"}
        stage3 = {"id": "s3", "kind": "visual", "title": "Scout, not ostrich", "notes": "", "layout": "two-up",
                  "themeRole": "transition", "animate": "scout",
                  "mediaSrc": "assets/research/scout.jpg", "media": "Book cover",
                  "mediaSrc2": "assets/research/ostrich.jpg", "media2": "Ostrich"}
        default_slide = {"id": "p", "kind": "visual", "title": "Default Magic Move", "sub": "Sub", "body": "Body",
                         "notes": "", "mediaSrc": "assets/research/scout.jpg"}
        cut_slide = {"id": "c", "kind": "visual", "title": "Hard cut", "sub": "Sub", "notes": "",
                     "mediaSrc": "assets/research/scout.jpg", "animate": False}
        hidden_slide = {"id": "h", "kind": "visual", "title": "Hidden", "sub": "Hidden sub", "notes": "",
                        "layout": "media-bleed", "mediaSrc": "assets/research/scout.jpg", "animate": "scout"}

        m1 = slide_markup(stage1)
        self.assertIn('data-auto-animate="" data-auto-animate-easing="cubic-bezier(0.22, 1, 0.36, 1)"'
                      ' data-auto-animate-duration="0.75"', m1)
        self.assertNotIn("data-auto-animate-id=", m1)
        self.assertNotIn('<div class="theme-decor" data-id=', m1)
        self.assertIn('<div class="theme-bg" data-id="decor-bg"></div>', m1)
        self.assertIn('<svg data-id="theme-mark" class="theme-mark', m1)
        self.assertIn('<div class="theme-grain is-dark" data-id="decor-grain-dark"></div>', m1)
        self.assertIn('<div class="theme-grain is-light" data-id="decor-grain-light"></div>', m1)
        self.assertIn('<h2 data-id="scout:title">', m1)
        self.assertIn('<p class="sub" data-id="scout:sub">', m1)
        self.assertIn('<div class="body" data-field="body" data-plain="true" data-id="scout:body">', m1)

        m2 = slide_markup(stage2)
        self.assertIn('<img src="assets/research/scout.jpg" alt="Book cover" decoding="async" draggable="false"'
                      ' data-id="media:assets/research/scout.jpg">', m2)
        m3 = slide_markup(stage3)
        self.assertIn('data-id="media:assets/research/scout.jpg"', m3)
        self.assertIn('data-id="media:assets/research/ostrich.jpg"', m3)

        # Omitted animate enables Magic Move by default: leaf decor + media match, ungrouped text does not get data-id.
        md = slide_markup(default_slide)
        self.assertIn('data-auto-animate=""', md)
        self.assertIn('<div class="theme-bg" data-id="decor-bg"></div>', md)
        self.assertIn('data-id="media:assets/research/scout.jpg"', md)
        self.assertIn("<h2>Default Magic Move</h2>", md)
        self.assertIn('<p class="sub">Sub</p>', md)

        # animate: false opts out cleanly into a fade cut.
        mc = slide_markup(cut_slide)
        self.assertNotIn("data-auto-animate", mc)
        self.assertNotIn("data-id=", mc)

        # Visually hidden text never receives data-id even inside an explicit named group.
        mh = slide_markup(hidden_slide)
        self.assertIn('<div class="slide-copy is-hidden"><h2>Hidden</h2><p class="sub">Hidden sub</p></div>', mh)
        self.assertNotIn('data-id="scout:title"', mh)
        self.assertIn('data-id="media:assets/research/scout.jpg"', mh)

        page = render(self.deck([stage1, stage2, stage3]))
        self.assertIn("autoAnimateEasing:'cubic-bezier(0.22, 1, 0.36, 1)'", page)
        self.assertIn("autoAnimateDuration:0.75", page)
        self.assertIn("autoAnimateUnmatched:true", page)
        self.assertIn("autoAnimateMatcher", page)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_render_the_same_auto_animate_markup(self):
        slides = [
            {"id": "d0", "kind": "visual", "title": "Default animated", "sub": "Sub", "body": "Body",
             "notes": "", "mediaSrc": "assets/research/scout.jpg", "media": "Book"},
            {"id": "c0", "kind": "visual", "title": "Cut slide", "sub": "Sub", "body": "Body",
             "notes": "", "mediaSrc": "assets/research/scout.jpg", "media": "Book", "animate": False},
            {"id": "h0", "kind": "visual", "title": "Hidden title", "sub": "Hidden sub", "notes": "",
             "layout": "media-bleed", "mediaSrc": "assets/research/scout.jpg", "animate": "scout"},
            {"id": "a1", "kind": "visual", "title": "Everyone needs a scout", "sub": "Subtitle", "body": "Body",
             "notes": "", "layout": "center", "themeRole": "transition", "animate": "scout"},
            {"id": "a2", "kind": "visual", "title": "Everyone needs a scout", "sub": "Subtitle", "notes": "",
             "layout": "split-right", "themeRole": "transition", "animate": "scout",
             "mediaSrc": "assets/research/scout.jpg", "media": "Book"},
            {"id": "a3", "kind": "visual", "title": "Scout, not ostrich", "notes": "", "layout": "two-up",
             "themeRole": "transition", "animate": "scout",
             "mediaSrc": "assets/research/scout.jpg", "media": "Book",
             "mediaSrc2": "assets/research/ostrich.jpg", "media2": "Ostrich"},
            {"id": "av", "kind": "demo", "title": "Clip", "notes": "", "animate": "demo",
             "mediaSrc": "assets/clip.mp4", "media": "Demo"},
            {"id": "ad", "kind": "visual", "title": "Cone", "notes": "", "animate": "diag",
             "mediaSrc": "assets/diagrams/not-a-real-diagram.svg", "media": "Cone"},
            {"id": "adiv", "kind": "divider", "title": "Part two", "notes": "", "animate": "div"},
        ]
        out = subprocess.run(["node", str(ROOT / "tests" / "render-outline.mjs"), json.dumps(slides)],
                             capture_output=True, text=True, check=True, cwd=ROOT)
        number = 0
        for slide, js_outline in zip(slides, json.loads(out.stdout)):
            number += slide["kind"] == "divider"
            with self.subTest(slide=slide["id"]):
                self.assertEqual(outline(slide_markup(slide, number)), js_outline)


class HttpTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        self.deck = {"version": 2, "title": "Test", "slides": [
            {"id": "one", "kind": "text", "title": "One", "notes": "Notes"},
            {"id": "two", "kind": "visual", "title": "Two", "notes": ""},
        ]}
        (self.root / "slides.json").write_text(json.dumps(self.deck))
        (self.root / "editor.html").write_text("editor")
        self.server = SlideServer(("127.0.0.1", 0), self.root)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.directory.cleanup()

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        connection.request(method, path, body=body, headers=headers or {})
        response = connection.getresponse()
        data = response.read()
        connection.close()
        return response.status, data

    def test_api_roundtrip_conflict_and_cross_origin_guard(self):
        status, raw = self.request("GET", "/api/deck")
        self.assertEqual(status, 200)
        payload = json.loads(raw)
        rev_status, rev_raw = self.request("GET", "/api/deck/revision")
        self.assertEqual(rev_status, 200)
        self.assertEqual(json.loads(rev_raw), {"revision": payload["revision"]})
        payload["deck"]["slides"].reverse()
        status, raw = self.request("PUT", "/api/deck", json.dumps(payload))
        self.assertEqual(status, 200)
        saved = json.loads(raw)
        self.assertEqual(saved["deck"]["slides"][0]["id"], "two")
        rev_status, rev_raw = self.request("GET", "/api/deck/revision")
        self.assertEqual(rev_status, 200)
        self.assertEqual(json.loads(rev_raw), {"revision": saved["revision"]})
        conflict_status, conflict_raw = self.request("PUT", "/api/deck", json.dumps(payload))
        self.assertEqual(conflict_status, 409)
        conflict_body = json.loads(conflict_raw)
        self.assertEqual(conflict_body["revision"], saved["revision"])
        self.assertEqual(conflict_body["deck"]["slides"][0]["id"], "two")
        self.assertEqual(self.request("PUT", "/api/deck", json.dumps(payload),
                                      {"Origin": "https://example.com"})[0], 403)
        self.assertEqual(self.request("GET", "/api/deck/revision",
                                      headers={"Host": "evil.example:8766"})[0], 403)
        self.assertEqual(self.request("GET", "/.git/config")[0], 404)

    def test_asset_upload_and_root_route(self):
        self.assertEqual(self.request("GET", "/"), (200, b"editor"))
        content = b"fake-test-image"
        status, raw = self.request("POST", "/api/assets", content,
                                   {"X-Filename": "picture.png", "Content-Type": "image/png"})
        self.assertEqual(status, 201)
        url = json.loads(raw)["url"]
        self.assertEqual(self.request("GET", url), (200, content))
        self.assertEqual(self.request("POST", "/api/assets", b"bad",
                                     {"X-Filename": "bad.html"})[0], 400)

    def test_annotations_upsert_delete_and_stay_private(self):
        self.assertEqual(json.loads(self.request("GET", "/api/annotations")[1]), {"annotations": []})
        note = {"id": "a1", "comment": "Too big", "slideId": "one", "box": "title"}
        status, raw = self.request("POST", "/api/annotations", json.dumps({"annotations": [note]}))
        self.assertEqual(status, 200)
        edited = dict(note, comment="Smaller title")
        self.request("POST", "/api/annotations", json.dumps({"annotations": [edited, {"id": "a2", "comment": "x"}]}))
        saved = json.loads((self.root / "annotations.json").read_text())["annotations"]
        self.assertEqual([a["id"] for a in saved], ["a1", "a2"])
        self.assertEqual(saved[0]["comment"], "Smaller title")
        self.assertEqual(json.loads(self.request("DELETE", "/api/annotations/a1")[1])["annotations"][0]["id"], "a2")
        self.assertEqual(json.loads(self.request("DELETE", "/api/annotations")[1]), {"annotations": []})
        self.assertEqual(self.request("POST", "/api/annotations", json.dumps({"annotations": [{"comment": "no id"}]}))[0], 400)
        self.assertEqual(self.request("POST", "/api/annotations", json.dumps({"annotations": [note]}),
                                      {"Origin": "https://example.com"})[0], 403)
        self.assertEqual(self.request("GET", "/annotations.json")[0], 404)


if __name__ == "__main__":
    unittest.main()
