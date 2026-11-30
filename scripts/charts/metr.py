"""Generate Slide 4: METR 50% time horizons on a LINEAR 0-40 hr scale."""
from common import (
    BG, FG, HERO, MUTED, OUT_DIR, S_CALLOUT, S_NOTE, S_TXT, S_VAL,
    baseline, fmt, frac_year, gridline, load_json, parse_date, svg_open, text, write_svg, xtick,
)


def build_metr_svg():
    data = load_json("metr-time-horizons.json")
    th11 = data["dashboard"]["series"][0]
    assert th11["version"] == "1.1"
    fig10 = data["november_2026_figure_10"]
    trend = fig10["frontier_trend"]

    # Verified frontier progression:
    # Mar 2023 GPT-4 baseline from TH1.1 dashboard + all published frontier=True points from Nov 2026 Fig 10 (TH1.1 + TH2).
    gpt4 = next(p for p in th11["points"] if p["model"] == "GPT-4")
    frontier = [
        {"date": gpt4["release_date"], "model": "GPT-4", "hours": gpt4["p50_minutes"] / 60.0},
    ]
    for p in fig10["points"]:
        if p["frontier"]:
            frontier.append({
                "date": p["released"],
                "model": p["model"],
                "hours": p["horizon_minutes"] / 60.0,
            })

    X0, X1 = 92, 1044
    Y0, Y1 = 46, 386
    T0, T1 = 2023.0, 2026.82
    VMAX = 40.0  # 0 to 40 hr in exact 8-hr (1 working day) increments

    def X(dt):
        return X0 + (frac_year(parse_date(dt)) - T0) / (T1 - T0) * (X1 - X0)

    def Y(hours):
        return Y1 - (hours / VMAX) * (Y1 - Y0)

    o = [svg_open(
        "Agents finish longer and longer tasks: METR 50% time horizons, 2023 to 2026",
        "Linear-scale chart of the human-expert task length at which frontier AI agents succeed 50% of the time, "
        "by model release date. GPT-4 (March 2023) manages about 4 minutes; GPT-5 (August 2025) about 3 hours; "
        "GPT-6 Astra (September 2026) about 40 hours. Frontier time horizons double roughly every 3.6 months.",
    )]

    # Hairline horizontal grid (8-hr steps = working days) + crisp floor baseline
    o.append('<g id="diag-chart-metr-horizons-grid">')
    for hr in (8, 16, 24, 32, 40):
        y = Y(hr)
        o.append(gridline(X0, X1, y, dashed=(hr in (8, 40))))
        o.append(text(X0 - 14, y + 6, f"{hr} hr", fill=MUTED, anchor="end"))
    o.append(text(X0 - 14, Y1 + 6, "0", fill=MUTED, anchor="end"))
    o.append(baseline(X0, X1, Y1))

    for yr in (2023, 2024, 2025, 2026):
        x = X(f"{yr}-01-01")
        o.append(xtick(x, Y1))
        o.append(text(x, Y1 + 28, str(yr), fill=MUTED, anchor="start" if yr == 2023 else "middle"))

    # Quiet reference labels resting cleanly above the 8 hr and 40 hr lines
    o.append(text(X0 + 8, Y(8) - 8, "a working day", size=S_NOTE, fill=MUTED))
    o.append(text(X0 + 8, Y(40) - 8, "a working week", size=S_NOTE, fill=MUTED))
    o.append("</g>")

    # One clean bold frontier hockey-stick curve
    pts = [(X(p["date"]), Y(p["hours"])) for p in frontier]
    path_d = "M" + " L".join(f"{fmt(x)} {fmt(y)}" for x, y in pts)
    o.append('<g id="diag-chart-metr-horizons-curve">')
    o.append(f'<path d="{path_d}" fill="none" stroke="{HERO}" stroke-width="3.5" '
             f'stroke-linecap="round" stroke-linejoin="round"/>')
    o.append("</g>")

    # Minimal landmark dots and direct labels (3 cleanly separated milestones)
    by_model = {p["model"]: p for p in frontier}
    landmarks = [
        ("GPT-4", "4 min"),
        ("GPT-5", "3 hr"),
        ("GPT-6 Astra", "40 hr"),
    ]
    o.append('<g id="diag-chart-metr-horizons-landmarks">')
    for model, _ in landmarks:
        p = by_model[model]
        x, y = X(p["date"]), Y(p["hours"])
        r = 6 if model == "GPT-6 Astra" else 4.5
        o.append(f'<circle cx="{fmt(x)}" cy="{fmt(y)}" r="{r}" fill="{HERO}" stroke="{BG}" stroke-width="2.5"/>')

    # GPT-4 (left floor)
    p4 = by_model["GPT-4"]
    x4, y4 = X(p4["date"]), Y(p4["hours"])
    o.append(text(x4, y4 - 18, "GPT-4, 4 min", size=S_TXT, weight=500, fill=FG, anchor="middle", halo=True))

    # GPT-5 (knee of curve)
    p5 = by_model["GPT-5"]
    x5, y5 = X(p5["date"]), Y(p5["hours"])
    o.append(text(x5 - 14, y5 - 12, "GPT-5, 3 hr", size=S_TXT, weight=500, fill=FG, anchor="end", halo=True))

    # GPT-6 Astra (top-right apex: hero value on top, model name below to match Slide 5)
    p6 = by_model["GPT-6 Astra"]
    x6, y6 = X(p6["date"]), Y(p6["hours"])
    o.append(text(x6 - 20, y6 + 32, "40 hr", size=S_CALLOUT, weight=600, fill=HERO, anchor="end", halo=True))
    o.append(text(x6 - 20, y6 + 56, "GPT-6 Astra", size=S_TXT, weight=500, fill=MUTED, anchor="end", halo=True))
    o.append("</g>")

    # Single calm takeaway callout in generous upper-left negative space (sits cleanly between 32 hr and 24 hr lines)
    dm = trend["doubling_months"]
    o.append('<g id="diag-chart-metr-horizons-callout">')
    cx = X0 + 28
    o.append(text(cx, 144, f"Doubling roughly every {dm:.1f} months", size=S_CALLOUT, weight=600, fill=FG))
    o.append(text(cx, 170, "50% human-expert task horizon, frontier models", size=S_TXT, fill=MUTED))
    o.append("</g>")

    o.append(text(24, 450, "Source: METR Time Horizons (TH1.1 and Q4 2026 update)", size=S_NOTE, fill=MUTED))
    return "\n".join(o) + "\n"


def main():
    write_svg(OUT_DIR / "chart-metr-horizons.svg", build_metr_svg())
    print("wrote chart-metr-horizons.svg")


if __name__ == "__main__":
    main()
