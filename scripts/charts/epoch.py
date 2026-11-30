"""Generate Slide 5: Epoch AI GPQA Diamond 75% cost trend (Option A log plunge & Option B linear questions/$1)."""
import argparse
import math
from pathlib import Path
from common import (
    BG, FG, HERO, MUTED, OUT_DIR, S_CALLOUT, S_NOTE, S_TXT, S_VAL,
    baseline, fmt, frac_year, gridline, load_json, parse_date, svg_open, text, write_svg, xtick,
)


def usd(v):
    if v >= 0.1:
        return f"${v:.2f}"
    digits = -int(math.floor(math.log10(v)))
    return f"${v:.{digits}f}"


def load_gpqa75():
    data = load_json("epoch-price.json")
    rep = data["report_2026"]
    g75 = next(
        s for s in rep["figure_2"]["series"]
        if s["benchmark_id"] == "gpqa" and s["accuracy_level_as_labeled"] == 0.75
    )
    published = rep["figure_2"]["gpqa_75_percent_article_decline_factor"]
    a, b = g75["points"][0], g75["points"][-1]
    fold = a["cost_usd_per_task"] / b["cost_usd_per_task"]
    assert abs(fold - published) < 1
    return g75["points"], published


def build_epoch_log_svg():
    """Option A: Clean single-line log plunge (cost per question, $1 down to $0.0001)."""
    points, published = load_gpqa75()
    a, b = points[0], points[-1]

    X0, X1 = 104, 1044
    Y0, Y1 = 46, 386
    T0, T1 = 2025.0, 2026.62  # Jan 2025 to mid-Aug 2026
    LO, HI = 0.0001, 1.0      # exact 4 decades: 85px per decade

    def X(dt):
        return X0 + (frac_year(parse_date(dt)) - T0) / (T1 - T0) * (X1 - X0)

    def Y(v):
        return Y1 - math.log10(v / LO) / math.log10(HI / LO) * (Y1 - Y0)

    o = [svg_open(
        "The same capability gets far cheaper: Epoch AI cost per question at 75% on GPQA Diamond",
        f"Log-scale chart of the lowest cost per question to score 75% on GPQA Diamond, January 2025 to July 2026. "
        f"Cost fell from {usd(a['cost_usd_per_task'])} ({a['model']}, January 2025) to {usd(b['cost_usd_per_task'])} "
        f"({b['model']}, July 2026), {published} times cheaper in 18 months.",
    )]

    o.append('<g id="diag-chart-epoch-price-grid">')
    for v, lab in ((0.0001, "$0.0001"), (0.001, "$0.001"), (0.01, "$0.01"), (0.1, "$0.10"), (1.0, "$1")):
        y = Y(v)
        if v > LO:
            o.append(gridline(X0, X1, y))
        o.append(text(X0 - 14, y + 6, lab, fill=MUTED, anchor="end"))
    o.append(baseline(X0, X1, Y1))

    for dt, lab, anchor in (
        ("2025-01-01", "Jan 2025", "start"),
        ("2025-07-01", "Jul 2025", "middle"),
        ("2026-01-01", "Jan 2026", "middle"),
        ("2026-07-01", "Jul 2026", "middle"),
    ):
        x = X(dt)
        o.append(xtick(x, Y1))
        o.append(text(x, Y1 + 28, lab, fill=MUTED, anchor=anchor))
    o.append("</g>")

    xy = [(X(p["release_date"]), Y(p["cost_usd_per_task"])) for p in points]
    path_d = "M" + " L".join(f"{fmt(x)} {fmt(y)}" for x, y in xy)
    o.append('<g id="diag-chart-epoch-price-curve">')
    o.append(f'<path d="{path_d}" fill="none" stroke="{HERO}" stroke-width="3.5" '
             f'stroke-linecap="round" stroke-linejoin="round"/>')
    for i, (x, y) in enumerate(xy):
        r = 6 if i in (0, len(xy) - 1) else 3.75
        o.append(f'<circle cx="{fmt(x)}" cy="{fmt(y)}" r="{r}" fill="{HERO}" stroke="{BG}" stroke-width="2.5"/>')
    o.append("</g>")

    # Clean direct endpoint labels inside open grid bands (zero curve or gridline collisions)
    o.append('<g id="diag-chart-epoch-price-labels">')
    sx, sy = xy[0]
    o.append(text(sx + 24, sy - 20, usd(a["cost_usd_per_task"]), size=S_VAL, weight=600, fill=HERO, halo=True))
    o.append(text(sx + 24, sy + 2, "o3 (high)", size=S_TXT, fill=MUTED, halo=True))

    ex, ey = xy[-1]
    o.append(text(ex - 20, ey + 6, usd(b["cost_usd_per_task"]), size=S_VAL, weight=600, fill=HERO, anchor="end", halo=True))
    o.append(text(ex - 20, ey + 30, "GPT-5.6 Luna (low)", size=S_TXT, fill=MUTED, anchor="end", halo=True))
    o.append("</g>")

    # Single calm takeaway callout in generous upper-right open band (between $1 at y=46 and $0.10 at y=131)
    o.append('<g id="diag-chart-epoch-price-callout">')
    o.append(text(X1 - 8, 86, f"{published}× cheaper in 18 months", size=S_CALLOUT, weight=600, fill=FG, anchor="end"))
    o.append(text(X1 - 8, 112, "Cost per question at 75% on GPQA Diamond", size=S_TXT, fill=MUTED, anchor="end"))
    o.append("</g>")

    o.append(text(24, 450, "Source: Epoch AI, The Plunging Price of Thought (Sep 2026), log scale", size=S_NOTE, fill=MUTED))
    return "\n".join(o) + "\n"


def build_epoch_linear_svg():
    """Option B: Linear exponential ('Questions per $1', 0 to 2,500) matching Slide 4's hockey-stick shape."""
    points, published = load_gpqa75()
    a, b = points[0], points[-1]
    qa = 1.0 / a["cost_usd_per_task"]
    qb = 1.0 / b["cost_usd_per_task"]

    X0, X1 = 104, 1044
    Y0, Y1 = 46, 386
    T0, T1 = 2025.0, 2026.62
    VMAX = 2500.0  # 0 to 2,500 in exact 500-question steps (68px per band, identical to Slide 4)

    def X(dt):
        return X0 + (frac_year(parse_date(dt)) - T0) / (T1 - T0) * (X1 - X0)

    def Y(q):
        return Y1 - (q / VMAX) * (Y1 - Y0)

    o = [svg_open(
        "The same capability gets far cheaper: GPQA Diamond questions per dollar at 75% accuracy",
        f"Linear-scale chart of how many GPQA Diamond questions one dollar buys at 75% accuracy, January 2025 to July 2026. "
        f"One dollar bought {qa:.0f} questions with {a['model']} (January 2025) and {qb:,.0f} questions with {b['model']} "
        f"(July 2026), {published} times cheaper in 18 months.",
    )]

    o.append('<g id="diag-chart-epoch-price-grid">')
    for v in (500, 1000, 1500, 2000, 2500):
        y = Y(v)
        o.append(gridline(X0, X1, y))
        o.append(text(X0 - 14, y + 6, f"{v:,}", fill=MUTED, anchor="end"))
    o.append(text(X0 - 14, Y1 + 6, "0", fill=MUTED, anchor="end"))
    o.append(text(X0 + 8, Y(2500) - 8, "questions per $1", size=S_NOTE, fill=MUTED))
    o.append(baseline(X0, X1, Y1))

    for dt, lab, anchor in (
        ("2025-01-01", "Jan 2025", "start"),
        ("2025-07-01", "Jul 2025", "middle"),
        ("2026-01-01", "Jan 2026", "middle"),
        ("2026-07-01", "Jul 2026", "middle"),
    ):
        x = X(dt)
        o.append(xtick(x, Y1))
        o.append(text(x, Y1 + 28, lab, fill=MUTED, anchor=anchor))
    o.append("</g>")

    xy = [(X(p["release_date"]), Y(1.0 / p["cost_usd_per_task"])) for p in points]
    path_d = "M" + " L".join(f"{fmt(x)} {fmt(y)}" for x, y in xy)
    o.append('<g id="diag-chart-epoch-price-curve">')
    o.append(f'<path d="{path_d}" fill="none" stroke="{HERO}" stroke-width="3.5" '
             f'stroke-linecap="round" stroke-linejoin="round"/>')
    # Minimal endpoint dots (clean hockey stick like Slide 4 & Dwarkesh)
    for idx, r in ((0, 4.5), (len(xy) - 1, 6)):
        x, y = xy[idx]
        o.append(f'<circle cx="{fmt(x)}" cy="{fmt(y)}" r="{r}" fill="{HERO}" stroke="{BG}" stroke-width="2.5"/>')
    o.append("</g>")

    o.append('<g id="diag-chart-epoch-price-labels">')
    sx, sy = xy[0]
    o.append(text(sx, sy - 38, "3 questions per $1", size=S_TXT, weight=600, fill=FG, halo=True))
    o.append(text(sx, sy - 16, "o3 (high), $0.30 each", size=S_TXT, fill=MUTED, halo=True))

    ex, ey = xy[-1]
    o.append(text(ex - 32, ey + 18, f"{qb:,.0f} questions per $1", size=S_CALLOUT, weight=600, fill=HERO, anchor="end", halo=True))
    o.append(text(ex - 32, ey + 44, "GPT-5.6 Luna (low), $0.0004 each", size=S_TXT, fill=MUTED, anchor="end", halo=True))
    o.append("</g>")

    # Single calm takeaway callout in upper-left band (between 2,000 at y=114 and 1,500 at y=182)
    o.append('<g id="diag-chart-epoch-price-callout">')
    cx = X0 + 28
    o.append(text(cx, 144, f"{published}× cheaper in 18 months", size=S_CALLOUT, weight=600, fill=FG))
    o.append(text(cx, 170, "GPQA Diamond questions per $1 at 75% accuracy", size=S_TXT, fill=MUTED))
    o.append("</g>")

    o.append(text(24, 450, "Source: Epoch AI, The Plunging Price of Thought (Sep 2026)", size=S_NOTE, fill=MUTED))
    return "\n".join(o) + "\n"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scale", choices=("linear", "log"), default="linear",
                    help="Which version to write to assets/diagrams/chart-epoch-price.svg")
    ap.add_argument("--also-alt", type=Path, default=None,
                    help="Optional path to write the alternate scale SVG for comparison")
    args = ap.parse_args()

    primary = build_epoch_log_svg() if args.scale == "log" else build_epoch_linear_svg()
    alt = build_epoch_linear_svg() if args.scale == "log" else build_epoch_log_svg()
    write_svg(OUT_DIR / "chart-epoch-price.svg", primary)
    print(f"wrote chart-epoch-price.svg ({args.scale})")
    if args.also_alt:
        write_svg(args.also_alt, alt)
        print(f"wrote alternate SVG to {args.also_alt}")


if __name__ == "__main__":
    main()
