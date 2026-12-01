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
from theme import (PRESETS, SHAPES, SLOTS, THEME, _mix, decor_markup, inline_mark_markup, inline_mark_shape_of,
                   mark_shape_of, normalize_deck_theme, on_colour, ratio, resolve_deck_theme, scheme_palette,
                   theme_of, theme_vars)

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
    {"id": "slide-1-1", "kind": "title", "title": "Opening", "sub": "Maggie ✦ GitHub Next"},
    {"id": "ov", "kind": "divider", "title": "Override", "style": {"markShape": "print"}},
    {"id": "sp", "kind": "text", "title": "Slot paper", "background": "paper"},
    {"id": "si", "kind": "visual", "title": "Slot ink", "background": "ink"},
    {"id": "sa2", "kind": "text", "title": "Slot a2", "background": "a2"},
    {"id": "sa3", "kind": "text", "title": "Slot a3", "background": " A3 "},
    {"id": "cs-sub", "kind": "text", "layout": "cards", "title": "Theories", "sub": "Make them concrete"},
    {"id": "cs-nosub", "kind": "text", "layout": "cards", "title": "The tools"},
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
        self.assertIn('data-background-color="#F6F3EE"', markup)
        self.assertIn('style="--slide-bg: #F6F3EE;"', markup)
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
        self.assertEqual(spots["cs-sub"], "free")    # cards always uses the single headline-side mark
        self.assertEqual(spots["cs-nosub"], "free")
        margin = decor_markup(theme_of(SLIDES[0]))
        self.assertIn('class="theme-decor" aria-hidden="true"', margin)
        self.assertEqual(margin.count("<svg"), 1)
        self.assertIn('class="theme-mark is-margin"', margin)
        self.assertNotIn("<svg", decor_markup(theme_of(SLIDES[3])))
        self.assertIn('class="theme-mark is-label"', decor_markup(theme_of(SLIDES[2])))
        self.assertIn('class="theme-mark is-label"', decor_markup(theme_of(SLIDES[-2])))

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
                          f"--slide-label: {data['label']}; --slide-mark: {data['mark']}; "
                          f"--slide-small-mark: {data['smallMark']}; }}", css)
        self.assertIn("background: var(--slide-small-mark, var(--slide-mark));", css)
        self.assertIn("width: 73.92px", css)          # 112px at 1920 x 2/3 x 99%
        self.assertIn("width: 112px", css)            # asterisk: 112px at 1920 x 2/3 x 150%
        self.assertIn("width: 108.2667px", css)       # print: 112px at 1920 x 2/3 x 145%
        for shape in spec["shapes"]["set"]:
            self.assertIn(f".reveal section.mark-shape-{shape} .theme-mark.is-margin", css)
            self.assertIn(f".reveal section.mark-shape-{shape}.mark-sub .sub::before", css)
            self.assertIn(shape, THEME["decor"]["shapes"])
            for variant in ("margin", "label", "inline"):
                self.assertIn("<svg", THEME["decor"]["shapes"][shape][variant])
        self.assertIn("mask-size: 170.6667px", css)   # 256px tile at 1920 x 2/3
        self.assertIn("opacity: 0.3; mix-blend-mode: soft-light", css)
        self.assertIn("opacity: 0.108; mix-blend-mode: normal", css)
        for side in ("dark", "light"):
            head = (ROOT / "assets" / "theme" / f"grain-speckle-{side}.png").read_bytes()[:24]
            self.assertEqual(head[:8], b"\x89PNG\r\n\x1a\n")
            self.assertEqual((int.from_bytes(head[16:20]), int.from_bytes(head[20:24])), (256, 256))
        self.assertNotIn("#0f3b3a", re.sub(r"legacyBackgrounds[^\]]*\]", "", json.dumps(THEME)).lower())

    def test_all_three_star_shapes_distribute_deterministically_and_support_overrides(self):
        self.assertEqual(SHAPES, ("sawtooth", "asterisk", "print"))
        self.assertEqual(mark_shape_of({"id": "slide-1-1"}), "sawtooth")
        # Consecutive numbered slides and section dividers cycle through all three jig shapes.
        seq = [mark_shape_of({"id": f"slide-1-{n}"}) for n in range(1, 7)]
        self.assertEqual(seq, ["sawtooth", "asterisk", "print", "sawtooth", "asterisk", "print"])
        self.assertEqual({mark_shape_of({"id": f"section-{n}"}) for n in (2, 3, 4)}, set(SHAPES))
        # Explicit slide.style.markShape overrides the deterministic pick (and validates cleanly).
        self.assertEqual(mark_shape_of({"id": "slide-1-1", "style": {"markShape": "asterisk"}}), "asterisk")
        self.assertEqual(theme_of({"id": "slide-1-1", "kind": "divider", "style": {"markShape": "print"}})["markShape"], "print")
        # Inline star shape always differs from the slide's own mark shape.
        for shape in SHAPES:
            inline_shape = inline_mark_shape_of(shape)
            self.assertIn(inline_shape, SHAPES)
            self.assertNotEqual(inline_shape, shape)
            self.assertIn(f'is-shape-{inline_shape}', inline_mark_markup(inline_shape))
        # Validation accepts the 3 shapes and rejects unknown values.
        deck = {"version": 2, "title": "T", "slides": [{"id": "a", "kind": "text", "title": "A", "notes": ""}]}
        for shape in SHAPES:
            deck["slides"][0]["style"] = {"markShape": shape}
            validate(deck)
        for bad in ("star", "", 3, "Sawtooth"):
            deck["slides"][0]["style"] = {"markShape": bad}
            with self.assertRaises(ValueError):
                validate(deck)

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_give_the_same_theme_and_markup(self):
        script = ("import {themeOf, decorMarkup, inlineMarkShapeOf, inlineMarkMarkup} from './js/theme.js';"
                  "const slides = JSON.parse(process.argv[1]);"
                  "console.log(JSON.stringify(slides.map((s) => {"
                  "  const t = themeOf(s); const is = inlineMarkShapeOf(t.markShape);"
                  "  return {...t, decor: decorMarkup(t), inlineShape: is, inlineMarkup: inlineMarkMarkup(is)};"
                  "})));")
        out = subprocess.run(["node", "--input-type=module", "-e", script, json.dumps(SLIDES)],
                             cwd=ROOT, capture_output=True, text=True, check=True).stdout
        python = [{**theme_of(s), "decor": decor_markup(theme_of(s)),
                   "inlineShape": inline_mark_shape_of(theme_of(s)["markShape"]),
                   "inlineMarkup": inline_mark_markup(inline_mark_shape_of(theme_of(s)["markShape"]))}
                  for s in SLIDES]
        self.assertEqual(json.loads(out), python)

    def test_star_bullet_and_mark_css_tokens(self):
        theme_css = (ROOT / "css" / "theme.css").read_text()
        self.assertIn(".reveal section.theme { --mark-mask:", theme_css)
        for shape in SHAPES:
            self.assertIn(f".reveal section.mark-shape-{shape} {{ --mark-mask:", theme_css)
        self.assertIn("translate: calc(-50% + var(--box-x, 0px)) calc(-50% + var(--box-y, 0px));", theme_css)
        slides_css = (ROOT / "css" / "slides.css").read_text()
        self.assertIn(".reveal section.theme .body ul li::before", slides_css)
        self.assertIn("var(--slide-small-mark, var(--slide-mark))", slides_css)
        self.assertIn("var(--mark-mask)", slides_css)
        self.assertIn(".reveal .slides section.body-align-left .body", slides_css)
        self.assertIn(".reveal .slides section.mark-free:is(.layout-center:not(.align-left, .align-right), .align-center) .theme-mark.is-label", slides_css)


# deck.theme cases for JS/Python parity: presets, per-scheme palettes, legacy palette migration, slot/hex grounds, junk.
DECK_THEMES = [
    None, {}, {"preset": "default"},
    {"preset": "pine"}, {"preset": "stone", "grounds": {"title": "a3", "content": "a1"}},
    {"preset": "oxblood", "palette": {"paper": "#fafafa", "a2": "#123456"}, "grounds": {"section": "#0a1b2c"}},
    {"preset": "walnut", "palette": {"a2": "#87C3C4"}},
    {"preset": "pine", "palettes": {"walnut": {"a2": "#87C3C4"}, "pine": {"a1": "#336655"}, "stone": {"a3": "#cc9955"}}},
    {"preset": "default", "palettes": {"walnut": {"a2": "#87C3C4"}}},
    {"preset": "walnut", "palette": {"a2": "#112233"}, "palettes": {"walnut": {"a2": "#87C3C4", "paper": "#fbfaf7"}, "clay": {"ink": "#101010"}}},
    {"preset": "slate", "grounds": {"title": "paper", "section": "paper", "transition": "paper", "content": "ink", "diagram": "ink"}},
    {"palette": {"paper": "#1A1A1A"}}, {"preset": "desert", "grounds": {"diagram": "a2", "content": "#FFFFFF"}},
    {"grain": {"light": {"amount": 55, "light": 0, "blend": "multiply", "tint": "ink", "scale": 100}}},
    {"grain": {"light": {"amount": 30, "light": 10.8, "blend": "soft-light", "tint": "a1", "lightTint": "paper", "scale": 100}}},
    {"preset": "stone", "grain": {"light": {"amount": 48, "tint": "a3", "scale": 150}, "dark": {"light": 20, "lightTint": "a2", "blend": "normal", "scale": 75}}},
    {"smallMark": "a3"}, {"smallMark": "match"}, {"preset": "pine", "smallMark": "a1"},
    {"preset": "stone", "smallMark": "a3"}, {"preset": "stone", "grounds": {"content": "a2"}, "smallMark": "a2"},
    {"preset": "oxblood", "grounds": {"content": "a3"}},
    {"preset": "bogus", "palette": {"ink": "red", "zz": "#000000"}, "palettes": {"bogus": {"a1": "#111111"}, "pine": {"a1": "nope"}},
     "grounds": {"content": "a9", "nope": "ink"}, "smallMark": "bogus",
     "grain": {"light": {"amount": 150, "light": -5, "blend": "screen", "tint": "bad", "scale": 20}, "extra": {"amount": 50}}},
]


class DeckThemeTests(unittest.TestCase):
    def test_default_resolves_to_the_generated_theme(self):
        for theme in (None, {}, {"preset": "default"}, {"palette": {"ink": THEME["palette"]["ink"].lower()}}):
            resolved = resolve_deck_theme(theme)
            self.assertFalse(resolved["custom"])
            self.assertEqual(resolved["roles"], THEME["roles"])
            self.assertEqual(resolved["palette"], THEME["palette"])
        css = (ROOT / "css" / "theme.css").read_text()
        resolved = resolve_deck_theme(None)
        for key in ("visual", "demo"):
            self.assertIn(f"--{key}: {resolved['placeholders'][key]['bg']};", css)
            self.assertIn(f"--{key}-edge: {resolved['placeholders'][key]['edge']};", css)

    def test_theme_of_uses_the_resolved_scheme(self):
        pine = resolve_deck_theme({"preset": "pine", "grounds": {"content": "ink"}})
        theme = theme_of(SLIDES[2], pine)
        self.assertEqual(theme["background"], "#22271F")
        self.assertIn("on-dark", theme["classes"])
        self.assertIn("on-light", theme_of(SLIDES[2])["classes"])
        # A custom ground is untouched by the scheme.
        self.assertEqual(theme_of(SLIDES[9], pine)["background"], "#F6F3EE")
        self.assertIsNone(theme_of(SLIDES[9], pine)["slot"])
        # Palette slot backgrounds resolve dynamically against the active scheme, with missing a3 falling back to a1.
        for theme_spec, expected_a2, expected_ink, expected_a3 in (
            (None, THEME["palette"]["a2"], THEME["palette"]["ink"], THEME["palette"]["a3"]),
            ({"preset": "pine"}, "#A8AF8A", "#22271F", "#B98B47"),
            ({"preset": "oxblood"}, "#C9A66B", "#2A1D1B", "#7E9EA3"),
            ({"preset": "walnut", "palettes": {"walnut": {"a2": "#87C3C4"}}}, "#87C3C4", "#2B201A", "#998731"),
            ({"preset": "stone"}, "#B5AD9C", "#26231F", "#A4472B"),
        ):
            resolved = resolve_deck_theme(theme_spec)
            t_a2 = theme_of({"id": "x", "kind": "text", "background": "a2"}, resolved)
            t_ink = theme_of({"id": "y", "kind": "visual", "background": "ink"}, resolved)
            t_a3 = theme_of({"id": "z", "kind": "text", "background": "a3"}, resolved)
            self.assertEqual((t_a2["slot"], t_a2["background"], t_a2["custom"]), ("a2", expected_a2, True))
            self.assertEqual((t_ink["slot"], t_ink["background"], t_ink["custom"]), ("ink", expected_ink, True))
            self.assertEqual((t_a3["slot"], t_a3["background"], t_a3["custom"]), ("a3", expected_a3, True))

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_resolve_slot_backgrounds_identically_across_schemes(self):
        slot_slides = [
            {"id": f"s-{slot}", "kind": "text", "title": slot, "background": slot}
            for slot in SLOTS
        ]
        schemes = [None, {"preset": "pine"}, {"preset": "oxblood"}, {"preset": "stone"},
                   {"preset": "walnut", "palettes": {"walnut": {"a2": "#87C3C4"}}}]
        script = ("import {runtime, setActiveTheme, themeOf} from './js/theme.js';"
                  "const slides = JSON.parse(process.argv[1]); const schemes = JSON.parse(process.argv[2]);"
                  "console.log(JSON.stringify(schemes.map((th) => {"
                  "  setActiveTheme(runtime.resolveDeckTheme(th));"
                  "  return slides.map((s) => themeOf(s));"
                  "})));")
        out = subprocess.run(["node", "--input-type=module", "-e", script, json.dumps(slot_slides), json.dumps(schemes)],
                             cwd=ROOT, capture_output=True, text=True, check=True).stdout
        python = [[theme_of(s, resolve_deck_theme(th)) for s in slot_slides] for th in schemes]
        self.assertEqual(json.loads(out), python)

    def test_diagram_accents_always_exist_and_have_readable_text(self):
        for key in PRESETS:
            with self.subTest(preset=key):
                vars = dict(theme_vars(resolve_deck_theme({"preset": key})))
                palette = resolve_deck_theme({"preset": key})["palette"]
                self.assertEqual(vars["--theme-a3-fill"], palette.get("a3") or _mix(palette["a1"], palette["a2"], 0.45))
                for slot in ("a1", "a2", "a3"):
                    on = vars[f"--theme-on-{slot}"]
                    fill = vars["--theme-a3-fill"] if slot == "a3" else palette[slot]
                    self.assertIn(on, (palette["paper"], palette["ink"]))
                    self.assertGreaterEqual(ratio(on, fill), max(ratio(palette["paper"], fill), ratio(palette["ink"], fill)))
        stone = dict(theme_vars(resolve_deck_theme({"preset": "stone"})))
        self.assertNotIn("--theme-a3", stone)
        self.assertEqual(stone["--theme-a3-fill"], "#AC755E")

    def test_css_diagram_fallbacks_match_the_default_palette(self):
        # Without a deck.theme no --theme-on-* is emitted; css/slides.css falls back to these slots.
        css = (Path(__file__).resolve().parents[1] / "css" / "slides.css").read_text()
        palette = THEME["palette"]
        for slot, fallback in (("a1", "paper"), ("a2", "ink"), ("a3", "ink")):
            with self.subTest(slot=slot):
                self.assertIn(f"--diag-on-{slot}: var(--theme-on-{slot}, var(--theme-{fallback}));", css)
                self.assertEqual(on_colour(palette[slot], palette), palette[fallback])

    def test_per_scheme_palettes_survive_switching_and_migrate_legacy_palette(self):
        # Legacy flat palette maps onto the active preset without losing edits (e.g. Maggie's walnut teal).
        legacy = {"preset": "walnut", "palette": {"a2": "#87c3c4"}}
        normal = normalize_deck_theme(legacy)
        self.assertEqual(normal, {"preset": "walnut", "palettes": {"walnut": {"a2": "#87C3C4"}}})
        self.assertEqual(resolve_deck_theme(legacy)["palette"]["a2"], "#87C3C4")
        # Switching to pine and editing pine preserves walnut's edit; switching back restores it.
        on_pine = normalize_deck_theme({**normal, "preset": "pine", "palettes": {**normal["palettes"], "pine": {"a1": "#124433"}}})
        self.assertEqual(on_pine["palettes"], {"pine": {"a1": "#124433"}, "walnut": {"a2": "#87C3C4"}})
        self.assertEqual(scheme_palette("walnut", on_pine)["a2"], "#87C3C4")
        self.assertEqual(scheme_palette("pine", on_pine)["a1"], "#124433")
        back_walnut = resolve_deck_theme({**on_pine, "preset": "walnut"})
        self.assertEqual(back_walnut["palette"]["a2"], "#87C3C4")
        # Inactive-scheme edits leave the default scheme uncustomized for rendering.
        on_default = resolve_deck_theme({"preset": "default", "palettes": {"walnut": {"a2": "#87C3C4"}}})
        self.assertFalse(on_default["custom"])
        self.assertEqual(on_default["palette"], THEME["palette"])

    def test_grain_tuning_normalizes_resolves_and_emits_per_tone_vars(self):
        # All-default grain normalizes away so untouched decks stay clean.
        self.assertIsNone(normalize_deck_theme({
            "grain": {"light": {"amount": 30, "light": 10.8, "blend": "soft-light", "tint": "a1", "lightTint": "paper", "scale": 100}}
        }))
        # Light-only tuning sets custom=True without altering dark-slide defaults.
        tuned = {"grain": {"light": {"amount": 55, "light": 0, "blend": "multiply", "tint": "ink", "scale": 125}}}
        self.assertEqual(normalize_deck_theme(tuned), tuned)
        resolved = resolve_deck_theme(tuned)
        self.assertTrue(resolved["custom"])
        self.assertEqual(resolved["grain"], {"dark": THEME["palette"]["a1"], "light": THEME["palette"]["paper"]})
        vars_map = dict(theme_vars(resolved))
        self.assertEqual(vars_map["--grain-light-dark-opacity"], "0.55")
        self.assertEqual(vars_map["--grain-light-light-opacity"], "0")
        self.assertEqual(vars_map["--grain-light-blend"], "multiply")
        self.assertEqual(vars_map["--grain-light-dark-tint"], THEME["palette"]["ink"])
        self.assertEqual(vars_map["--grain-light-scale"], "213.3333px")
        self.assertEqual(vars_map["--grain-dark-dark-opacity"], "0.3")
        self.assertEqual(vars_map["--grain-dark-light-opacity"], "0.108")
        self.assertEqual(vars_map["--grain-dark-blend"], "soft-light")
        self.assertEqual(vars_map["--grain-dark-scale"], "170.6667px")
        # css/slides.css wires all per-tone grain properties under [data-deck-theme].
        css = (ROOT / "css" / "slides.css").read_text()
        for side in ("light", "dark"):
            for prop in ("scale", "dark-tint", "dark-opacity", "blend", "light-tint", "light-opacity"):
                self.assertIn(f"--grain-{side}-{prop}", css)

    def test_small_mark_defaults_to_a3_with_contrast_fallback_and_deck_override(self):
        default = resolve_deck_theme(None)
        # Roles where a3 (#E0A85A) has >= 1.5:1 contrast use a3; transition (sage #9CB9B7) has ~1.02:1 so falls back.
        for role in ("title", "section", "content", "diagram"):
            self.assertEqual(default["roles"][role]["smallMark"], THEME["palette"]["a3"], role)
        self.assertEqual(default["roles"]["transition"]["smallMark"], default["roles"]["transition"]["mark"])
        # On a ground equal to a3, smallMark falls back to the contrasting big mark instead of vanishing.
        on_a3 = resolve_deck_theme({"grounds": {"content": "a3"}})
        self.assertEqual(on_a3["roles"]["content"]["bg"], THEME["palette"]["a3"])
        self.assertEqual(on_a3["roles"]["content"]["smallMark"], on_a3["roles"]["content"]["mark"])
        self.assertNotEqual(on_a3["roles"]["content"]["smallMark"], THEME["palette"]["a3"])
        # Four-colour Stone & rust derives a3 via accent_fill when contrasting.
        stone = resolve_deck_theme({"preset": "stone"})
        self.assertEqual(stone["roles"]["title"]["smallMark"], "#AC755E")
        self.assertEqual(stone["roles"]["content"]["smallMark"], "#AC755E")
        # deck.theme.smallMark = 'match' matches each role's big mark; a palette slot overrides it when contrasting.
        matched = resolve_deck_theme({"smallMark": "match"})
        self.assertTrue(matched["custom"])
        self.assertEqual(matched["smallMark"], "match")
        for role in THEME["roleOrder"]:
            self.assertEqual(matched["roles"][role]["smallMark"], matched["roles"][role]["mark"], role)
        as_a1 = resolve_deck_theme({"smallMark": "a1"})
        self.assertEqual(as_a1["roles"]["content"]["smallMark"], THEME["palette"]["a1"])
        # Section ground IS a1, so smallMark='a1' falls back to the contrasting big mark there.
        self.assertEqual(as_a1["roles"]["section"]["smallMark"], as_a1["roles"]["section"]["mark"])
        self.assertIsNone(normalize_deck_theme({"smallMark": "a3"}))
        self.assertEqual(normalize_deck_theme({"smallMark": "match"}), {"smallMark": "match"})
        # theme_vars emits --role-<r>-small-mark for every role.
        vars_map = dict(theme_vars(matched))
        for role in THEME["roleOrder"]:
            self.assertEqual(vars_map[f"--role-{role}-small-mark"], matched["roles"][role]["smallMark"])

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_javascript_and_python_resolve_deck_themes_identically(self):
        script = ("import {runtime} from './js/theme.js';"
                  "const cases = JSON.parse(process.argv[1]);"
                  "const pick = (r) => ({preset: r.preset, name: r.name, custom: r.custom, palette: r.palette, grounds: r.grounds,"
                  " smallMark: r.smallMark, roles: r.roles, placeholders: r.placeholders, grain: r.grain, grainTuning: r.grainTuning});"
                  "console.log(JSON.stringify({presets: runtime.PRESETS, slots: runtime.SLOTS,"
                  " cases: cases.map((t) => { const r = runtime.resolveDeckTheme(t);"
                  " const strips = Object.fromEntries(Object.keys(runtime.PRESETS).map((k) => [k, runtime.schemePalette(k, t)]));"
                  " return {normal: runtime.normalizeDeckTheme(t), resolved: pick(r), vars: runtime.themeVars(r), strips}; })}));")
        out = subprocess.run(["node", "--input-type=module", "-e", script, json.dumps(DECK_THEMES)],
                             cwd=ROOT, capture_output=True, text=True, check=True).stdout
        js = json.loads(out)
        self.assertEqual(js["presets"], PRESETS)
        self.assertEqual(js["slots"], list(SLOTS))
        keys = ("preset", "name", "custom", "palette", "grounds", "smallMark", "roles", "placeholders", "grain", "grainTuning")
        for theme, case in zip(DECK_THEMES, js["cases"]):
            with self.subTest(theme=theme):
                resolved = resolve_deck_theme(theme)
                self.assertEqual(case["normal"], normalize_deck_theme(theme))
                self.assertEqual(case["resolved"], {k: resolved[k] for k in keys})
                self.assertEqual([tuple(v) for v in case["vars"]], theme_vars(resolved))
                self.assertEqual(case["strips"], {k: scheme_palette(k, theme) for k in PRESETS})


if __name__ == "__main__":
    unittest.main()
