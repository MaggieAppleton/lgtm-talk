"""Theme roles, legacy versus custom grounds, and JS/Python parity (see docs/palette.md)."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from build import slide_markup
from deck import validate
from theme import THEME, decor_markup, theme_of

SLIDES = [
    {"id": "t", "kind": "title", "title": "Talk", "sub": "Maggie", "background": "#ffffff"},
    {"id": "d", "kind": "divider", "title": "Part", "sub": "2", "background": "#0f3b3a"},
    {"id": "x", "kind": "text", "title": "Words"},
    {"id": "xs", "kind": "text", "title": "Words", "sub": "A subtitle"},
    {"id": "v", "kind": "visual", "title": "Picture", "media": "A chart"},
    {"id": "m", "kind": "demo", "title": "Clip", "mediaSrc": "assets/a.mp4", "media": "Alt"},
    {"id": "h", "kind": "text", "title": "Frame", "html": "<svg></svg>", "media": "Not a tag"},
    {"id": "tr", "kind": "text", "title": "Next", "themeRole": "transition"},
    {"id": "cs", "kind": "divider", "title": "Part", "themeRole": "content"},
    {"id": "c1", "kind": "text", "title": "Custom", "background": " #F6F3EE "},
    {"id": "c2", "kind": "title", "title": "Bad colour", "background": "not-a-colour"},
    {"id": "w", "kind": "visual", "title": "Upper white", "background": "WHITE"},
]


class ThemeTests(unittest.TestCase):
    def test_default_roles_follow_layout_and_theme_role_overrides(self):
        roles = {s["id"]: theme_of(s)["role"] for s in SLIDES}
        self.assertEqual(roles["t"], "title")
        self.assertEqual(roles["d"], "section")
        self.assertEqual(roles["x"], "content")
        self.assertEqual(roles["v"], "diagram")
        self.assertEqual(roles["m"], "diagram")
        self.assertEqual(roles["h"], "diagram")  # custom HTML on a text slide
        self.assertEqual(roles["tr"], "transition")
        self.assertEqual(roles["cs"], "content")
        self.assertEqual(theme_of({"kind": "text", "themeRole": "bogus"})["role"], "content")

    def test_theme_role_is_validated(self):
        deck = {"version": 2, "title": "T", "slides": [{"id": "a", "kind": "text", "title": "A", "notes": ""}]}
        for role in THEME["roleOrder"]:
            deck["slides"][0]["themeRole"] = role
            validate(deck)
        for bad in ("Title", "", "auto", 3):
            deck["slides"][0]["themeRole"] = bad
            with self.assertRaises(ValueError):
                validate(deck)

    def test_legacy_defaults_take_the_role_ground_and_real_custom_grounds_survive(self):
        roles = THEME["roles"]
        title = theme_of(SLIDES[0])
        self.assertFalse(title["custom"])
        self.assertEqual(title["background"], roles["title"]["bg"])
        self.assertIn("on-dark", title["classes"])
        self.assertEqual(theme_of(SLIDES[1])["background"], roles["section"]["bg"])
        self.assertEqual(theme_of(SLIDES[11])["background"], roles["diagram"]["bg"])
        custom = theme_of(SLIDES[9])
        self.assertTrue(custom["custom"])
        self.assertEqual(custom["background"], "#F6F3EE")
        self.assertIn("custom-bg", custom["classes"])
        markup = slide_markup({**SLIDES[9], "notes": ""})
        self.assertIn('data-background-color="#F6F3EE" style="--slide-bg: #F6F3EE;"', markup)
        # Clearing the custom colour falls back to the role.
        cleared = {k: v for k, v in SLIDES[9].items() if k != "background"}
        self.assertEqual(theme_of(cleared)["background"], roles["content"]["bg"])
        self.assertNotIn("style=", slide_markup({**cleared, "notes": ""}))

    def test_marks_sit_in_the_margin_or_beside_a_label(self):
        spots = {s["id"]: theme_of(s)["spot"] for s in SLIDES}
        self.assertEqual([spots[k] for k in ("t", "d", "tr")], ["margin"] * 3)
        self.assertEqual(spots["xs"], "sub")
        self.assertEqual(spots["v"], "tag")
        self.assertEqual(spots["x"], "free")
        self.assertEqual(spots["m"], "free")  # real media: no placeholder tag
        self.assertEqual(spots["h"], "free")  # custom HTML wins over the placeholder
        margin = decor_markup(theme_of(SLIDES[0]))
        self.assertIn('class="theme-decor" aria-hidden="true"', margin)
        self.assertEqual(margin.count("<svg"), 1)
        self.assertIn('class="theme-mark is-margin"', margin)
        self.assertNotIn("<svg", decor_markup(theme_of(SLIDES[3])))
        self.assertIn('class="theme-mark is-label"', decor_markup(theme_of(SLIDES[2])))

    def test_custom_background_cannot_add_css_declarations(self):
        markup = slide_markup({"id": "c", "kind": "text", "title": "Custom", "notes": "",
                               "background": "red; position: fixed; inset: 0"})
        self.assertIn('data-background-color="red; position: fixed; inset: 0"', markup)
        self.assertNotIn('style="--slide-bg:', markup)

    def test_generated_theme_matches_the_approved_choice(self):
        spec = json.loads((ROOT / "theme" / "spec.json").read_text())
        self.assertEqual(THEME["spec"], spec)
        palette = spec["palette"]
        for role, choice in spec["roles"].items():
            data = THEME["roles"][role]
            self.assertEqual((data["bg"], data["fg"], data["label"]),
                             (palette[choice["ground"]], palette[choice["text"]], palette[choice["label"]]), role)
        css = (ROOT / "css" / "theme.css").read_text()
        for role, data in THEME["roles"].items():
            self.assertIn(f".reveal section.role-{role} {{ --slide-bg: {data['bg']}; --slide-fg: {data['fg']}; "
                          f"--slide-label: {data['label']}; --slide-mark: {data['mark']}; }}", css)
        self.assertIn("width: 73.92px", css)          # 112px at 1920 x 2/3 x 99%
        self.assertIn("mask-size: 170.6667px", css)   # 256px tile at 1920 x 2/3
        self.assertIn("opacity: 0.3; mix-blend-mode: soft-light", css)
        self.assertIn("opacity: 0.108; mix-blend-mode: normal", css)
        for side in ("dark", "light"):
            head = (ROOT / "assets" / "theme" / f"grain-speckle-{side}.png").read_bytes()[:24]
            self.assertEqual(head[:8], b"\x89PNG\r\n\x1a\n")
            self.assertEqual((int.from_bytes(head[16:20]), int.from_bytes(head[20:24])), (256, 256))
        self.assertNotIn("#0f3b3a", re.sub(r"legacyBackgrounds[^\]]*\]", "", json.dumps(THEME)).lower())

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_give_the_same_theme_and_markup(self):
        script = ("import {themeOf, decorMarkup} from './js/theme.js';"
                  "const slides = JSON.parse(process.argv[1]);"
                  "console.log(JSON.stringify(slides.map((s) => { const t = themeOf(s); return {...t, decor: decorMarkup(t)}; })));")
        out = subprocess.run(["node", "--input-type=module", "-e", script, json.dumps(SLIDES)],
                             cwd=ROOT, capture_output=True, text=True, check=True).stdout
        python = [{**theme_of(s), "decor": decor_markup(theme_of(s))} for s in SLIDES]
        self.assertEqual(json.loads(out), python)


if __name__ == "__main__":
    unittest.main()
