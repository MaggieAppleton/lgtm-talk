"""Slide theme roles for build.py. Mirrors theme_of() and decor_markup() in js/theme.js.

Palette data is generated into js/theme-data.js by theme/build.mjs; this module reads the same file, so
JavaScript and Python share one source. Colours for custom grounds are computed in the browser by
js/theme-runtime.js, in the editor and in the generated index.html alike.
"""
import json
from pathlib import Path

DATA_PATH = Path(__file__).resolve().parent / "js" / "theme-data.js"


def _load():
    text = DATA_PATH.read_text()
    start = text.index("=", text.index("globalThis.DECK_THEME")) + 1
    return json.loads(text[start:].strip().rstrip(";"))


THEME = _load()
ROLES = tuple(THEME["roleOrder"])
LEGACY_BACKGROUNDS = frozenset(THEME["legacyBackgrounds"])


def is_legacy_background(value):
    return str(value or "").strip().lower() in LEGACY_BACKGROUNDS


def default_role(slide):
    kind = slide.get("kind")
    if kind == "title":
        return "title"
    if kind == "divider":
        return "section"
    if kind in {"visual", "demo"} or slide.get("html"):
        return "diagram"
    return "content"


def role_of(slide):
    role = slide.get("themeRole")
    return role if role in ROLES else default_role(slide)


def mark_spot(slide, role):
    kind = slide.get("kind")
    if THEME["roles"][role]["use"] == "layout":
        return "margin"
    if slide.get("sub") and kind != "divider":
        return "sub"
    if kind != "divider" and not slide.get("html") and not slide.get("mediaSrc") and slide.get("media"):
        return "tag"
    return "free"


def theme_of(slide):
    role = role_of(slide)
    raw = slide.get("background")
    raw = raw.strip() if isinstance(raw, str) else ""
    custom = bool(raw) and not is_legacy_background(raw)
    defaults = THEME["roles"][role]
    spot = mark_spot(slide, role)
    tone = "custom-bg" if custom else ("on-dark" if defaults["dark"] else "on-light")
    return {
        "role": role,
        "custom": custom,
        "background": raw if custom else defaults["bg"],
        "spot": spot,
        "classes": ["theme", f"role-{role}", f"mark-{spot}", tone],
    }


def decor_markup(theme):
    marks = {"margin": THEME["decor"]["margin"], "free": THEME["decor"]["label"]}.get(theme["spot"], "")
    return (f'<div class="theme-decor" aria-hidden="true"><div class="theme-marks">{marks}</div>'
            '<div class="theme-grain is-dark"></div><div class="theme-grain is-light"></div></div>')
