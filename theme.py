"""Slide theme roles for build.py. Mirrors theme_of() and decor_markup() in js/theme.js.

Palette data is generated into js/theme-data.js by theme/build.mjs; this module reads the same file, so
JavaScript and Python share one source. Colours for custom grounds are computed in the browser by
js/theme-runtime.js, in the editor and in the generated index.html alike.
"""
import json
import math
from pathlib import Path
import re

DATA_PATH = Path(__file__).resolve().parent / "js" / "theme-data.js"


def _load():
    text = DATA_PATH.read_text()
    start = text.index("=", text.index("globalThis.DECK_THEME")) + 1
    return json.loads(text[start:].strip().rstrip(";"))


THEME = _load()
ROLES = tuple(THEME["roleOrder"])
SHAPES = tuple(THEME.get("shapeOrder") or ("sawtooth",))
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
    style = slide.get("style")
    if isinstance(style, dict) and style.get("mark") == "none":
        return "none"
    if THEME["roles"][role]["use"] == "layout":
        return "margin"
    if slide.get("layout") == "cards" and kind != "divider":
        return "free"
    if THEME["roles"][role]["use"] == "none":
        boxes = slide.get("boxes")
        tree = slide.get("tree")
        placed = ((isinstance(boxes, dict) and isinstance(boxes.get("mark"), dict))
                  or (isinstance(tree, dict) and isinstance(tree.get("mark"), dict)))
        return "free" if placed and kind != "divider" else "none"
    if slide.get("sub") and kind != "divider":
        return "sub"
    if kind != "divider" and not slide.get("html") and not slide.get("mediaSrc") and slide.get("media"):
        return "tag"
    return "free"


def mark_shape_of(slide):
    """Deterministically pick a jig star shape by slide id unless slide.style.markShape overrides it."""
    style = slide.get("style")
    custom = style.get("markShape") if isinstance(style, dict) else None
    if custom in SHAPES:
        return custom
    total = sum(ord(ch) for ch in str(slide.get("id") or ""))
    return SHAPES[total % len(SHAPES)]


def inline_mark_shape_of(shape):
    """Inline star shape for ✦ in subtitles: always distinct from the slide's corner/label mark."""
    if len(SHAPES) < 2:
        return SHAPES[0]
    index = SHAPES.index(shape) if shape in SHAPES else 0
    return SHAPES[(index + len(SHAPES) - 1) % len(SHAPES)]


def inline_mark_markup(shape):
    shapes = THEME["decor"].get("shapes") or {}
    return (shapes.get(shape) or shapes.get(SHAPES[0]) or {}).get("inline", "")


def resolve_slot(slot, theme=None, role="content"):
    if not isinstance(slot, str) or slot not in SLOTS:
        return None
    data = theme or THEME
    palette = data.get("palette") or {}
    return palette.get(slot) or palette.get("a1") or (data.get("roles") or {}).get(role, {}).get("bg") or palette.get("paper")


def theme_of(slide, theme=None):
    """`theme` is a resolved deck theme (resolve_deck_theme); absent, the generated default."""
    theme = theme or THEME
    role = role_of(slide)
    raw = slide.get("background")
    raw = raw.strip() if isinstance(raw, str) else ""
    lower = raw.lower()
    slot = lower if lower in SLOTS else None
    custom = bool(slot) or (bool(raw) and not is_legacy_background(raw))
    defaults = theme["roles"][role]
    background = (resolve_slot(slot, theme, role) or defaults["bg"]) if slot else (raw if custom else defaults["bg"])
    spot = mark_spot(slide, role)
    mark_shape = mark_shape_of(slide)
    tone = "custom-bg" if custom else ("on-dark" if defaults["dark"] else "on-light")
    return {
        "role": role,
        "custom": custom,
        "slot": slot,
        "background": background,
        "spot": spot,
        "markShape": mark_shape,
        "classes": ["theme", f"role-{role}", f"mark-{spot}", f"mark-shape-{mark_shape}", tone],
    }


def decor_markup(theme):
    shapes = (THEME["decor"].get("shapes") or {}).get(theme.get("markShape")) or THEME["decor"]
    marks = {"margin": shapes["margin"], "free": shapes["label"]}.get(theme["spot"], "")
    return (f'<div class="theme-decor" aria-hidden="true"><div class="theme-bg"></div><div class="theme-marks">{marks}</div>'
            '<div class="theme-grain is-dark"></div><div class="theme-grain is-light"></div></div>')


# ---- Deck colour schemes (deck.theme) ----
# Mirrors PRESETS, normalizeDeckTheme(), resolveDeckTheme() and themeVars() in js/theme-runtime.js.
SLOTS = ("paper", "ink", "a1", "a2", "a3")
PALETTE_SLOTS = SLOTS
SMALL_MARK_CHOICES = ("match", *SLOTS)


def _pal(paper, ink, a1, a2, a3=None):
    out = {"paper": paper, "ink": ink, "a1": a1, "a2": a2}
    if a3:
        out["a3"] = a3
    return out


PRESETS = {
    "default": {"name": "Walnut & sage", "palette": None},
    "clay": {"name": "Clay & sage", "palette": _pal("#ECE2CC", "#2E211B", "#9E4F26", "#9CB9B7", "#C7935B")},
    "pine": {"name": "Pine & lichen", "palette": _pal("#ECE9DD", "#22271F", "#44513D", "#A8AF8A", "#B98B47")},
    "aubergine": {"name": "Aubergine & ochre", "palette": _pal("#ECE6E0", "#29252B", "#54465A", "#9E9AA8", "#C29548")},
    "stone": {"name": "Stone & rust", "palette": _pal("#E6E1D6", "#26231F", "#A4472B", "#B5AD9C")},
    "oxblood": {"name": "Oxblood & cream", "palette": _pal("#EFE4CF", "#2A1D1B", "#6E2420", "#C9A66B", "#7E9EA3")},
    "slate": {"name": "Slate & clay", "palette": _pal("#E9E6DF", "#1F2428", "#3F5566", "#B8643F", "#C9B99A")},
    "olive": {"name": "Mustard & olive", "palette": _pal("#F1E7C9", "#2B2718", "#5E5A2C", "#B8932F", "#8A4B2E")},
    "walnut": {"name": "Walnut & teal", "palette": _pal("#EDE3D0", "#2B201A", "#673C34", "#5D8E99", "#998731")},
    "desert": {"name": "Wet clay & pollen", "palette": _pal("#F2EBDD", "#2E2A22", "#894C29", "#E0A85A", "#666A57")},
}
STRICT_HEX = re.compile(r"#[0-9a-fA-F]{6}")


def is_hex(value):
    return isinstance(value, str) and STRICT_HEX.fullmatch(value) is not None


def is_ground(value):
    return value in SLOTS or is_hex(value)


def norm_hex(value):
    s = str(value or "").strip().lstrip("#")
    if re.fullmatch(r"[0-9a-fA-F]{3}", s):
        s = "".join(c * 2 for c in s)
    return f"#{s.upper()}" if re.fullmatch(r"[0-9a-fA-F]{6}", s) else None


def lum(hex_colour):
    def channel(i):
        x = int(hex_colour[i:i + 2], 16) / 255
        return x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)


def ratio(a, b):
    x, y = sorted((lum(a), lum(b)), reverse=True)
    return (x + 0.05) / (y + 0.05)


def _mix(a, b, t):
    def channel(i):
        return math.floor(int(a[i:i + 2], 16) * (1 - t) + int(b[i:i + 2], 16) * t + 0.5)
    return "#" + "".join(f"{channel(i):02X}" for i in (1, 3, 5))


def accent_fill(palette):
    """The third accent for diagrams and small marks: a3, or a1 and a2 mixed on a four-colour palette."""
    if not palette:
        return None
    if palette.get("a3"):
        return norm_hex(palette["a3"])
    a1 = norm_hex(palette.get("a1"))
    a2 = norm_hex(palette.get("a2"))
    return _mix(a1, a2, 0.45) if a1 and a2 else None


def colours(bg, palette):
    """The jig's contrast rules, as colours() in js/theme-runtime.js (hex grounds only)."""
    ground = norm_hex(bg)
    if not ground:
        return None
    fg = sorted([palette["paper"], palette["ink"]], key=lambda c: -ratio(c, ground))[0]
    accents = [norm_hex(palette[k]) for k in ("a1", "a2", "a3") if palette.get(k)]
    accents = [c for c in accents if c and c != ground]
    label = next((c for c in accents if ratio(c, ground) >= 3.5), fg)
    marks = sorted([c for c in accents if ratio(c, ground) >= 1.5], key=lambda c: -ratio(c, ground)) + [fg]
    a3 = accent_fill(palette)
    small_mark = a3 if a3 and a3 != ground and ratio(a3, ground) >= 1.5 else marks[0]
    return {"bg": ground, "fg": fg, "label": label, "mark": marks[0], "smallMark": small_mark,
            "marks": marks, "dark": lum(ground) < 0.32}


def _pick_small_mark(choice, c, mark, palette):
    if choice == "match":
        return mark
    slot = accent_fill(palette) if not choice or choice == "a3" else norm_hex(palette.get(choice))
    return slot if slot and slot != c["bg"] and ratio(slot, c["bg"]) >= 1.5 else mark


def preset_palette(key, base=None):
    base = base or THEME
    return (PRESETS.get(key) or {}).get("palette") or base["palette"]


def default_grounds(base=None):
    base = base or THEME
    spec_roles = base.get("spec", {}).get("roles", {})
    return {r: spec_roles.get(r, {}).get("ground") or base["roles"][r]["ground"] for r in base["roleOrder"]}


# ---- Per-tone grain tuning (deck.theme.grain) ----
# Independent controls for light slides (.on-light) and dark slides (.on-dark).
GRAIN_SIDES = ("light", "dark")
GRAIN_BLENDS = ("soft-light", "multiply", "normal")
GRAIN_TINTS = SLOTS
GRAIN_BASE_TILE = 256 * (2 / 3)  # 170.6667px at 1280x720 (matches theme/build.mjs)
GRAIN_RANGES = {"amount": (0, 100), "light": (0, 100), "scale": (50, 250)}


def _is_grain_num(value, bounds):
    return (isinstance(value, (int, float)) and not isinstance(value, bool)
            and math.isfinite(value) and bounds[0] <= value <= bounds[1])


def _grain_round(value, places=1):
    factor = 10 ** places
    rounded = math.floor(value * factor + 0.5) / factor + 0.0
    return int(rounded) if rounded.is_integer() else rounded


def _grain_num(value, places=4):
    return str(_grain_round(value, places))


def grain_defaults(base=None):
    base = base or THEME
    g = (base.get("spec") or {}).get("grain") or {}
    raw_amount = g.get("amount")
    amount = raw_amount if isinstance(raw_amount, (int, float)) and not isinstance(raw_amount, bool) else 30
    raw_light = g.get("light")
    light = (math.floor(amount * raw_light + 0.5) / 100
             if isinstance(raw_light, (int, float)) and not isinstance(raw_light, bool) else 10.8)
    blend = g.get("blend") if g.get("blend") in GRAIN_BLENDS else "soft-light"
    tint = g.get("tint") if g.get("tint") in GRAIN_TINTS else "a1"
    light_tint = g.get("lightTint") if g.get("lightTint") in GRAIN_TINTS else "paper"
    return {"amount": amount, "light": light, "blend": blend, "tint": tint, "lightTint": light_tint, "scale": 100}


def _normalize_grain_side(side, defs):
    if not isinstance(side, dict):
        return None
    out = {}
    if _is_grain_num(side.get("amount"), GRAIN_RANGES["amount"]):
        v = _grain_round(side["amount"], 1)
        if v != defs["amount"]:
            out["amount"] = v
    if _is_grain_num(side.get("light"), GRAIN_RANGES["light"]):
        v = _grain_round(side["light"], 1)
        if v != defs["light"]:
            out["light"] = v
    if side.get("blend") in GRAIN_BLENDS and side["blend"] != defs["blend"]:
        out["blend"] = side["blend"]
    if side.get("tint") in GRAIN_TINTS and side["tint"] != defs["tint"]:
        out["tint"] = side["tint"]
    if side.get("lightTint") in GRAIN_TINTS and side["lightTint"] != defs["lightTint"]:
        out["lightTint"] = side["lightTint"]
    if _is_grain_num(side.get("scale"), GRAIN_RANGES["scale"]):
        v = _grain_round(side["scale"], 1)
        if v != defs["scale"]:
            out["scale"] = v
    return out or None


def normalize_grain(grain, base=None):
    if not isinstance(grain, dict):
        return None
    defs = grain_defaults(base)
    out = {}
    for side in GRAIN_SIDES:
        norm = _normalize_grain_side(grain.get(side), defs)
        if norm:
            out[side] = norm
    return out or None


def resolve_grain(grain, palette, base=None):
    defs = grain_defaults(base)
    norm = normalize_grain(grain, base) or {}
    out = {}
    for side in GRAIN_SIDES:
        s = {**defs, **(norm.get(side) or {})}
        out[side] = {
            **s,
            "darkColour": palette.get(s["tint"]) or palette["a1"],
            "lightColour": palette.get(s["lightTint"]) or palette["paper"],
        }
    return out


def grain_vars(tuning):
    out = []
    for side in GRAIN_SIDES:
        g = tuning[side]
        out += [
            (f"--grain-{side}-scale", f"{_grain_num(GRAIN_BASE_TILE * (g['scale'] / 100), 4)}px"),
            (f"--grain-{side}-dark-tint", g["darkColour"]),
            (f"--grain-{side}-dark-opacity", _grain_num(g["amount"] / 100, 4)),
            (f"--grain-{side}-blend", g["blend"]),
            (f"--grain-{side}-light-tint", g["lightColour"]),
            (f"--grain-{side}-light-opacity", _grain_num(g["light"] / 100, 4)),
        ]
    return out


def normalize_deck_theme(theme, base=None):
    """The smallest equivalent deck.theme, or None for the default.

    Per-scheme slot edits live under `palettes[preset]`. Legacy flat `palette`
    is accepted on input and folded into `palettes[preset]`.
    """
    base = base or THEME
    if not isinstance(theme, dict):
        return None
    out = {}
    preset = theme.get("preset") if isinstance(theme.get("preset"), str) and theme.get("preset") in PRESETS else "default"
    if preset != "default":
        out["preset"] = preset
    palettes = {}
    given_palettes = theme.get("palettes") if isinstance(theme.get("palettes"), dict) else {}
    legacy_palette = theme.get("palette") if isinstance(theme.get("palette"), dict) else {}
    for key in PRESETS:
        combined = {}
        if key == preset and legacy_palette:
            combined.update(legacy_palette)
        if isinstance(given_palettes.get(key), dict):
            combined.update(given_palettes[key])
        source = preset_palette(key, base)
        edited = {k: combined[k].upper() for k in SLOTS
                  if is_hex(combined.get(k)) and combined[k].upper() != (source.get(k) or "").upper()}
        if edited:
            palettes[key] = edited
    if palettes:
        out["palettes"] = palettes
    fallback = default_grounds(base)
    given = theme.get("grounds") if isinstance(theme.get("grounds"), dict) else {}
    grounds = {}
    for role in base["roleOrder"]:
        value = given.get(role)
        if not is_ground(value):
            continue
        value = value if value in SLOTS else value.upper()
        if value != fallback[role]:
            grounds[role] = value
    if grounds:
        out["grounds"] = grounds
    grain = normalize_grain(theme.get("grain"), base)
    if grain:
        out["grain"] = grain
    sm = theme.get("smallMark")
    if isinstance(sm, str) and sm in SMALL_MARK_CHOICES and sm != "a3":
        out["smallMark"] = sm
    return out or None


def scheme_palette(key, deck_theme=None, base=None):
    """The effective palette for any preset, applying that scheme's saved customisations."""
    base = base or THEME
    preset = key if isinstance(key, str) and key in PRESETS else "default"
    normal = normalize_deck_theme(deck_theme, base)
    source = preset_palette(preset, base)
    edited = (normal or {}).get("palettes", {}).get(preset, {})
    palette = {}
    for k in SLOTS:
        value = norm_hex(edited.get(k) or source.get(k))
        if value:
            palette[k] = value
    return palette


def resolve_deck_theme(deck_theme, base=None):
    """deck.theme resolved against the generated default, in the shape of THEME (see js/theme-runtime.js)."""
    base = base or THEME
    normal = normalize_deck_theme(deck_theme, base)
    theme = normal or {}
    preset = theme.get("preset", "default")
    source = preset_palette(preset, base)
    active_edited = theme.get("palettes", {}).get(preset, {})
    palette = {}
    for k in SLOTS:
        value = norm_hex(active_edited.get(k) or source.get(k))
        if value:
            palette[k] = value
    grounds = {**default_grounds(base), **theme.get("grounds", {})}
    small_mark_choice = theme.get("smallMark", "a3")
    spec = base.get("spec", {})
    shapes = spec.get("shapes", {})
    primary = (shapes.get("set") or [None])[0]
    mark_key = shapes.get("look", {}).get(primary, {}).get("colour") or "auto"
    roles = {}
    for role in base["roleOrder"]:
        ground = grounds[role]
        c = colours(palette.get(ground) or palette["paper"] if ground in SLOTS else ground, palette)
        mark = (palette[mark_key] if mark_key != "auto" and palette.get(mark_key)
                and ratio(palette[mark_key], c["bg"]) >= 1.2 else c["marks"][0])
        small_mark = _pick_small_mark(small_mark_choice, c, mark, palette)
        roles[role] = {"ground": ground, "bg": c["bg"], "fg": c["fg"], "label": c["label"], "mark": mark,
                       "smallMark": small_mark, "dark": c["dark"], "use": base["roles"][role]["use"]}
    placeholders = {}
    for key, value in spec.get("placeholders", {}).items():
        accent = palette.get(value["accent"]) or palette.get("a2") or palette["a1"]
        placeholders[key] = {"bg": _mix(palette["paper"], accent, value["tint"] / 100),
                             "edge": _mix(accent, palette["ink"], value["edge"] / 100)}
    grain = spec.get("grain", {})
    grain = {"dark": palette.get(grain.get("tint")) or palette["a1"],
             "light": palette.get(grain.get("lightTint")) or palette["paper"]}
    grain_tuning = resolve_grain(theme.get("grain"), palette, base)
    custom = (preset != "default" or bool(active_edited) or bool(theme.get("grounds"))
              or bool(theme.get("grain")) or bool(theme.get("smallMark")))
    return {**base, "preset": preset, "name": PRESETS[preset]["name"], "custom": custom,
            "smallMark": small_mark_choice, "palette": palette, "grounds": grounds, "roles": roles,
            "placeholders": placeholders, "grain": grain, "grainTuning": grain_tuning}


def on_colour(colour, palette):
    """Paper or ink, whichever contrasts most with `colour` (onColour() in JS)."""
    return sorted([palette["paper"], palette["ink"]], key=lambda c: -ratio(c, colour))[0]


def theme_vars(theme):
    """CSS custom properties for a resolved theme, in themeVars() order."""
    palette = theme["palette"]
    out = [(f"--theme-{k}", palette[k]) for k in SLOTS if palette.get(k)]
    a3 = accent_fill(palette)
    out.append(("--theme-a3-fill", a3))
    out += [(f"--theme-on-{k}", on_colour(c, palette)) for k, c in (("a1", palette["a1"]), ("a2", palette["a2"]), ("a3", a3))]
    out.append(("--ink", palette["ink"]))
    for key in ("visual", "demo"):
        if key in theme["placeholders"]:
            out += [(f"--{key}", theme["placeholders"][key]["bg"]), (f"--{key}-edge", theme["placeholders"][key]["edge"])]
    out += [("--grain-dark", theme["grain"]["dark"]), ("--grain-light", theme["grain"]["light"])]
    if theme.get("grainTuning"):
        out += grain_vars(theme["grainTuning"])
    for role in theme["roleOrder"]:
        c = theme["roles"][role]
        out += [(f"--role-{role}-bg", c["bg"]), (f"--role-{role}-fg", c["fg"]),
                (f"--role-{role}-label", c["label"]), (f"--role-{role}-mark", c["mark"]),
                (f"--role-{role}-small-mark", c["smallMark"])]
    return out
