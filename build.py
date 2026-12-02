"""Generate a standalone Reveal presentation: python3 build.py."""
import html
import json
import math
from pathlib import Path
import re

from deck import (ANIMATE_MAX, BODY_STYLE_RANGES, BOX_RANGES, HEADING_STYLE_RANGES, STYLE_CHOICES, STYLE_NUMBERS,
                  SUB_STYLE_RANGES, body_value_ok, heading_value_ok, in_range, migrate, sub_value_ok, validate)
from theme import (SLOTS, decor_markup, inline_mark_markup, inline_mark_shape_of, is_hex, normalize_deck_theme,
                   resolve_deck_theme, theme_of, theme_vars)
from tree import VOID_TAGS, css_number, escape_attr, frame_attrs, is_tree_slide, node_css, style_text

ROOT = Path(__file__).resolve().parent
e = html.escape


def heading_markup(text):
    parts = []
    cursor = 0
    for match in re.finditer(r"(?<!\*)\*([^*\n]+)\*(?!\*)|==([^=\n]+)==", text):
        parts.append(e(text[cursor:match.start()]))
        if match[1] is not None:
            parts.append(f'<span class="heading-em">{e(match[1])}</span>')
        else:
            parts.append(f'<span class="body-accent">{e(match[2])}</span>')
        cursor = match.end()
    parts.append(e(text[cursor:]))
    return "".join(parts)


def subtitle_markup(text, mark_shape):
    if "✦" not in text:
        return e(text)
    shape = inline_mark_shape_of(mark_shape)
    star = f'<span class="inline-mark inline-mark-{shape}" aria-hidden="true">{inline_mark_markup(shape)}</span>'
    return star.join(e(piece) for piece in text.split("✦"))


CARD_SEP = re.compile(r" — | – |: ")
INLINE_RICH_RE = re.compile(r"==([^=\n]+)==|\*\*([^*\n]+)\*\*|(?<!\*)\*([^*\n]+)\*(?!\*)")


def strip_outer_bold(text):
    match = re.match(r"^\*\*([^*\n]+)\*\*$", text.strip())
    return match[1].strip() if match else text.strip()


def split_card_item(text):
    """Split a card bullet on the first em dash, en dash, colon separator, or leading **bold** lead-in.
    Mirrors splitCardItem() in js/slides.js."""
    match = CARD_SEP.search(text)
    if match:
        title = strip_outer_bold(text[:match.start()])
        desc = text[match.end():].strip()
        if title and desc:
            return title, desc
    bold_lead = re.match(r"^\*\*([^*\n]+)\*\*\s+(.+)$", text.strip())
    if bold_lead:
        title = bold_lead[1].strip()
        desc = bold_lead[2].strip()
        if title and desc:
            return title, desc
    return strip_outer_bold(text), None


def accent_markup(text):
    """Inline ==phrase==, **bold**, and *italic* inside body text. Mirrors appendInlineAccent()/inlineRichMarkup() in js/slides.js."""
    parts = []
    cursor = 0
    for match in INLINE_RICH_RE.finditer(text):
        parts.append(e(text[cursor:match.start()]))
        if match[1] is not None:
            parts.append(f'<span class="body-accent">{e(match[1])}</span>')
        elif match[2] is not None:
            parts.append(f"<strong>{e(match[2])}</strong>")
        else:
            parts.append(f"<em>{e(match[3])}</em>")
        cursor = match.end()
    parts.append(e(text[cursor:]))
    return "".join(parts)


def body_blocks_markup(text):
    blocks = []
    for block in re.split(r"\n\s*\n", str(text or "").replace("\r", "")):
        lines = [line for line in block.split("\n") if line.strip()]
        if not lines:
            continue
        if all(re.match(r"^\s*[-*]\s+", line) for line in lines):
            items = [re.sub(r"^\s*[-*]\s+", "", line) for line in lines]
            blocks.append("<ul>" + "".join(f"<li>{accent_markup(item)}</li>" for item in items) + "</ul>")
        elif all(re.match(r"^\s*\d+\.\s+", line) for line in lines):
            items = [re.sub(r"^\s*\d+\.\s+", "", line) for line in lines]
            blocks.append("<ol>" + "".join(f"<li>{accent_markup(item)}</li>" for item in items) + "</ol>")
        else:
            blocks.append("<p>" + "<br>".join(accent_markup(line) for line in lines) + "</p>")
    return "".join(blocks)


def body_inline_markup(text):
    parts = []
    for block in re.split(r"\n\s*\n", str(text or "").replace("\r", "")):
        lines = [line for line in block.split("\n") if line.strip()]
        if lines:
            parts.append("<br>".join(accent_markup(line) for line in lines))
    return "<br><br>".join(parts)


def split_body_items(text):
    clean = str(text or "").replace("\r", "").strip()
    if not clean:
        return []
    if re.search(r"^\s*---\s*$", clean, re.MULTILINE):
        return [part.strip() for part in re.split(r"\n\s*---\s*\n", clean) if part.strip()]
    lines = [line for line in clean.split("\n") if line.strip()]
    if lines and all(re.match(r"^\s*(?:\d+\.|[-*])\s+", line) for line in lines):
        return [re.sub(r"^\s*(?:\d+\.|[-*])\s+", "", line).strip() for line in lines]
    return [part.strip() for part in re.split(r"\n\s*\n", clean) if part.strip()]


def body_markup(text, slide=None, animate=False, data_id=None, css=None):
    cards = layout_of(slide) == "cards" if slide else False
    blocks = []
    for block in re.split(r"\n\s*\n", text.replace("\r", "")):
        lines = [line for line in block.split("\n") if line.strip()]
        if not lines:
            continue
        is_bulleted = all(re.match(r"^\s*[-*]\s+", line) for line in lines)
        is_numbered = not is_bulleted and all(re.match(r"^\s*\d+\.\s+", line) for line in lines)
        if is_bulleted or is_numbered:
            if cards:
                items = []
                for idx, line in enumerate(lines):
                    num_match = re.match(r"^\s*(\d+)\.\s+", line) if is_numbered else None
                    raw = re.sub(r"^\s*\d+\.\s+", "", line) if is_numbered else re.sub(r"^\s*[-*]\s+", "", line)
                    title, desc = split_card_item(raw)
                    inner = ""
                    if is_numbered:
                        num = int(num_match[1]) if num_match else idx + 1
                        inner += f'<span class="card-num">{num:02d}</span>'
                    inner += f'<span class="card-title">{accent_markup(title)}</span>'
                    if desc:
                        inner += f'<span class="card-desc">{accent_markup(desc)}</span>'
                    items.append(f"<li>{inner}</li>")
                cls = ' class="is-numbered"' if is_numbered else ""
                blocks.append(f'<ul{cls} data-cards="{len(lines)}">' + "".join(items) + "</ul>")
            else:
                tag = "ol" if is_numbered else "ul"
                pattern = r"^\s*\d+\.\s+" if is_numbered else r"^\s*[-*]\s+"
                raw_items = [re.sub(pattern, "", line) for line in lines]
                blocks.append(f"<{tag}>" + "".join(f"<li>{accent_markup(item)}</li>" for item in raw_items) + f"</{tag}>")
        else:
            blocks.append("<p>" + "<br>".join(accent_markup(line) for line in lines) + "</p>")
    plain = str(not bool(re.search(r"^\s*(?:[-*]|\d+\.)\s+", text, re.MULTILINE))).lower()
    classes, style = css_attrs(css) if css else box_attrs(slide or {}, "body")
    resolved_id = data_id if data_id is not None else ("body" if animate else None)
    data_id_attr = f' data-id="{e(resolved_id)}"' if resolved_id else ""
    return (f'<div class="{" ".join(["body", *classes])}" data-field="body" data-plain="{plain}"{data_id_attr}{style}>'
            + "".join(blocks) + "</div>")


LAYOUTS = ("stack", "split-right", "split-left", "center", "media-only", "media-bleed", "media-overlay", "two-up", "cards")
TEXTLESS_LAYOUTS = ("media-only", "media-bleed")
HEADING_FONTS = ("allo", "lyon", "family")
AUTO_ANIMATE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)"
AUTO_ANIMATE_DURATION = "0.75"
CUSTOM_DOCUMENT = '<style>html,body{margin:0;width:100%;height:100%;font-family:system-ui,sans-serif;}*{box-sizing:border-box;}</style>'


def is_auto_animated(slide):
    """Whether Magic Move (data-auto-animate) is active on a slide: default True unless animate is False.
    Mirrors isAutoAnimated() in js/slides.js."""
    return slide.get("animate") is not False


def animate_of(slide):
    """A slide's explicit auto-animate group key, or None. Mirrors animateOf() in js/slides.js."""
    value = slide.get("animate")
    if (not isinstance(value, str) or not 1 <= len(value) <= ANIMATE_MAX
            or value != value.strip() or any(ord(c) < 32 or ord(c) == 127 for c in value)):
        return None
    return value


# layout_of, text_hidden, has_media, layout_classes and media_type_of mirror js/slides.js (tested for parity).
def layout_of(slide):
    if slide.get("kind") == "divider":
        return "stack"
    return slide["layout"] if slide.get("layout") in LAYOUTS else "stack"


def text_hidden(slide):
    if slide.get("kind") == "divider":
        return False
    return slide.get("hideText") is True or layout_of(slide) in TEXTLESS_LAYOUTS


def has_media(slide):
    if slide.get("kind") == "divider":
        return False
    return layout_of(slide) == "two-up" or bool(slide.get("media") or slide.get("mediaSrc") or slide.get("html"))


def layout_classes(slide):
    if slide.get("kind") == "divider":
        return []
    classes = [f"layout-{layout_of(slide)}"]
    if text_hidden(slide):
        classes.append("text-hidden")
    if has_media(slide):
        classes.append("has-media")
    return classes


def media_type_of(slide, slot=""):
    source = slide.get(f"mediaSrc{slot}")
    if not source:
        return None
    media_type = slide.get(f"mediaType{slot}")
    if media_type in {"image", "video"}:
        return media_type
    return "video" if re.search(r"\.(mp4|webm|mov|m4v)(\?|#|$)", source, re.I) else "image"


# css_number, style_vars, style_classes, box_vars and box_classes mirror js/slides.js (tested for parity).
# Only validated numbers are emitted, so nothing from the deck is interpolated into CSS as text.
def heading_style_of(deck):
    """The valid part of deck.headingStyle, keys in a fixed order."""
    style = deck.get("headingStyle") if isinstance(deck.get("headingStyle"), dict) else {}
    return {key: style[key] for key in HEADING_STYLE_RANGES if heading_value_ok(key, style.get(key))}


def heading_style_vars(deck):
    """Deck-wide heading custom properties for .reveal, as headingStyleVars() in js/slides.js."""
    style = heading_style_of(deck)
    out = []
    if "weight" in style:
        out.append(("--heading-weight", css_number(style["weight"], 0)))
    if "size" in style:
        out.append(("--heading-content-size", css_number(style["size"]) + "px"))
    if "tracking" in style:
        out.append(("--heading-tracking", css_number(style["tracking"], 3) + "em"))
    if "leading" in style:
        leading = css_number(style["leading"], 3)
        out += [("--heading-content-leading", leading), ("--heading-title-leading", leading)]
    return out


def sub_style_of(deck):
    """The valid part of deck.subStyle, keys in a fixed order."""
    style = deck.get("subStyle") if isinstance(deck.get("subStyle"), dict) else {}
    return {key: style[key] for key in SUB_STYLE_RANGES if sub_value_ok(key, style.get(key))}


def sub_style_vars(deck):
    """Deck-wide subheading custom properties for .reveal, as subStyleVars() in js/slides.js."""
    style = sub_style_of(deck)
    out = []
    if "weight" in style:
        weight = css_number(style["weight"], 0)
        out += [("--sub-weight", weight), ("--byline-weight", weight)]
    if "size" in style:
        out.append(("--sub-size", css_number(style["size"]) + "px"))
    if "tracking" in style:
        out.append(("--sub-tracking", css_number(style["tracking"], 3) + "em"))
    if "leading" in style:
        out.append(("--sub-leading", css_number(style["leading"], 3)))
    return out


def body_style_of(deck):
    """The valid part of deck.bodyStyle, keys in a fixed order."""
    style = deck.get("bodyStyle") if isinstance(deck.get("bodyStyle"), dict) else {}
    return {key: style[key] for key in BODY_STYLE_RANGES if body_value_ok(key, style.get(key))}


def body_style_vars(deck):
    """Deck-wide body custom properties for .reveal, as bodyStyleVars() in js/slides.js."""
    style = body_style_of(deck)
    out = []
    if "weight" in style:
        out.append(("--body-weight", css_number(style["weight"], 0)))
    if "size" in style:
        out.append(("--body-size", css_number(style["size"]) + "px"))
    if "tracking" in style:
        out.append(("--body-tracking", css_number(style["tracking"], 3) + "em"))
    if "leading" in style:
        out.append(("--body-leading", css_number(style["leading"], 3)))
    return out


def deck_type_vars(deck):
    return heading_style_vars(deck) + sub_style_vars(deck) + body_style_vars(deck)


def is_media_bg(value):
    return is_hex(value) or (isinstance(value, str) and value.lower() in SLOTS)


def slot_css(slot):
    return "var(--theme-a3-fill, var(--theme-a3))" if slot == "a3" else f"var(--theme-{slot})"


def media_bg_css(value):
    lower = value.lower()
    if lower in SLOTS:
        return slot_css(lower)
    return lower


def style_vars(slide):
    style = slide.get("style") if isinstance(slide.get("style"), dict) else {}
    out = []

    def number(key, prop, unit):
        if in_range(style.get(key), STYLE_NUMBERS[key]):
            out.append((prop, css_number(style[key]) + unit))

    number("titleSize", "--slide-title-size", "px")
    number("subSize", "--slide-sub-size", "px")
    if style.get("smallMarkColor") in STYLE_CHOICES["smallMarkColor"]:
        out.append(("--slide-small-mark", slot_css(style["smallMarkColor"])))
    if style.get("labelColor") in STYLE_CHOICES["labelColor"]:
        out.append(("--slide-label", slot_css(style["labelColor"])))
    if slide.get("kind") == "divider":
        return out
    number("bodySize", "--slide-body-size", "px")
    if style.get("bodyColor") in STYLE_CHOICES["bodyColor"]:
        out.append(("--slide-body", slot_css(style["bodyColor"])))
    if in_range(style.get("bodyOpacity"), STYLE_NUMBERS["bodyOpacity"]):
        out.append(("--slide-body-opacity", css_number(style["bodyOpacity"] / 100, 2)))
    if in_range(style.get("copyOpacity"), STYLE_NUMBERS["copyOpacity"]):
        out.append(("--slide-copy-opacity", css_number(style["copyOpacity"] / 100, 2)))
    if in_range(style.get("bulletSize"), STYLE_NUMBERS["bulletSize"]):
        out.append(("--slide-bullet-size", css_number(style["bulletSize"] / 100, 2) + "em"))
    if layout_of(slide) in ("split-right", "split-left"):
        number("splitRatio", "--slide-split", "%")
        if is_media_bg(style.get("mediaBg")):
            out.append(("--slide-media-bg", media_bg_css(style["mediaBg"])))
    if has_media(slide):
        number("mediaPad", "--slide-media-pad", "px")
    return out


def divider_kicker_class(sub):
    """Mirrors dividerKickerClass() in js/slides.js."""
    text = str(sub or "").strip()
    if not text:
        return "is-auto"
    return "is-number" if re.fullmatch(r"\d+", text) else "is-text"


def style_classes(slide):
    style = slide.get("style")
    if slide.get("kind") == "divider" or not isinstance(style, dict):
        return []
    out = []
    for key, prefix in (("align", "align"), ("bodyAlign", "body-align"), ("valign", "valign"), ("mediaFit", "fit")):
        if key == "mediaFit" and not has_media(slide):
            continue
        if style.get(key) in STYLE_CHOICES[key]:
            out.append(f"{prefix}-{style[key]}")
    if has_media(slide) and style.get("mediaStyle") in STYLE_CHOICES["mediaStyle"]:
        out.append(f"media-{style['mediaStyle']}")
    if (layout_of(slide) in ("split-right", "split-left") and has_media(slide)
            and style.get("mediaEdge") in STYLE_CHOICES["mediaEdge"]):
        out.append(f"media-{style['mediaEdge']}")
    if layout_of(slide) in ("split-right", "split-left") and is_media_bg(style.get("mediaBg")):
        out.append("has-media-bg")
    return out


def style_attrs(slide):
    """Per-slide font override attributes, mirroring styleAttrs() in js/slides.js."""
    style = slide.get("style")
    if not isinstance(style, dict):
        return []
    out = []
    if style.get("titleFont") in STYLE_CHOICES["titleFont"]:
        out.append(("data-title-font", style["titleFont"]))
    if slide.get("kind") != "divider" and style.get("bodyFont") in STYLE_CHOICES["bodyFont"]:
        out.append(("data-body-font", style["bodyFont"]))
    return out


def box_of(slide, key):
    boxes = slide.get("boxes")
    box = boxes.get(key) if isinstance(boxes, dict) else None
    if not isinstance(box, dict):
        return None
    out = {prop: box[prop] for prop in BOX_RANGES if in_range(box.get(prop), BOX_RANGES[prop])}
    return out or None


def box_vars(slide, key):
    box = box_of(slide, key)
    if not box:
        return []
    out = []
    for prop, name in (("x", "--box-x"), ("y", "--box-y"), ("w", "--box-w")):
        if prop in box:
            out.append((name, css_number(box[prop]) + "px"))
    if "scale" in box:
        out.append(("--box-scale", css_number(box["scale"], 2)))
    return out


def box_classes(slide, key):
    box = box_of(slide, key)
    if not box:
        return []
    return ["has-box"] + (["box-w"] if "w" in box else [])


def declarations(pairs):
    return " ".join(f"{prop}: {value};" for prop, value in pairs)


def box_attrs(slide, key):
    """Extra classes and a style attribute (with its leading space) for one element's box."""
    pairs = box_vars(slide, key)
    return box_classes(slide, key), (f' style="{declarations(pairs)}"' if pairs else "")


def with_box(tag, base, slide, key, data_id=None):
    return _with_box(tag, base, slide, key, data_id)


def _with_box(tag, base, slide, key, data_id=None):
    """An opening tag with the element's base classes plus its box classes, optional data-id, and style."""
    classes, style = box_attrs(slide, key)
    names = " ".join([*base, *classes])
    class_attr = f' class="{names}"' if names else ""
    id_attr = f' data-id="{e(data_id)}"' if data_id else ""
    return f"<{tag}{class_attr}{id_attr}{style}>"


def css_attrs(css, base=()):
    """Classes and a style attribute (with its leading space) from a tree node's node_css(), shaped like
    box_attrs(), so a converted slide renders as it did from slide.boxes."""
    pairs = list(css["vars"]) + list(css["decls"])
    return list(base) + list(css["classes"]), (f' style="{escape_attr(declarations(pairs))}"' if pairs else "")


def css_tag(tag, base, css, data_id=None):
    """with_box() for a tree node: base classes, then the node's classes, data-id and declarations."""
    classes, style = css_attrs(css, base)
    class_attr = f' class="{" ".join(classes)}"' if classes else ""
    id_attr = f' data-id="{e(data_id)}"' if data_id else ""
    return f"<{tag}{class_attr}{id_attr}{style}>"


DIAGRAM_SVG = re.compile(r"assets/diagrams/[a-z0-9-]+\.svg")


def is_diagram_svg(src):
    """Only curated repo diagrams are inlined; isDiagramSvg() in js/slides.js matches the same paths."""
    return isinstance(src, str) and DIAGRAM_SVG.fullmatch(src) is not None


def inline_diagram(src, label=""):
    """The <svg> markup of a curated diagram for inlining, or None when the file is missing or not a plain SVG.
    The XML declaration, doctype and comments before the root are dropped; with a slide label the frame carries
    the accessible name, so the SVG itself is hidden from assistive tech."""
    path = ROOT / src
    if not is_diagram_svg(src) or not path.is_file():
        return None
    text = path.read_text(encoding="utf-8")
    text = re.sub(r"^\ufeff?\s*(?:<\?xml[^>]*\?>\s*|<!DOCTYPE[^>]*>\s*|<!--.*?-->\s*)*", "", text, flags=re.S).strip()
    if not text.startswith("<svg") or not text.endswith("</svg>") or re.search(r"<script|<foreignObject|\son\w+\s*=", text, re.I):
        return None
    extra = ' class="diagram-inline"' + (' aria-hidden="true"' if label else "")
    return "<svg" + extra + text[4:]


INLINE_SCENE_START = re.compile(r'^<div\s+class="ft-slide(?:\s[^"]*)?"')
INLINE_SCENE_END = re.compile(r"</div>\s*$")
INLINE_SCENE_FORBIDDEN = re.compile(
    r"<(?:script|style|iframe|object|embed|link|meta|base|form|foreignobject)\b"
    r"|\son[a-z]+\s*=|\bsrcdoc\s*=|(?:javascript|vbscript):|data:text/html",
    re.IGNORECASE,
)


def is_inline_scene(html):
    """Safe ported .ft-slide scenes render inline for live theming & Reveal transitions. Mirrors isInlineScene() in js/slides.js."""
    if not isinstance(html, str):
        return False
    trimmed = html.strip()
    return (
        bool(INLINE_SCENE_START.match(trimmed))
        and bool(INLINE_SCENE_END.search(trimmed))
        and not bool(INLINE_SCENE_FORBIDDEN.search(trimmed))
    )


def is_slotted_scene(html):
    return is_inline_scene(html) and 'data-slot="' in html


SLOT_OPEN_RE = re.compile(r'<(h[1-6]|p|div|span)\b([^>]*\bdata-slot="([^"]+)"[^>]*)>', re.IGNORECASE)
SLOT_BOX_KEYS = ("title", "sub", "body")


def slot_box_tag(open_tag, slide, key):
    """Add slide.boxes[key] to a slotted element's opening tag (classes, then --box-* after its inline style).
    Mirrors slotBoxTag() in js/slides.js."""
    classes = box_classes(slide, key) if slide else []
    if not classes:
        return open_tag
    cls = " ".join(classes)
    decls = "; ".join(f"{k}: {v}" for k, v in box_vars(slide, key))
    tag = open_tag
    if re.search(r'\sclass="', tag):
        tag = re.sub(r'(\s)class="([^"]*)"', lambda m: f'{m[1]}class="{(m[2].strip() + " ") if m[2].strip() else ""}{cls}"', tag, count=1)
    else:
        tag = re.sub(r">$", f' class="{cls}">', tag, count=1)
    if re.search(r'\sstyle="', tag):
        def add_style(m):
            st = m[2].strip()
            if st.endswith(";"):
                st = st[:-1]
            return f'{m[1]}style="{(st + "; ") if st else ""}{decls}"'
        tag = re.sub(r'(\s)style="([^"]*)"', add_style, tag, count=1)
    else:
        tag = re.sub(r">$", f' style="{decls}">', tag, count=1)
    return tag


def hydrate_slotted_scene(html, slide, mark_shape=None):
    """Hydrate data-slot elements inside a safe .ft-slide scene from slide.title/sub/body.
    Mirrors hydrateSlottedScene() in js/slides.js."""
    source = str(html or "").strip()
    if not is_slotted_scene(source):
        return source
    body_items = split_body_items((slide or {}).get("body") or "")
    title_items = [s.strip() for s in re.split(r"\s+/\s+|\s*\|\s*|\n+", str((slide or {}).get("title") or "")) if s.strip()]
    sub_items = [s.strip() for s in re.split(r"\s*\|\s*|\n+", str((slide or {}).get("sub") or "")) if s.strip()]
    boxed = set()
    out = []
    pos = 0
    while True:
        match = SLOT_OPEN_RE.search(source, pos)
        if not match:
            break
        tag = match[1].lower()
        attrs = match[2]
        slot = match[3]
        open_end = match.end()
        tag_re = re.compile(rf"<(/?){tag}\b[^>]*>", re.IGNORECASE)
        depth = 1
        close_match = None
        cursor = open_end
        while True:
            step = tag_re.search(source, cursor)
            if not step:
                break
            depth += -1 if step[1] == "/" else 1
            cursor = step.end()
            if depth == 0:
                close_match = step
                break
        if not close_match:
            break
        out.append(source[pos:match.start()])
        if slot in SLOT_BOX_KEYS and slot not in boxed:
            boxed.add(slot)
            out.append(slot_box_tag(match[0], slide, slot))
        else:
            out.append(match[0])
        idx_match = re.search(r'\bdata-item-index="(\d+)"', attrs)
        idx = int(idx_match[1]) if idx_match else 0
        inline_tag = tag in ("p", "span")
        inner = None
        if slot == "title":
            inner = heading_markup((slide or {}).get("title") or "")
        elif slot == "title-item":
            inner = heading_markup(title_items[idx] if idx < len(title_items) else "")
        elif slot == "sub":
            inner = subtitle_markup((slide or {}).get("sub") or "", mark_shape)
        elif slot == "sub-item":
            inner = subtitle_markup(sub_items[idx] if idx < len(sub_items) else "", mark_shape)
        elif slot == "body":
            body_text = (slide or {}).get("body") or ""
            inner = body_inline_markup(body_text) if inline_tag else body_blocks_markup(body_text)
        elif slot == "body-item":
            item_text = body_items[idx] if idx < len(body_items) else ""
            inner = body_inline_markup(item_text) if inline_tag else body_blocks_markup(item_text)
        elif slot in ("body-item-title", "body-item-desc"):
            title, desc = split_card_item(body_items[idx] if idx < len(body_items) else "")
            inner = body_inline_markup((title if slot == "body-item-title" else desc) or "")
        out.append(inner if inner is not None else source[open_end:close_match.start()])
        out.append(close_match[0])
        pos = close_match.end()
    out.append(source[pos:])
    return "".join(out)


def slot_markup(slot, idx, tag, slide, mark_shape):
    """The content a bound slot shows, as hydrate_slotted_scene() fills it. Mirrors slotMarkup() in js/slides.js."""
    inline_tag = tag in ("p", "span")
    pick = lambda items: items[idx] if idx < len(items) else ""
    if slot == "title":
        return heading_markup(slide.get("title") or "")
    if slot == "title-item":
        return heading_markup(pick([x.strip() for x in re.split(r"\s+/\s+|\s*\|\s*|\n+", str(slide.get("title") or "")) if x.strip()]))
    if slot == "sub":
        return subtitle_markup(slide.get("sub") or "", mark_shape)
    if slot == "sub-item":
        return subtitle_markup(pick([x.strip() for x in re.split(r"\s*\|\s*|\n+", str(slide.get("sub") or "")) if x.strip()]), mark_shape)
    if slot == "body":
        body = slide.get("body") or ""
        return body_inline_markup(body) if inline_tag else body_blocks_markup(body)
    item = pick(split_body_items(slide.get("body") or ""))
    if slot == "body-item":
        return body_inline_markup(item) if inline_tag else body_blocks_markup(item)
    if slot in ("body-item-title", "body-item-desc"):
        title, desc = split_card_item(item)
        return body_inline_markup((title if slot == "body-item-title" else desc) or "")
    return None


def media_caption(slide, slot):
    """The small caption above main-slot media, as mediaSlot() in js/slides.js adds it: (frame classes, markup)."""
    caption = slide.get("mediaCaption") if not slot else None
    caption = caption.strip() if isinstance(caption, str) else ""
    return (["has-caption"], f'<p class="media-caption">{e(caption)}</p>') if caption else ([], "")


def media_slot_markup(slide, slot="", always=False, animate=False, mark_shape=None, css=None):
    """One media slot, as mediaSlot() in js/slides.js renders it for the presenter. With `css` (a tree node's
    node_css()), its classes and declarations stand in for slide.boxes and its surface declarations go on the image
    or video (not on a curated diagram)."""
    key = f"media{slot}"

    def with_box(tag, base, slide, key, data_id=None):
        return css_tag(tag, base, css, data_id) if css else _with_box(tag, base, slide, key, data_id)

    inner = f' style="{escape_attr(style_text("", css["inner"]))}"' if css and css["inner"] else ""
    if not slot and slide.get("html"):
        if is_inline_scene(slide["html"]):
            raw = slide["html"].strip()
            markup = hydrate_slotted_scene(raw, slide, mark_shape) if is_slotted_scene(raw) else raw
            return with_box("div", ["custom-html", "ft-inline"], slide, key) + markup + "</div>"
        document = CUSTOM_DOCUMENT + slide["html"]
        title = e(slide.get("media") or "Slide visual")
        return (with_box("div", ["custom-html"], slide, key)
                + f'<iframe sandbox="" title="{title}" srcdoc="{e(document)}"></iframe></div>')
    label = slide.get(f"media{slot}") or ""
    media_type = media_type_of(slide, slot)
    if media_type:
        raw_src = slide[f"mediaSrc{slot}"]
        source = e(raw_src)
        media_id = f"media:{raw_src}" if animate else None
        media_id_attr = f' data-id="{e(media_id)}"' if media_id else ""
        cap_class, cap = media_caption(slide, slot)
        if media_type == "video":
            aria = f' aria-label="{e(label)}"' if label else ""
            return (with_box("div", ["media-frame", "video", *cap_class], slide, key) + cap
                    + f'<video src="{source}" muted loop playsinline preload="auto" data-autoplay{aria}{media_id_attr}{inner}></video></div>')
        if not is_diagram_svg(raw_src):
            img = f'<img src="{source}" alt="{e(label)}" decoding="async" draggable="false"{media_id_attr}{inner}>'
            return with_box("div", ["media-frame", "image", *cap_class], slide, key) + cap + img + "</div>"
        # A curated diagram: inlined so its var(--diag-*) colours follow the deck theme (as mediaSlot() in
        # js/slides.js does once it has fetched it). A missing or unusable file stays an <img>.
        img = f'<img src="{source}" alt="{e(label)}" decoding="async" draggable="false">'
        opening = with_box("div", ["media-frame", "image", "diagram-svg", *cap_class], slide, key, data_id=media_id)
        if label:
            opening = opening[:-1] + f' role="img" aria-label="{e(label)}">'
        return opening + cap + (inline_diagram(raw_src, label) or img) + "</div>"
    if not label and not always:
        return ""
    demo = slide["kind"] == "demo"
    tag = "Demo video" if demo else "Visual"
    media_class = ["media", "demo" if demo else "visual"] + ([] if label else ["is-empty"])
    return (with_box("div", media_class, slide, key)
            + f'<span class="tag">{tag}</span><span data-field="media{slot}">{e(label)}</span></div>')


def apply_mark_box(decor_html, slide):
    """Attach box classes and CSS custom properties to .theme-mark when boxes.mark is set."""
    if not decor_html:
        return decor_html
    classes = box_classes(slide, "mark")
    if not classes:
        return decor_html
    cls = " ".join(classes)
    style = declarations(box_vars(slide, "mark"))
    return re.sub(r'(<svg\s+class="theme-mark[^"]*)(")', rf'\1 {cls}\2 style="{style}"', decor_html, count=1)


def mark_decor(decor_html, style, address=False):
    """The theme star's tag with a tree's mark style (and address). Mirrors markDecor() in js/tree-render.js."""
    css = node_css(style)
    decls = declarations(list(css["vars"]) + list(css["decls"]))
    if not css["classes"] and not decls and not address:
        return decor_html
    cls = (" " + " ".join(css["classes"])) if css["classes"] else ""
    tail = (f' style="{escape_attr(decls)}"' if decls else "") + (' data-node="mark" data-node-type="mark"' if address else "")
    return re.sub(r'(<svg\s+class="theme-mark[^"]*)(")', lambda m: f"{m[1]}{cls}{m[2]}{tail}", decor_html, count=1)


def _class_words(*lists):
    return " ".join(w for words in lists for w in words if w)


def _open_tag(tag, node, css, address, base=()):
    """An authored node's opening tag: class, attributes, CSS then the node's declarations. As build() in
    js/tree-render.js."""
    attrs = []
    cls = _class_words(base, str(node.get("class") or "").split(" "), css["classes"])
    if cls:
        attrs.append(("class", cls))
    attrs += list((node.get("attrs") or {}).items())
    style = style_text(node.get("css"), list(css["vars"]) + list(css["decls"]))
    if style:
        attrs.append(("style", style))
    if address:
        attrs += [("data-node", node["id"]), ("data-node-type", node["type"])]
    return f"<{tag}" + "".join(f' {k}="{escape_attr(v)}"' for k, v in attrs) + ">"


def _decorate(markup, node, css, address):
    """Add a bound node's own classes, attributes and address to the opening tag the renderer produced."""
    extra = str(node.get("class") or "").split(" ")
    attrs = "".join(f' {k}="{escape_attr(v)}"' for k, v in (node.get("attrs") or {}).items())
    if address:
        attrs += f' data-node="{escape_attr(node["id"])}" data-node-type="{node["type"]}"'
    words = [w for w in extra if w]
    if not words and not attrs:
        return markup
    end = markup.index(">")
    head, rest = markup[:end], markup[end:]
    if words:
        if ' class="' in head:
            head = re.sub(r' class="([^"]*)"', lambda m: f' class="{m[1]} {" ".join(words)}"', head, count=1)
        else:
            head += f' class="{" ".join(words)}"'
    return head + attrs + rest


class TreeEnv:
    def __init__(self, slide, kind, theme, number, animated, group, hidden, address):
        self.slide, self.kind, self.theme, self.number = slide, kind, theme, number
        self.animated, self.group, self.hidden, self.address = animated, group, hidden, address


def _layout_text(node, css, env):
    slide, kind = env.slide, env.kind
    slot = node["slot"]
    morph = f"{env.group}:{slot}" if node.get("morph") and env.animated and env.group and not env.hidden else None
    if slot == "title":
        tag = "h1" if kind == "title" else "h2"
        return css_tag(tag, [], css, morph) + heading_markup(slide.get("title") or "") + f"</{tag}>"
    if slot == "sub" and kind == "divider":
        return (css_tag("p", ["num", divider_kicker_class(slide.get("sub"))], css, morph)
                + f'{e(slide.get("sub") or str(env.number or ""))}</p>')
    if slot == "sub":
        if not slide.get("sub"):
            return ""
        return css_tag("p", ["sub"], css, morph) + subtitle_markup(slide["sub"], env.theme["markShape"]) + "</p>"
    if slot == "body":
        if not slide.get("body"):
            return ""
        return body_markup(slide["body"], slide, data_id=morph, css=css)
    return ""


def _render_node(node, env):
    if not isinstance(node, dict):
        return ""
    kind = node.get("type")
    css = node_css(node.get("style"), media=kind == "media")
    if kind == "frame":
        base = (["slide-copy"] + (["is-hidden"] if env.hidden else [])) if node.get("slot") == "copy" else (
            ["media-pair"] if node.get("slot") == "pair" else [])
        tag = node.get("tag") or "div"
        shown = {**node, "attrs": frame_attrs(node)}
        return _open_tag(tag, shown, css, env.address, base) + _render_nodes(node.get("children"), env) + f"</{tag}>"
    if kind == "text":
        if node.get("slot") and not node.get("tag"):
            markup = _layout_text(node, css, env)
            return _decorate(markup, node, css, env.address) if markup else ""
        tag = node.get("tag") or "p"
        if node.get("slot"):
            inner = slot_markup(node["slot"], node.get("item", 0), tag, env.slide, env.theme["markShape"]) or ""
        elif isinstance(node.get("html"), str):
            inner = node["html"]
        else:
            inner = body_inline_markup(node.get("text") or "")
        return _open_tag(tag, node, css, env.address) + inner + ("" if tag in VOID_TAGS else f"</{tag}>")
    if kind in ("image", "video"):
        tag = node.get("tag") or ("img" if kind == "image" else "video")
        markup = _open_tag(tag, node, css, env.address)
        if isinstance(node.get("src"), str):
            markup = markup[:-1] + f' src="{escape_attr(node["src"])}">'
        return markup + ("" if tag in VOID_TAGS else f"</{tag}>")
    if kind == "svg":
        return _open_tag("svg", node, css, env.address) + (node.get("markup") or "") + "</svg>"
    if kind in ("media", "embed"):
        slot = "2" if node.get("slot") == "media2" else ""
        always = layout_of(env.slide) == "two-up"
        markup = media_slot_markup(env.slide, slot, always, animate=env.animated, mark_shape=env.theme["markShape"], css=css)
        return _decorate(markup, node, css, env.address) if markup else ""
    return ""


def _render_nodes(nodes, env):
    out = []
    for i, node in enumerate(nodes if isinstance(nodes, list) else []):
        if i and isinstance(node, dict) and node.get("space") is True:
            out.append(" ")
        out.append(_render_node(node, env))
    return "".join(out)


def render_tree_parts(slide, tree, env):
    """Each top-level node's markup, for slide_markup() to join like its other parts. Mirrors renderTreeInto()."""
    return [_render_node(node, env) for node in tree["nodes"]]


def apply_decor_animate_ids(decor_html):
    return (decor_html
            .replace('<div class="theme-bg"', '<div class="theme-bg" data-id="decor-bg"', 1)
            .replace('<svg class="theme-mark', '<svg data-id="theme-mark" class="theme-mark', 1)
            .replace('<div class="theme-grain is-dark"', '<div class="theme-grain is-dark" data-id="decor-grain-dark"', 1)
            .replace('<div class="theme-grain is-light"', '<div class="theme-grain is-light" data-id="decor-grain-light"', 1))


def slide_markup(slide, number=None, deck_theme=None, address=False):
    """`deck_theme` is a resolved deck colour scheme (theme.resolve_deck_theme); absent, the approved default.
    A slide with a tree draws its nodes (render_tree_parts); `address` adds data-node, as the editor's canvas
    does (tests only)."""
    kind = slide["kind"]
    theme = theme_of(slide, deck_theme)
    animated = is_auto_animated(slide)
    group = animate_of(slide)
    hidden = text_hidden(slide)
    text_data_id = lambda field: f"{group}:{field}" if (animated and group and not hidden) else None
    tree = slide["tree"] if is_tree_slide(slide) else None
    if tree:
        decor = mark_decor(decor_markup(theme), (tree.get("mark") or {}).get("style"), address)
    else:
        decor = apply_mark_box(decor_markup(theme), slide)
    if animated:
        decor = apply_decor_animate_ids(decor)
    parts = [decor]
    if tree:
        env = TreeEnv(slide, kind, theme, number, animated, group, hidden, address)
        parts += [part for part in render_tree_parts(slide, tree, env) if part]
    elif kind == "divider":
        parts.append(with_box("p", ["num", divider_kicker_class(slide.get("sub"))], slide, "sub", data_id=text_data_id("sub"))
                     + f'{e(slide.get("sub") or str(number or ""))}</p>')
        parts.append(with_box("h2", [], slide, "title", data_id=text_data_id("title"))
                     + f'{heading_markup(slide["title"])}</h2>')
    else:
        tag = "h1" if kind == "title" else "h2"
        copy = [with_box(tag, [], slide, "title", data_id=text_data_id("title"))
                + f'{heading_markup(slide["title"])}</{tag}>']
        if slide.get("sub"):
            copy.append(with_box("p", ["sub"], slide, "sub", data_id=text_data_id("sub"))
                        + f'{subtitle_markup(slide["sub"], theme["markShape"])}</p>')
        if slide.get("body"):
            copy.append(body_markup(slide["body"], slide, data_id=text_data_id("body")))
        copy_class = "slide-copy is-hidden" if hidden else "slide-copy"
        parts.append(f'<div class="{copy_class}">' + "".join(copy) + "</div>")
        if layout_of(slide) == "two-up":
            parts.append('<div class="media-pair">' + media_slot_markup(slide, "", True, animate=animated, mark_shape=theme["markShape"])
                         + media_slot_markup(slide, "2", True, animate=animated, mark_shape=theme["markShape"]) + "</div>")
        else:
            one = media_slot_markup(slide, animate=animated, mark_shape=theme["markShape"])
            if one:
                parts.append(one)
    parts.append(f'<aside class="notes">{e(slide["notes"])}</aside>')
    classes = ([f"k-{kind}"] + (["divider"] if kind == "divider" else []) + layout_classes(slide) + style_classes(slide)
               + theme["classes"])
    # Same attributes and decoration markup as renderSection() in js/slides.js; a custom ground's colours are
    # filled in by js/theme-runtime.js when the page loads.
    # Only hex can be emitted directly into CSS. Other CSS colour syntaxes are
    # validated and applied by the shared browser runtime, never interpolated.
    inline_colour = theme["custom"] and re.fullmatch(r"#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})", theme["background"])
    pairs = ([("--slide-bg", theme["background"])] if inline_colour else []) + style_vars(slide)
    style = f' style="{declarations(pairs)}"' if pairs else ""
    animate_attrs = (f' data-auto-animate=""'
                     f' data-auto-animate-easing="{AUTO_ANIMATE_EASING}"'
                     f' data-auto-animate-duration="{AUTO_ANIMATE_DURATION}"') if animated else ""
    slot_attr = f' data-background-slot="{theme["slot"]}"' if theme.get("slot") else ""
    data_attrs = "".join(f' {name}="{value}"' for name, value in style_attrs(slide)) + animate_attrs
    return (f'<section class="{" ".join(classes)}" data-slide-id="{e(slide["id"])}" data-theme-role="{theme["role"]}"'
            f' data-background-color="{e(theme["background"])}"{slot_attr}{data_attrs}{style}>' + "\n".join(parts) + "</section>")


def deck_theme_parts(deck):
    """The <html> attribute, <style> block and runtime call for deck.theme; all empty for the approved default.
    deck.theme is validated to preset keys, slot keys and #RRGGBB, so its JSON is safe inside a script."""
    normal = normalize_deck_theme(deck.get("theme"))
    resolved = resolve_deck_theme(normal) if normal else None
    if not resolved or not resolved["custom"]:
        return None, "", "", "for(const section of sections) DeckThemeRuntime.applyCustom(section);"
    style = (f'<style id="deck-theme">\n[data-deck-theme] {{ {declarations(theme_vars(resolved))} }}\n</style>\n')
    payload = json.dumps(normal, separators=(",", ":")).replace("<", "\\u003c")
    script = f"DeckThemeRuntime.applyDeckTheme(document.documentElement,{payload});"
    return resolved, f' data-deck-theme="{e(resolved["preset"])}"', style, script


def render(source):
    deck = validate(migrate(source))
    resolved, html_attr, theme_style, theme_script = deck_theme_parts(deck)
    number = 0
    sections = []
    for slide in deck["slides"]:
        if slide["kind"] == "divider":
            number += 1
        sections.append(slide_markup(slide, number, resolved))
    slides = "\n".join(sections)
    reveal_parts = []
    if deck.get("headingFont") in ("lyon", "family"):
        reveal_parts.append(f'data-heading-font="{deck["headingFont"]}"')
    if deck.get("subFont") in ("lyon", "family"):
        reveal_parts.append(f'data-deck-sub-font="{deck["subFont"]}"')
    if deck.get("bodyFont") in ("lyon", "family"):
        reveal_parts.append(f'data-deck-body-font="{deck["bodyFont"]}"')
    type_pairs = deck_type_vars(deck)
    if type_pairs:
        reveal_parts.append(f'style="{declarations(type_pairs)}"')
    reveal_attrs = (" " + " ".join(reveal_parts)) if reveal_parts else ""
    return f'''<!DOCTYPE html>
<html lang="en-GB"{html_attr}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(deck["title"])}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@600;700&family=Inter:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="vendor/reveal/reveal.css">
<link rel="stylesheet" href="css/talk.css">
<link rel="stylesheet" href="css/slides.css">
<link rel="stylesheet" href="css/theme.css">
{theme_style}<style>
.reveal .notes{{white-space:pre-wrap;}}
/* The slide alone, scaled to fit at 16:9, on black letterbox bars; S opens Reveal's speaker view. */
html,body,.reveal-viewport{{background:#000 !important;}}
.reveal .backgrounds{{display:none;}}
.reveal .slides{{overflow:hidden;}}
.reveal.overview .slides{{overflow:visible;}}
</style>
</head>
<body>
<div class="reveal"{reveal_attrs}><div class="slides">{slides}</div></div>
<script src="vendor/reveal/reveal.js"></script>
<script src="vendor/reveal/plugin/notes/notes.js"></script>
<script src="js/theme-data.js"></script>
<script src="js/theme-runtime.js"></script>
<script src="js/magic-rotate.js"></script>
<script>
// Custom grounds get their text, label and mark colours from the same runtime as the editor.
const sections=[...document.querySelectorAll('.slides > section')];
{theme_script}
const deck = new Reveal({{hash:true,width:1280,height:720,margin:0,center:true,embedded:false,controls:false,progress:false,slideNumber:false,transition:'fade',transitionSpeed:'fast',autoAnimateEasing:'cubic-bezier(0.22, 1, 0.36, 1)',autoAnimateDuration:0.75,autoAnimateUnmatched:true,autoAnimateMatcher(fromSlide,toSlide){{return MagicMoveRotation.adjust(this.getAutoAnimatePairs(fromSlide,toSlide).filter(({{from,to}})=>!from.closest('.is-hidden, .is-cleared')&&!to.closest('.is-hidden, .is-cleared')),this);}},plugins:[RevealNotes]}});
MagicMoveRotation.install(deck);
deck.initialize().then(()=>{{
  // Keep marks clear of text, as in the editor; again once fonts (and any per-slide overrides) have loaded.
  const clear=()=>sections.forEach(s=>DeckThemeRuntime.clearMarks(s));
  clear();
  document.fonts&&document.fonts.ready.then(clear);
  const root=document.querySelector('.reveal');
  const faces={{allo:['650 60px "Allo"','400 24px "Allo"'],lyon:['400 60px "Lyon Text"','italic 400 60px "Lyon Text"','400 24px "Lyon Text"'],family:['400 60px "Test Family"','italic 400 60px "Test Family"','400 24px "Test Family"']}};
  const used=[...new Set([root?.dataset.headingFont,root?.dataset.deckSubFont,root?.dataset.deckBodyFont,...sections.flatMap(s=>[s.dataset.titleFont,s.dataset.bodyFont])].filter(f=>faces[f]))];
  if(used.length&&document.fonts&&document.fonts.load){{Promise.all(used.flatMap(f=>faces[f].map(spec=>document.fonts.load(spec)))).then(clear,()=>{{}});}}
}});
// Escape peels back fullscreen, an overlay, the overview (O) or the pause screen; Reveal's own Escape opens the overview.
document.addEventListener('keydown',e=>{{if(e.key!=='Escape')return;e.preventDefault();e.stopImmediatePropagation();if(document.fullscreenElement)document.exitFullscreen();else if(deck.isOverlayOpen())deck.closeOverlay();else if(deck.isOverview())deck.toggleOverview(false);else if(deck.isPaused())deck.togglePause(false);}},true);
addEventListener('click',e=>{{if(e.button!==0||e.target.closest('a,button'))return;e.shiftKey?deck.prev():deck.next();}});
</script>
</body></html>
'''


def main():
    source = json.loads((ROOT / "slides.json").read_text())
    (ROOT / "index.html").write_text(render(source))
    print(f'wrote index.html with {len(migrate(source)["slides"])} slides')


if __name__ == "__main__":
    main()
