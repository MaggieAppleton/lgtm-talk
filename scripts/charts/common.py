"""Shared helpers and live diagram tokens for Slides 4-6 chart generators."""
import json
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "research" / "charts"
OUT_DIR = ROOT / "assets" / "diagrams"

# Live diagram tokens with Walnut & teal fallbacks (css/slides.css .reveal section)
FG = "var(--diag-fg, #2B201A)"
MUTED = "var(--diag-muted, #6E655E)"
LINE = "var(--diag-line, #A59D95)"
SUBTLE = "var(--diag-subtle, #C4BEB5)"
FAINT = "var(--diag-faint, #D7D2C9)"
BG = "var(--diag-bg, #EDE3D0)"
HERO = "var(--diag-label, #673C34)"   # a1 on paper grounds, a2 on ink grounds
FONT = "var(--font-slide, Allo, system-ui, sans-serif)"

# Cohesive editorial type scale across Slides 4-6
S_CALLOUT = 25   # Key takeaway headline
S_TITLE = 21     # Panel title (Slide 6)
S_VAL = 19       # Primary endpoint / landmark number
S_TXT = 17       # Axis ticks, landmark names, sub-labels
S_NOTE = 15      # Quiet annotations (working day / week) & source caption


def load_json(name):
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


def parse_date(s):
    y, m, dd = map(int, s.split("-"))
    return date(y, m, dd)


def frac_year(dt):
    start = date(dt.year, 1, 1)
    days = (date(dt.year + 1, 1, 1) - start).days
    return dt.year + (dt - start).days / days


def fmt(v):
    s = f"{v:.1f}"
    return s[:-2] if s.endswith(".0") else s


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def text(x, y, s, size=S_TXT, weight=400, fill=FG, anchor="start", halo=False, extra=""):
    h = (f' stroke="{BG}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"'
         if halo else "")
    return (f'<text x="{fmt(x)}" y="{fmt(y)}" font-size="{size}" font-weight="{weight}" '
            f'fill="{fill}" text-anchor="{anchor}"{h}{extra}>{esc(s)}</text>')


def baseline(x0, x1, y):
    return f'<path d="M{fmt(x0)} {fmt(y)} H{fmt(x1)}" stroke="{FG}" stroke-opacity="0.48" stroke-width="1.5"/>'


def xtick(x, y):
    return f'<path d="M{fmt(x)} {fmt(y)} V{fmt(y + 6)}" stroke="{FG}" stroke-opacity="0.48" stroke-width="1.5"/>'


def gridline(x0, x1, y, dashed=False):
    dash = ' stroke-dasharray="4 4"' if dashed else ""
    stroke = SUBTLE if dashed else FAINT
    return f'<path d="M{fmt(x0)} {fmt(y)} H{fmt(x1)}" stroke="{stroke}" stroke-width="1"{dash}/>'


def svg_open(label, desc):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1088 460" width="1088" height="460" '
        f'role="img" aria-label="{esc(label)}" font-family="{FONT}">\n'
        f"<title>{esc(label)}</title>\n"
        f"<desc>{esc(desc)}</desc>\n"
    )


def write_svg(dest, body):
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(body + "</svg>\n", encoding="utf-8")
