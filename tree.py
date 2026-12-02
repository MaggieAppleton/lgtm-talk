"""Editor v2 element tree: the Python mirror of js/html-tree.js and js/tree.js.

Tokenizer and tree (parse_html, serialize_html, parse_attrs, decode_entities), the style vocabulary (STYLE_PROPS,
node_css, colour_css), conversion (derive_tree, materialize) and validation (validate_tree). tests/test_tree.py runs
both languages and compares them. docs/editor-v2/spec.md is the contract.
"""
import html as _html
import math
import re

# --- css numbers (build.py imports these) --------------------------------------------------------------------------


def css_number(value, places=1):
    """Round half up to `places` decimals, without negative zero. Mirrors cssNumber() in js/slides.js."""
    factor = 10 ** places
    rounded = math.floor(value * factor + 0.5) / factor + 0.0
    return str(int(rounded)) if rounded.is_integer() else repr(rounded)


def is_num(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def in_range(value, bounds):
    return is_num(value) and bounds[0] <= value <= bounds[1]


def is_int(value):
    return is_num(value) and float(value).is_integer()


# --- html tokenizer and tree ----------------------------------------------------------------------------------------

VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
_COMMENT = re.compile(r"<!--[\s\S]*?-->")
_CLOSE = re.compile(r"</([A-Za-z][A-Za-z0-9-]*)\s*>")
_OPEN = re.compile(r"<([A-Za-z][A-Za-z0-9-]*)((?:\s+[^\s\"'>/=]+(?:\s*=\s*(?:\"[^\"]*\"|'[^']*'|[^\s\"'=<>`]+))?)*)\s*(/?)>")
_ATTR = re.compile(r"\s+([^\s\"'>/=]+)(?:\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|([^\s\"'=<>`]+)))?")
_WS = re.compile(r"[ \t\n\r\f]*")


def tokenize(source):
    s = str(source)
    out = []
    text = []
    i = 0

    def flush():
        if text:
            out.append({"t": "text", "raw": "".join(text)})
            text.clear()

    while i < len(s):
        if s[i] == "<":
            m = _COMMENT.match(s, i)
            if m:
                flush()
                out.append({"t": "comment", "raw": m[0]})
                i = m.end()
                continue
            m = _CLOSE.match(s, i)
            if m:
                flush()
                out.append({"t": "close", "raw": m[0], "name": m[1].lower()})
                i = m.end()
                continue
            m = _OPEN.match(s, i)
            if m:
                flush()
                out.append({"t": "open", "raw": m[0], "name": m[1].lower(), "attrs": m[2] or "", "self": m[3] == "/"})
                i = m.end()
                continue
        nxt = s.find("<", i + 1)
        end = len(s) if nxt < 0 else nxt
        text.append(s[i:end])
        i = end
    flush()
    return out


def parse_html(source):
    root = {"name": "#root", "open": "", "attrs": "", "close": "", "children": []}
    stack = [root]
    for tok in tokenize(source):
        top = stack[-1]
        if tok["t"] == "text":
            top["children"].append({"text": tok["raw"]})
        elif tok["t"] == "comment":
            top["children"].append({"comment": tok["raw"]})
        elif tok["t"] == "open":
            el = {"name": tok["name"], "open": tok["raw"], "attrs": tok["attrs"], "close": "", "children": []}
            top["children"].append(el)
            if not tok["self"] and tok["name"] not in VOID_TAGS:
                stack.append(el)
        else:
            k = len(stack) - 1
            while k > 0 and stack[k]["name"] != tok["name"]:
                k -= 1
            if k > 0:
                stack[k]["close"] = tok["raw"]
                del stack[k:]
            else:
                top["children"].append({"text": tok["raw"]})
    return root


def serialize_html(node):
    if isinstance(node, list):
        return "".join(serialize_html(n) for n in node)
    if "text" in node:
        return node["text"]
    if "comment" in node:
        return node["comment"]
    return node["open"] + "".join(serialize_html(c) for c in node["children"]) + node["close"]


def parse_attrs(raw):
    out = []
    for m in _ATTR.finditer(raw or ""):
        value = m[2] if m[2] is not None else m[3] if m[3] is not None else m[4]
        out.append((m[1].lower(), value))
    return out


_NAMED = {"amp": "&", "lt": "<", "gt": ">", "quot": '"', "apos": "'", "nbsp": " "}
_ENTITY = re.compile(r"&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos|nbsp);")


def decode_entities(s):
    def sub(m):
        ref = m[1]
        if ref[0] != "#":
            return _NAMED[ref]
        code = int(ref[2:], 16) if ref[1] == "x" else int(ref[1:])
        return chr(code) if 0 < code <= 0x10FFFF and not 0xD800 <= code <= 0xDFFF else m[0]
    return _ENTITY.sub(sub, str(s))


def escape_attr(s):
    return _html.escape(str(s), quote=True)


def is_whitespace(s):
    return _WS.fullmatch(s) is not None


# --- schema ---------------------------------------------------------------------------------------------------------

TREE_VERSION = 1
NODE_TYPES = ("frame", "text", "image", "video", "svg", "media", "embed")
SLOTS = {
    "frame": ("copy", "pair"),
    "text": ("title", "sub", "body", "title-item", "sub-item", "body-item", "body-item-title", "body-item-desc"),
    "media": ("media", "media2"),
    "embed": ("html",),
}
ITEM_SLOTS = ("title-item", "sub-item", "body-item", "body-item-title", "body-item-desc")
SLOT_TAGS = ("h1", "h2", "h3", "h4", "h5", "h6", "p", "div", "span")
TAGS = (
    "div", "span", "p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "figure", "figcaption", "blockquote",
    "section", "article", "header", "footer", "strong", "em", "b", "i", "small", "code", "pre", "br", "hr", "img", "video",
    "svg", "label", "dl", "dt", "dd", "sup", "sub", "mark", "s", "u", "time", "q", "cite", "abbr",
    "table", "thead", "tbody", "tr", "td", "th", "caption",
)
RESERVED_IDS = ("copy", "title", "sub", "body", "media", "media2", "pair", "mark")
NODE_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,47}")
ATTR_NAME = re.compile(r"(?:data-(?!node)[a-z0-9_.:-]+|aria-[a-z]+|role|alt|title|lang|dir|id|width|height|viewbox"
                       r"|preserveaspectratio|fill|stroke|xmlns|loading|decoding|draggable|muted|loop|playsinline|autoplay|preload)")
SVG_ATTR_NAME = re.compile(r"(?!on)(?!(?:xlink:)?href$|src$|srcdoc$)[a-z][a-z0-9:-]*")
CLASS_WORDS = re.compile(r"[A-Za-z0-9_-]+(?: [A-Za-z0-9_-]+)*")
UNSAFE_CSS = re.compile(r"[<>{}@\\]|url\s*\(|expression\s*\(|javascript:|vbscript:", re.I)
UNSAFE_MARKUP = re.compile(r"<(?:script|style|iframe|object|embed|link|meta|base|form|foreignobject)\b|\son[a-z]+\s*=|\bsrcdoc\s*="
                           r"|(?:javascript|vbscript):|data:text/html", re.I)

# --- tokens and vocabulary ------------------------------------------------------------------------------------------

COLOUR_BASES = ("paper", "ink", "a1", "a2", "a3", "fg", "bg", "label", "mark")
COLOUR_ALPHAS = (5, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90)
TYPE_SCALE = (12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 44, 48, 56, 60, 64, 72, 80, 88, 96, 112, 120, 144, 160)
TYPE_ROLES = ("title", "heading", "sub", "body", "label", "byline")
WEIGHTS = (200, 300, 350, 400, 450, 500, 550, 600, 650, 700, 800, 900)
SHADOW_PRESETS = ("none", "hairline", "frame", "soft", "lifted")
FONT_STACKS = {"allo": "var(--font-slide)", "lyon": "'Lyon Text', Georgia, serif", "family": "'Test Family', Georgia, serif"}
COLOUR_VARS = {
    "paper": "var(--theme-paper)", "ink": "var(--theme-ink)", "a1": "var(--theme-a1)", "a2": "var(--theme-a2)",
    "a3": "var(--theme-a3-fill, var(--theme-a3))", "fg": "var(--slide-fg)", "bg": "var(--slide-bg)",
    "label": "var(--slide-label)", "mark": "var(--slide-mark)",
}
ROLE_SIZES = {
    "title": "var(--heading-title-size)", "heading": "var(--heading-content-size)", "sub": "var(--sub-size)",
    "body": "var(--body-size)", "label": "var(--label-size)", "byline": "var(--byline-size)",
}
FOCUS = {
    "center": "center", "top": "top", "bottom": "bottom", "left": "left", "right": "right",
    "top-left": "left top", "top-right": "right top", "bottom-left": "left bottom", "bottom-right": "right bottom",
}
SIDES = {
    "all": lambda w: w, "top": lambda w: f"{w} 0 0", "bottom": lambda w: f"0 0 {w}", "left": lambda w: f"0 0 0 {w}",
    "right": lambda w: f"0 {w} 0 0", "x": lambda w: f"0 {w}", "y": lambda w: f"{w} 0",
}
SHADOW_RANGES = {"x": [-100, 100], "y": [-100, 100], "blur": [0, 200], "spread": [-100, 100]}
_COLOUR_TOKEN = re.compile(rf"({'|'.join(COLOUR_BASES)})(?:/({'|'.join(str(a) for a in COLOUR_ALPHAS)}))?")


def is_colour_token(value):
    return isinstance(value, str) and _COLOUR_TOKEN.fullmatch(value) is not None


def colour_css(token):
    m = _COLOUR_TOKEN.fullmatch(token) if isinstance(token, str) else None
    if not m:
        return None
    base = COLOUR_VARS[m[1]]
    return f"color-mix(in srgb, {base} {m[2]}%, transparent)" if m[2] else base


def _num(group, lo, hi, places):
    return {"group": group, "type": "number", "range": [lo, hi], "places": places}


def _int(group, lo, hi):
    return {"group": group, "type": "int", "range": [lo, hi]}


def _choice(group, *choices):
    return {"group": group, "type": "choice", "choices": list(choices)}


# Key order is emission order. Mirrors STYLE_PROPS in js/tree.js (compared as JSON).
STYLE_PROPS = {
    "x": _num("layout", -2560, 2560, 1),
    "y": _num("layout", -2560, 2560, 1),
    "w": _num("layout", 8, 2560, 1),
    "h": _num("layout", 8, 1440, 1),
    "scale": _num("layout", 0.25, 4, 2),
    "rotate": _num("layout", -180, 180, 1),
    "position": _choice("layout", "static", "relative", "absolute"),
    "left": _num("layout", -2560, 2560, 1),
    "top": _num("layout", -2560, 2560, 1),
    "z": _int("layout", 0, 99),
    "alignSelf": _choice("layout", "auto", "start", "center", "end", "stretch"),
    "grow": _int("layout", 0, 10),
    "display": _choice("flex", "block", "flex", "grid", "contents", "none"),
    "direction": _choice("flex", "row", "column", "row-reverse", "column-reverse"),
    "wrap": _choice("flex", "nowrap", "wrap"),
    "gap": _num("flex", 0, 400, 1),
    "rowGap": _num("flex", 0, 400, 1),
    "columnGap": _num("flex", 0, 400, 1),
    "align": _choice("flex", "start", "center", "end", "stretch", "baseline"),
    "justify": _choice("flex", "start", "center", "end", "space-between", "space-around", "space-evenly"),
    "columns": _int("flex", 1, 12),
    "padding": {"group": "flex", "type": "padding", "range": [0, 400], "places": 1},
    "font": _choice("type", "allo", "lyon", "family"),
    "fontSize": {"group": "type", "type": "size"},
    "fontWeight": {"group": "type", "type": "weight"},
    "lineHeight": _num("type", 0.8, 2, 2),
    "tracking": _num("type", -0.08, 0.16, 3),
    "textAlign": _choice("type", "left", "center", "right"),
    "textWrap": _choice("type", "wrap", "balance", "pretty"),
    "color": {"group": "type", "type": "colour"},
    "bulletSize": _num("list", 40, 200, 0),
    "bulletColor": {"group": "list", "type": "colour"},
    "bulletIndent": _num("list", 0.6, 3, 2),
    "itemGap": _num("list", 0, 200, 1),
    "background": {"group": "fill", "type": "colour"},
    "borderWidth": {"group": "fill", "type": "border", "range": [1, 16]},
    "borderStyle": _choice("fill", "solid", "dashed", "dotted"),
    "borderColor": {"group": "fill", "type": "colour"},
    "borderSides": _choice("fill", "all", "top", "bottom", "left", "right", "x", "y"),
    "radius": _num("fill", 0, 999, 1),
    "shadow": {"group": "fill", "type": "shadow"},
    "fit": _choice("image", "contain", "cover", "fill", "none"),
    "focus": _choice("image", *FOCUS),
    "opacity": _num("effects", 0, 100, 0),
    "blur": _num("effects", 0, 40, 1),
    "blend": _choice("effects", "normal", "multiply", "screen", "overlay", "soft-light", "darken", "lighten"),
}
GEOMETRY = ("x", "y", "w", "scale")
SURFACE = {"background", "borderWidth", "borderStyle", "borderColor", "borderSides", "radius", "shadow", "fit", "focus"}


def _valid_shadow(value):
    if isinstance(value, str):
        return value in SHADOW_PRESETS
    if not isinstance(value, dict):
        return False
    for key, v in value.items():
        if key == "color":
            if not is_colour_token(v):
                return False
        elif key not in SHADOW_RANGES or not in_range(v, SHADOW_RANGES[key]):
            return False
    return True


def valid_style_value(key, value):
    spec = STYLE_PROPS.get(key)
    if not spec:
        return False
    kind = spec["type"]
    if kind == "number":
        return in_range(value, spec["range"])
    if kind == "int":
        return is_int(value) and in_range(value, spec["range"])
    if kind == "choice":
        return isinstance(value, str) and value in spec["choices"]
    if kind == "colour":
        return is_colour_token(value)
    if kind == "size":
        return (isinstance(value, str) and value in TYPE_ROLES) or (is_num(value) and value in TYPE_SCALE)
    if kind == "weight":
        return is_num(value) and value in WEIGHTS
    if kind == "padding":
        return in_range(value, spec["range"]) or (
            isinstance(value, list) and len(value) == 4 and all(in_range(p, spec["range"]) for p in value))
    if kind == "border":
        return value == "hairline" or (is_int(value) and in_range(value, spec["range"]))
    if kind == "shadow":
        return _valid_shadow(value)
    return False


def style_of(style):
    """The valid part of a style object, in vocabulary order."""
    if not isinstance(style, dict):
        return {}
    return {key: style[key] for key in STYLE_PROPS if key in style and valid_style_value(key, style[key])}


def _px(v):
    return f"{css_number(v)}px"


def _int_text(v):
    return str(int(v))


def _shadow_css(v):
    if isinstance(v, str):
        return "none" if v == "none" else f"var(--shadow-{v})"
    n = lambda k: _px(v.get(k, 0))
    return f"{n('x')} {n('y')} {n('blur')} {n('spread')} {colour_css(v.get('color') or 'fg/20')}"


def _decls_for(key, st):
    v = st[key]
    simple = {
        "h": lambda: [("height", _px(v))],
        "rotate": lambda: [("rotate", f"{css_number(v)}deg")],
        "position": lambda: [("position", v)],
        "left": lambda: [("left", _px(v))],
        "top": lambda: [("top", _px(v))],
        "z": lambda: [("z-index", _int_text(v))],
        "alignSelf": lambda: [("align-self", v)],
        "grow": lambda: [("flex-grow", _int_text(v))],
        "display": lambda: [("display", v)],
        "direction": lambda: [("flex-direction", v)],
        "wrap": lambda: [("flex-wrap", v)],
        "gap": lambda: [("gap", _px(v))],
        "rowGap": lambda: [("row-gap", _px(v))],
        "columnGap": lambda: [("column-gap", _px(v))],
        "align": lambda: [("align-items", v)],
        "justify": lambda: [("justify-content", v)],
        "columns": lambda: [("grid-template-columns", f"repeat({_int_text(v)}, minmax(0, 1fr))")],
        "padding": lambda: [("padding", " ".join(_px(p) for p in v) if isinstance(v, list) else _px(v))],
        "font": lambda: [("font-family", FONT_STACKS[v])],
        "fontSize": lambda: [("font-size", ROLE_SIZES[v] if isinstance(v, str) else _px(v))],
        "fontWeight": lambda: [("font-weight", _int_text(v))],
        "lineHeight": lambda: [("line-height", css_number(v, 2))],
        "tracking": lambda: [("letter-spacing", f"{css_number(v, 3)}em")],
        "textAlign": lambda: [("text-align", v)],
        "textWrap": lambda: [("text-wrap", v)],
        "color": lambda: [("color", colour_css(v))],
        "bulletSize": lambda: [("--slide-bullet-size", f"{css_number(v / 100, 2)}em")],
        "bulletColor": lambda: [("--slide-small-mark", colour_css(v))],
        "bulletIndent": lambda: [("--bullet-indent", f"{css_number(v, 2)}em")],
        "itemGap": lambda: [("--list-gap", _px(v))],
        "background": lambda: [("background", colour_css(v))],
        "radius": lambda: [("border-radius", _px(v))],
        "shadow": lambda: [("box-shadow", _shadow_css(v))],
        "fit": lambda: [("object-fit", v)],
        "focus": lambda: [("object-position", FOCUS[v])],
        "opacity": lambda: [("opacity", css_number(v / 100, 2))],
        "blur": lambda: [("filter", f"blur({_px(v)})")],
        "blend": lambda: [("mix-blend-mode", v)],
    }
    if key in simple:
        return simple[key]()
    if key == "borderWidth":
        w = "0.5px" if v == "hairline" else _px(v)
        return [("border-width", SIDES[st.get("borderSides", "all")](w)), ("border-style", st.get("borderStyle", "solid")),
                ("border-color", colour_css(st.get("borderColor", "fg/20")))]
    if key == "borderStyle":
        return [] if "borderWidth" in st else [("border-style", v)]
    if key == "borderColor":
        return [] if "borderWidth" in st else [("border-color", colour_css(v))]
    return []


def node_css(style, media=False):
    """{classes, vars, decls, inner}, as nodeCss() in js/tree.js."""
    st = style_of(style)
    classes, vars_, decls, inner = [], [], [], []
    if any(k in st for k in GEOMETRY):
        classes += ["has-box"] + (["box-w"] if "w" in st else [])
    if "z" in st:
        classes.append("box-z")
    if "x" in st:
        vars_.append(("--box-x", _px(st["x"])))
    if "y" in st:
        vars_.append(("--box-y", _px(st["y"])))
    if "w" in st:
        vars_.append(("--box-w", _px(st["w"])))
    if "scale" in st:
        vars_.append(("--box-scale", css_number(st["scale"], 2)))
    for key in st:
        if key in GEOMETRY:
            continue
        (inner if media and key in SURFACE else decls).extend(_decls_for(key, st))
    return {"classes": classes, "vars": vars_, "decls": decls, "inner": inner}


def style_text(css, pairs):
    """Authored CSS first, then declarations: "a: 1; b: 2". Mirrors styleText() in js/tree-render.js."""
    parts = []
    authored = re.sub(r";\s*$", "", str(css or "").strip()).strip()
    if authored:
        parts.append(authored)
    parts += [f"{k}: {v}" for k, v in pairs]
    return "; ".join(parts)


# --- conversion -----------------------------------------------------------------------------------------------------


class _IdPool:
    def __init__(self):
        self.taken = set(RESERVED_IDS)

    def take(self, base):
        word = base if NODE_ID.fullmatch(base or "") else "node"
        if word not in self.taken:
            self.taken.add(word)
            return word
        n = 2
        while True:
            candidate = f"{word}-{n}"
            if NODE_ID.fullmatch(candidate) and candidate not in self.taken:
                self.taken.add(candidate)
                return candidate
            n += 1


def _box_style(slide, key):
    from deck import BOX_RANGES
    boxes = slide.get("boxes")
    box = boxes.get(key) if isinstance(boxes, dict) else None
    if not isinstance(box, dict):
        return None
    out = {k: box[k] for k in GEOMETRY if in_range(box.get(k), BOX_RANGES[k])}
    return out or None


def _with_style(node, style):
    if style:
        node["style"] = style
    return node


class ConvertError(ValueError):
    pass


def _scene_nodes(children, ids, slide, boxed):
    nodes = []
    gap = False
    for child in children:
        if "comment" in child:
            continue
        if "text" in child:
            if not is_whitespace(child["text"]):
                raise ConvertError("Text outside an element")
            gap = True
            continue
        node = _scene_node(child, ids, slide, boxed)
        if gap and nodes:
            node["space"] = True
        gap = False
        nodes.append(node)
    return nodes


def _scene_node(el, ids, slide, boxed):
    tag = el["name"]
    if tag not in TAGS:
        raise ConvertError(f"<{tag}> can't be converted")
    node = {"id": "", "type": "frame", "tag": tag}
    attrs = {}
    cls = css = slot = item = src = None
    seen = set()
    for name, raw in parse_attrs(el["attrs"]):
        if name in seen:
            continue
        seen.add(name)
        value = decode_entities(raw if raw is not None else "")
        if name == "class":
            cls = " ".join(w for w in re.split(r"[ \t\n\r\f]+", value) if w)
        elif name == "style":
            css = value.strip()
        elif name == "src" and tag in ("img", "video"):
            src = value
        elif name == "data-slot":
            slot = value
        elif name == "data-item-index":
            item = value
        elif (SVG_ATTR_NAME if tag == "svg" else ATTR_NAME).fullmatch(name):
            attrs[name] = value
        else:
            raise ConvertError(f"The {name} attribute can't be converted")
    if cls and not CLASS_WORDS.fullmatch(cls):
        raise ConvertError(f'Class "{cls}" can\'t be converted')
    if css and UNSAFE_CSS.search(css):
        raise ConvertError("Inline style can't be converted")
    bound = slot is not None and tag in SLOT_TAGS and slot in SLOTS["text"]
    if slot is not None:
        attrs["data-slot"] = slot
    if item is not None:
        attrs["data-item-index"] = item
    data_id = attrs.get("data-id")
    base = None
    if bound:
        node["type"] = "text"
        node["slot"] = slot
        if slot in ITEM_SLOTS:
            node["item"] = int(item) if item is not None and re.fullmatch(r"\d+", item) else 0
        base = f"{slot}-{node['item']}" if slot in ITEM_SLOTS else slot
    elif tag == "img":
        node["type"] = "image"
        if el["children"]:
            raise ConvertError("<img> with content")
    elif tag == "video":
        node["type"] = "video"
        if any("text" not in c or not is_whitespace(c["text"]) for c in el["children"]):
            raise ConvertError("<video> with sources")
    elif tag == "svg":
        node["type"] = "svg"
        node["markup"] = serialize_html(el["children"])
        if UNSAFE_MARKUP.search(node["markup"]):
            raise ConvertError("SVG content can't be converted")
    elif any("text" in c and not is_whitespace(c["text"]) for c in el["children"]):
        node["type"] = "text"
        node["html"] = serialize_html(el["children"])
        if UNSAFE_MARKUP.search(node["html"]):
            raise ConvertError("Text content can't be converted")
    node["id"] = ids.take(data_id if data_id and NODE_ID.fullmatch(data_id) else base or tag)
    if cls:
        node["class"] = cls
    if attrs:
        node["attrs"] = attrs
    if css:
        node["css"] = css
    if src is not None:
        node["src"] = src
    if bound and slot in ("title", "sub", "body") and slot not in boxed:
        boxed.add(slot)
        st = _box_style(slide, slot)
        if st:
            node["style"] = st
    if node["type"] == "frame":
        node["children"] = _scene_nodes(el["children"], ids, slide, boxed)
    return node


def derive_tree(slide):
    """The tree a slide's fields describe today. Mirrors deriveTree() in js/tree.js; raises ConvertError when an
    inline scene uses something the tree can't hold."""
    from build import is_inline_scene, layout_of
    from deck import KINDS
    kind = slide.get("kind") if slide.get("kind") in KINDS else "text"
    ids = _IdPool()

    def text(slot):
        return _with_style({"id": slot, "type": "text", "slot": slot, "morph": True}, _box_style(slide, slot))

    nodes = []
    if kind == "divider":
        nodes += [text("sub"), text("title")]
    else:
        nodes.append({"id": "copy", "type": "frame", "slot": "copy", "children": [text("title"), text("sub"), text("body")]})

        def media(suffix):
            if not suffix and slide.get("html"):
                if not is_inline_scene(slide["html"]):
                    return _with_style({"id": "media", "type": "embed", "slot": "html"}, _box_style(slide, "media"))
                root = parse_html(slide["html"].strip())
                frame = _with_style({"id": "media", "type": "frame", "class": "custom-html ft-inline"}, _box_style(slide, "media"))
                frame["children"] = _scene_nodes(root["children"], ids, slide, set())
                return frame
            return _with_style({"id": f"media{suffix}", "type": "media", "slot": f"media{suffix}"},
                               _box_style(slide, f"media{suffix}"))

        if layout_of({**slide, "kind": kind}) == "two-up":
            nodes.append({"id": "pair", "type": "frame", "slot": "pair", "children": [media(""), media("2")]})
        else:
            nodes.append(media(""))
    tree = {"v": TREE_VERSION, "nodes": nodes}
    mark = _box_style(slide, "mark")
    if mark:
        tree["mark"] = {"style": mark}
    return tree


def is_tree_slide(slide):
    tree = slide.get("tree") if isinstance(slide, dict) else None
    return isinstance(tree, dict) and tree.get("v") == TREE_VERSION and isinstance(tree.get("nodes"), list)


def carries_match_key(node):
    """Whether a node, or anything inside it, carries its own Magic Move key. Mirrors carriesMatchKey() in js/tree.js."""
    if not isinstance(node, dict):
        return False
    data_id = (node.get("attrs") or {}).get("data-id")
    if isinstance(data_id, str) and data_id:
        return True
    if node.get("morph") is True or node.get("type") in ("media", "image", "video"):
        return True
    if node.get("type") == "svg" and re.search(r"\bdata-id\s*=", node.get("markup") or ""):
        return True
    children = node.get("children")
    return any(carries_match_key(c) for c in (children if isinstance(children, list) else []))


def frame_attrs(node):
    """A frame's attributes as rendered: without data-id over a child with a match key. As frameAttrs() in js."""
    attrs = node.get("attrs") or {}
    if "data-id" not in attrs or not any(carries_match_key(c) for c in (node.get("children") or [])):
        return attrs
    return {k: v for k, v in attrs.items() if k != "data-id"}


def materialize(slide):
    """Convert a slide in place, as materialize() in js/tree.js. Returns the tree."""
    if is_tree_slide(slide):
        return slide["tree"]
    slide["tree"] = derive_tree(slide)
    slide.pop("boxes", None)
    return slide["tree"]


# --- validation -----------------------------------------------------------------------------------------------------

NODE_KEYS = {"id", "type", "tag", "class", "attrs", "css", "style", "children", "space", "text", "html", "slot", "item",
             "src", "markup", "morph"}
MAX_NODES = 3000
MAX_DEPTH = 40


def _validate_style(style, where):
    if not isinstance(style, dict):
        raise ValueError(f"{where} style must be an object.")
    for key, value in style.items():
        if key not in STYLE_PROPS:
            raise ValueError(f"{where} style has an unknown setting: {str(key)[:40]}.")
        if not valid_style_value(key, value):
            raise ValueError(f"{where} style {key} has an invalid value.")


def _validate_src(src, where):
    from urllib.parse import urlsplit
    if not isinstance(src, str) or len(src) > 4000:
        raise ValueError(f"{where} src must be text.")
    if urlsplit(src).scheme.lower() not in {"", "https", "http"} or src.startswith("//"):
        raise ValueError(f"{where} src must be a relative path or an HTTP(S) URL.")


def _validate_node(node, label, ids, depth, count):
    if not isinstance(node, dict):
        raise ValueError(f"{label} has a node that isn't an object.")
    count[0] += 1
    if count[0] > MAX_NODES or depth > MAX_DEPTH:
        raise ValueError(f"{label} tree is too large.")
    unknown = set(node) - NODE_KEYS
    if unknown:
        raise ValueError(f"{label} has a node with an unknown field: {sorted(unknown)[0][:40]}.")
    node_id = node.get("id")
    if not isinstance(node_id, str) or not NODE_ID.fullmatch(node_id):
        raise ValueError(f"{label} has a node without an id of lowercase letters, digits and hyphens.")
    where = f"{label} node {node_id}"
    if node_id in ids or node_id == "mark":
        raise ValueError(f"{where}: id is used twice.")
    ids.add(node_id)
    kind = node.get("type")
    if kind not in NODE_TYPES:
        raise ValueError(f"{where} type must be one of {', '.join(NODE_TYPES)}.")
    if "tag" in node and (not isinstance(node["tag"], str) or node["tag"] not in TAGS):
        raise ValueError(f"{where} tag is not allowed.")
    if "class" in node and (not isinstance(node["class"], str) or not CLASS_WORDS.fullmatch(node["class"])):
        raise ValueError(f"{where} class must be words of letters, digits, hyphens and underscores.")
    if "attrs" in node:
        attrs = node["attrs"]
        if not isinstance(attrs, dict):
            raise ValueError(f"{where} attrs must be an object.")
        names = SVG_ATTR_NAME if kind == "svg" else ATTR_NAME
        for name, value in attrs.items():
            if not isinstance(name, str) or not names.fullmatch(name):
                raise ValueError(f"{where} attribute {str(name)[:40]} is not allowed.")
            if not isinstance(value, str) or len(value) > 4000:
                raise ValueError(f"{where} attribute {name} must be text.")
    if "css" in node and (not isinstance(node["css"], str) or len(node["css"]) > 20000 or UNSAFE_CSS.search(node["css"])):
        raise ValueError(f"{where} css must be plain declarations (no blocks, at-rules, escapes or url()).")
    if "style" in node:
        _validate_style(node["style"], where)
    if "space" in node and node["space"] is not True:
        raise ValueError(f"{where} space must be true or absent.")
    if "morph" in node and (node["morph"] is not True or kind != "text" or "slot" not in node):
        raise ValueError(f"{where} morph is only for bound text.")
    if "slot" in node and (kind not in SLOTS or node["slot"] not in SLOTS[kind]):
        raise ValueError(f"{where} slot is not one a {kind} node can bind.")
    if "item" in node and (not is_int(node["item"]) or not 0 <= node["item"] <= 999 or node.get("slot") not in ITEM_SLOTS):
        raise ValueError(f"{where} item must be a whole number on an item slot.")
    content = [k for k in ("text", "html", "slot") if k in node]
    if kind == "text":
        if len(content) != 1:
            raise ValueError(f"{where} needs exactly one of text, html or slot.")
        for key in ("text", "html"):
            if key in node and (not isinstance(node[key], str) or len(node[key]) > 200000):
                raise ValueError(f"{where} {key} must be text.")
        if "html" in node and UNSAFE_MARKUP.search(node["html"]):
            raise ValueError(f"{where} html has something unsafe in it.")
    elif "text" in node or "html" in node:
        raise ValueError(f"{where}: only text nodes have text or html.")
    if kind in ("media", "embed") and "slot" not in node:
        raise ValueError(f"{where} needs a slot.")
    if "src" in node:
        if kind not in ("image", "video"):
            raise ValueError(f"{where}: only images and videos have src.")
        _validate_src(node["src"], where)
    if "markup" in node and (kind != "svg" or not isinstance(node["markup"], str) or len(node["markup"]) > 500000
                             or UNSAFE_MARKUP.search(node["markup"])):
        raise ValueError(f"{where} markup must be safe SVG content on an svg node.")
    if "children" in node:
        if kind != "frame" or not isinstance(node["children"], list):
            raise ValueError(f"{where}: only frames have children.")
        for child in node["children"]:
            _validate_node(child, label, ids, depth + 1, count)


def validate_tree(slide, label):
    """slide.tree: nodes, ids, tags, attributes, safety and every style value. Raises ValueError naming the node."""
    if "tree" not in slide:
        return
    tree = slide["tree"]
    if not isinstance(tree, dict) or tree.get("v") != TREE_VERSION or not isinstance(tree.get("nodes"), list):
        raise ValueError(f"{label} tree must be {{\"v\": 1, \"nodes\": [...]}}.")
    if set(tree) - {"v", "nodes", "mark"}:
        raise ValueError(f"{label} tree has an unknown field.")
    if "boxes" in slide:
        raise ValueError(f"{label} has a tree, so its boxes belong in the tree's node styles.")
    if "mark" in tree:
        mark = tree["mark"]
        if not isinstance(mark, dict) or set(mark) - {"style"}:
            raise ValueError(f"{label} tree mark must be {{\"style\": {{...}}}}.")
        if "style" in mark:
            _validate_style(mark["style"], f"{label} mark")
    ids = set()
    count = [0]
    for node in tree["nodes"]:
        _validate_node(node, label, ids, 0, count)
