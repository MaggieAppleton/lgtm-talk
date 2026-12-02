"""Deck migration, validation and revision-checked local persistence."""
import copy
import hashlib
import json
import math
import os
from pathlib import Path
import tempfile
import threading
from urllib.parse import urlsplit

from tree import validate_tree
from theme import (
    GRAIN_BLENDS, GRAIN_RANGES, GRAIN_SIDES,
    PRESETS as THEME_PRESETS, ROLES as THEME_ROLES, SHAPES as THEME_SHAPES, SLOTS as THEME_SLOTS,
    SMALL_MARK_CHOICES, is_ground, is_hex,
)

KINDS = {"title", "divider", "text", "visual", "demo"}
TEXT_FIELDS = {"title", "sub", "body", "notes", "media", "mediaSrc", "mediaType", "media2", "mediaSrc2", "mediaType2", "mediaCaption",
               "background", "html", "themeRole", "layout"}
# Mirrors LAYOUTS and HEADING_FONTS in js/slides.js. Absent means "stack" and "allo".
LAYOUTS = {"stack", "split-right", "split-left", "center", "media-only", "media-bleed", "media-overlay", "two-up", "cards"}
HEADING_FONTS = {"allo", "lyon", "family"}
ANIMATE_MAX = 40

# Per-slide fine tuning. Mirrors STYLE_NUMBERS, STYLE_CHOICES and BOX_RANGES in js/slides.js.
STYLE_NUMBERS = {"titleSize": (28, 160), "subSize": (14, 72), "bodySize": (14, 56), "splitRatio": (25, 75),
                 "mediaPad": (0, 120), "bodyOpacity": (20, 100), "copyOpacity": (20, 100), "bulletSize": (40, 100)}
STYLE_CHOICES = {
    "align": {"left", "center", "right"},
    "bodyAlign": {"left", "center", "right"},
    "valign": {"top", "center", "bottom"},
    "mediaFit": {"contain", "cover"},
    "titleFont": HEADING_FONTS,
    "bodyFont": HEADING_FONTS,
    "markShape": set(THEME_SHAPES),
    "smallMarkColor": set(THEME_SLOTS),
    "labelColor": set(THEME_SLOTS),
    "bodyColor": set(THEME_SLOTS),
    "mark": {"none"},
    "mediaStyle": {"framed"},
    "mediaEdge": {"bleed"},
}
STYLE_HEX = {"mediaBg"}
BOX_KEYS = {"title", "sub", "body", "media", "media2", "mark"}
BOX_RANGES = {"x": (-1280, 1280), "y": (-720, 720), "w": (120, 1280), "scale": (0.25, 2.5)}
# Deck-wide typography tuning. Mirrors HEADING_STYLE_RANGES, SUB_STYLE_RANGES and BODY_STYLE_RANGES in js/slides.js;
# weight must be a whole number.
HEADING_STYLE_RANGES = {"weight": (100, 900), "size": (36, 110), "tracking": (-0.06, 0.06), "leading": (0.85, 1.5)}
SUB_STYLE_RANGES = {"weight": (100, 900), "size": (14, 72), "tracking": (-0.06, 0.08), "leading": (0.95, 1.9)}
BODY_STYLE_RANGES = {"weight": (100, 900), "size": (14, 56), "tracking": (-0.06, 0.08), "leading": (0.95, 1.9)}
TYPE_ROLES = (
    ("headingFont", "headingStyle", HEADING_STYLE_RANGES, "heading"),
    ("subFont", "subStyle", SUB_STYLE_RANGES, "subheading"),
    ("bodyFont", "bodyStyle", BODY_STYLE_RANGES, "body"),
)


def in_range(value, bounds):
    """A finite number (not a bool) inside closed bounds."""
    return (isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)
            and bounds[0] <= value <= bounds[1])


def role_value_ok(ranges, key, value):
    """A valid deck typography style value: in range, and a whole number for weight (as Number.isInteger in JS)."""
    return in_range(value, ranges[key]) and (key != "weight" or float(value).is_integer())


def heading_value_ok(key, value):
    return role_value_ok(HEADING_STYLE_RANGES, key, value)


def sub_value_ok(key, value):
    return role_value_ok(SUB_STYLE_RANGES, key, value)


def body_value_ok(key, value):
    return role_value_ok(BODY_STYLE_RANGES, key, value)


def validate_role_style(deck, field, ranges, label):
    if field not in deck:
        return
    style = deck[field]
    if not isinstance(style, dict):
        raise ValueError(f"Deck {label} style must be an object.")
    for key, value in style.items():
        if key not in ranges:
            raise ValueError(f"Deck {label} style has an unknown setting: {str(key)[:40]}.")
        if not role_value_ok(ranges, key, value):
            low, high = ranges[key]
            kind = "a whole number" if key == "weight" else "a number"
            raise ValueError(f"Deck {label} style {key} must be {kind} from {low} to {high}.")


def validate_heading_style(deck):
    validate_role_style(deck, "headingStyle", HEADING_STYLE_RANGES, "heading")


def validate_sub_style(deck):
    validate_role_style(deck, "subStyle", SUB_STYLE_RANGES, "subheading")


def validate_body_style(deck):
    validate_role_style(deck, "bodyStyle", BODY_STYLE_RANGES, "body")


def validate_grain(grain):
    """deck.theme.grain: optional per-tone (`light`, `dark`) grain tuning objects."""
    if not isinstance(grain, dict):
        raise ValueError("Deck theme grain must be an object.")
    for side, settings in grain.items():
        if side not in GRAIN_SIDES:
            raise ValueError(f"Deck theme grain has an unknown side: {str(side)[:40]}.")
        if not isinstance(settings, dict):
            raise ValueError(f"Deck theme grain {side} must be an object.")
        for key, value in settings.items():
            if key in GRAIN_RANGES:
                if not in_range(value, GRAIN_RANGES[key]):
                    low, high = GRAIN_RANGES[key]
                    raise ValueError(f"Deck theme grain {side} {key} must be a number from {low} to {high}.")
            elif key == "blend":
                if not isinstance(value, str) or value not in GRAIN_BLENDS:
                    raise ValueError(f"Deck theme grain {side} blend must be one of {', '.join(GRAIN_BLENDS)}.")
            elif key in {"tint", "lightTint"}:
                if not isinstance(value, str) or value not in THEME_SLOTS:
                    raise ValueError(f"Deck theme grain {side} {key} must be one of {', '.join(THEME_SLOTS)}.")
            else:
                raise ValueError(f"Deck theme grain {side} has an unknown setting: {str(key)[:40]}.")


def validate_theme(deck):
    """deck.theme: an optional preset, per-scheme palette overrides (or legacy flat palette), role grounds and grain."""
    if "theme" not in deck:
        return
    theme = deck["theme"]
    if not isinstance(theme, dict):
        raise ValueError("Deck theme must be an object.")
    for key in theme:
        if key not in {"preset", "palette", "palettes", "grounds", "grain", "smallMark"}:
            raise ValueError(f"Deck theme has an unknown setting: {str(key)[:40]}.")
    if "preset" in theme and (not isinstance(theme["preset"], str) or theme["preset"] not in THEME_PRESETS):
        raise ValueError(f"Deck theme preset must be one of {', '.join(THEME_PRESETS)}.")
    if "smallMark" in theme and (not isinstance(theme["smallMark"], str) or theme["smallMark"] not in SMALL_MARK_CHOICES):
        raise ValueError(f"Deck theme smallMark must be one of {', '.join(SMALL_MARK_CHOICES)}.")
    for key, allowed, check, kind in (("palette", THEME_SLOTS, is_hex, "a #RRGGBB colour"),
                                      ("grounds", THEME_ROLES, is_ground,
                                       f"one of {', '.join(THEME_SLOTS)} or a #RRGGBB colour")):
        if key not in theme:
            continue
        value = theme[key]
        if not isinstance(value, dict):
            raise ValueError(f"Deck theme {key} must be an object.")
        for name, colour in value.items():
            if name not in allowed:
                raise ValueError(f"Deck theme {key} has an unknown entry: {str(name)[:40]}.")
            if not check(colour):
                raise ValueError(f"Deck theme {key} {name} must be {kind}.")
    if "palettes" in theme:
        palettes = theme["palettes"]
        if not isinstance(palettes, dict):
            raise ValueError("Deck theme palettes must be an object.")
        for preset_name, slots in palettes.items():
            if preset_name not in THEME_PRESETS:
                raise ValueError(f"Deck theme palettes has an unknown preset: {str(preset_name)[:40]}.")
            if not isinstance(slots, dict):
                raise ValueError(f"Deck theme palettes {preset_name} must be an object.")
            for name, colour in slots.items():
                if name not in THEME_SLOTS:
                    raise ValueError(f"Deck theme palettes {preset_name} has an unknown entry: {str(name)[:40]}.")
                if not is_hex(colour):
                    raise ValueError(f"Deck theme palettes {preset_name} {name} must be a #RRGGBB colour.")
    if "grain" in theme:
        validate_grain(theme["grain"])


def validate_tweaks(slide, label):
    if "style" in slide:
        style = slide["style"]
        if not isinstance(style, dict):
            raise ValueError(f"{label} style must be an object.")
        for key, value in style.items():
            if key in STYLE_NUMBERS:
                if not in_range(value, STYLE_NUMBERS[key]):
                    low, high = STYLE_NUMBERS[key]
                    raise ValueError(f"{label} style {key} must be a number from {low} to {high}.")
            elif key in STYLE_CHOICES:
                if not isinstance(value, str) or value not in STYLE_CHOICES[key]:
                    raise ValueError(f"{label} style {key} must be one of {', '.join(sorted(STYLE_CHOICES[key]))}.")
            elif key in STYLE_HEX:
                if not is_ground(value):
                    raise ValueError(f"{label} style {key} must be one of {', '.join(THEME_SLOTS)} or a #RRGGBB colour.")
            else:
                raise ValueError(f"{label} style has an unknown setting: {str(key)[:40]}.")
    if "boxes" in slide:
        boxes = slide["boxes"]
        if not isinstance(boxes, dict):
            raise ValueError(f"{label} boxes must be an object.")
        for key, box in boxes.items():
            if key not in BOX_KEYS:
                raise ValueError(f"{label} boxes has an unknown element: {str(key)[:40]}.")
            if not isinstance(box, dict):
                raise ValueError(f"{label} box {key} must be an object.")
            for prop, value in box.items():
                if prop not in BOX_RANGES:
                    raise ValueError(f"{label} box {key} has an unknown setting: {str(prop)[:40]}.")
                if not in_range(value, BOX_RANGES[prop]):
                    low, high = BOX_RANGES[prop]
                    raise ValueError(f"{label} box {key} {prop} must be a number from {low} to {high}.")


def migrate(data):
    """Flatten the original section-based source, including its implicit dividers."""
    if isinstance(data, dict):
        return copy.deepcopy(data)
    if not isinstance(data, list) or not data:
        raise ValueError("Expected a deck or a non-empty list of sections.")
    slides = []
    for number, section in enumerate(data, 1):
        if not isinstance(section, dict) or not isinstance(section.get("slides"), list):
            raise ValueError("Each section must contain slides.")
        divider = {
            "id": f"section-{number}", "kind": "divider", "title": section["section"],
            "sub": str(number), "notes": f"Section {number}.", "background": "#0f3b3a",
        }
        if number > 1:
            slides.append(divider)
        for index, original in enumerate(section["slides"]):
            slide = copy.deepcopy(original)
            slide.setdefault("id", f"slide-{number}-{index + 1}")
            slide.setdefault("notes", "")
            slides.append(slide)
            if number == 1 and slide["kind"] == "title":
                slides.append(copy.deepcopy(divider))
    return {"version": 2, "title": slides[0]["title"], "slides": slides}


def validate(deck):
    if not isinstance(deck, dict) or deck.get("version") != 2:
        raise ValueError("Deck version must be 2.")
    if not isinstance(deck.get("title"), str):
        raise ValueError("Deck title must be text.")
    for font_field, style_field, ranges, label in TYPE_ROLES:
        if font_field in deck and (not isinstance(deck[font_field], str) or deck[font_field] not in HEADING_FONTS):
            raise ValueError(f"Deck {label} font must be allo, lyon or family, or absent for Allo.")
        validate_role_style(deck, style_field, ranges, label)
    validate_theme(deck)
    slides = deck.get("slides")
    if not isinstance(slides, list) or not 1 <= len(slides) <= 1000:
        raise ValueError("A deck must have between 1 and 1,000 slides.")
    ids = set()
    for index, slide in enumerate(slides):
        label = f"Slide {index + 1}"
        if not isinstance(slide, dict):
            raise ValueError(f"{label} must be an object.")
        slide_id = slide.get("id")
        if not isinstance(slide_id, str) or not slide_id or len(slide_id) > 160 or slide_id in ids:
            raise ValueError(f"{label} must have a unique, non-empty id.")
        ids.add(slide_id)
        if not isinstance(slide.get("kind"), str) or slide["kind"] not in KINDS:
            raise ValueError(f"{label} has an unknown layout.")
        if not isinstance(slide.get("title"), str) or not isinstance(slide.get("notes"), str):
            raise ValueError(f"{label} title and notes must be text.")
        for field in TEXT_FIELDS & slide.keys():
            if not isinstance(slide[field], str) or len(slide[field]) > 1_000_000:
                raise ValueError(f"{label} {field} must be text under 1 MB.")
        if "themeRole" in slide and slide["themeRole"] not in THEME_ROLES:
            raise ValueError(f"{label} theme role must be one of {', '.join(THEME_ROLES)}, or absent for Auto.")
        if "layout" in slide and slide["layout"] not in LAYOUTS:
            raise ValueError(f"{label} layout must be one of {', '.join(sorted(LAYOUTS))}, or absent for stack.")
        if "hideText" in slide and not isinstance(slide["hideText"], bool):
            raise ValueError(f"{label} hideText must be true or false.")
        if "animate" in slide:
            animate = slide["animate"]
            if not isinstance(animate, bool) and (
                    not isinstance(animate, str) or not 1 <= len(animate) <= ANIMATE_MAX
                    or animate != animate.strip() or any(ord(c) < 32 or ord(c) == 127 for c in animate)):
                raise ValueError(f"{label} animate must be true, false, or non-empty text up to {ANIMATE_MAX} characters.")
        validate_tweaks(slide, label)
        validate_tree(slide, label)
        for slot in ("", "2"):
            if slide.get(f"mediaType{slot}") and slide[f"mediaType{slot}"] not in {"image", "video"}:
                raise ValueError(f"{label} media type must be image or video.")
            source = slide.get(f"mediaSrc{slot}", "")
            if source:
                if urlsplit(source).scheme.lower() not in {"", "https", "http"} or source.startswith("//"):
                    raise ValueError(f"{label} media must use a relative path or an HTTP(S) URL.")
    json.dumps(deck, allow_nan=False)
    return deck


def encode(deck):
    return (json.dumps(deck, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode()


def atomic_write(path, content):
    """Replace one file only after the complete contents have reached disk."""
    path = Path(path)
    descriptor, name = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(descriptor, "wb") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


class ConflictError(Exception):
    def __init__(self, revision, deck=None):
        super().__init__("The deck changed elsewhere. Reload before saving again; export your edits first.")
        self.revision = revision
        self.deck = deck


class DeckStore:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.path = self.root / "slides.json"
        self.lock = threading.RLock()

    def revision(self):
        with self.lock:
            return hashlib.sha256(self.path.read_bytes()).hexdigest()

    def read(self):
        with self.lock:
            raw = self.path.read_bytes()
            deck = migrate(json.loads(raw))
            validate(deck)
            return {"deck": deck, "revision": hashlib.sha256(raw).hexdigest()}

    def save(self, deck, revision):
        from build import render
        validate(deck)
        content = encode(deck)
        page = render(deck).encode()
        with self.lock:
            current = self.read()
            if revision != current["revision"]:
                raise ConflictError(current["revision"], current["deck"])
            output = self.root / "index.html"
            old_page = output.read_bytes() if output.exists() else None
            # The source is the commit point. Roll back generated HTML if it fails.
            atomic_write(output, page)
            try:
                atomic_write(self.path, content)
            except OSError:
                if old_page is None:
                    output.unlink(missing_ok=True)
                else:
                    atomic_write(output, old_page)
                raise
            return {"deck": copy.deepcopy(deck), "revision": hashlib.sha256(content).hexdigest()}
