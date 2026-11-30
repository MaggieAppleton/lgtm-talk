"""Generate Slide 6: Artificial Analysis output speed & time per task (polished for family consistency)."""
from common import (
    BG, FG, HERO, MUTED, OUT_DIR, S_CALLOUT, S_NOTE, S_TITLE, S_TXT, S_VAL,
    baseline, fmt, frac_year, gridline, load_json, parse_date, svg_open, text, write_svg, xtick,
)


def build_speed_svg():
    data = load_json("speed-over-time.json")
    spd = next(s for s in data["output_speed"]["series"] if s["minimum_progress_index_v1"] == 260)
    tpt = next(s for s in data["time_per_task"]["series"] if s["minimum_progress_index_v1"] == 300)
    assert data["output_speed"]["rendering"] == data["time_per_task"]["rendering"] == "step-after"

    Y0, Y1 = 104, 386

    o = [svg_open(
        "…and faster: Artificial Analysis output speed and time per task at fixed capability",
        f"Two panels. Left: fastest output speed among models at Progress Index 260 or above rose from "
        f"{spd['points'][0]['value']:.0f} to {spd['points'][-1]['value']:.0f} tokens per second between July 2025 and October 2026. "
        f"Right: shortest time per Intelligence Index task among models at Progress Index 300 or above fell from "
        f"{tpt['points'][0]['value']:.1f} to {tpt['points'][-1]['value']:.1f} minutes between July and October 2026.",
    )]

    def panel(key, s, x0, x1, t0, t1, vmax, ticks, tick_fmt, months, title, sub, start_fmt, end_fmt, delta):
        def X(dt):
            return x0 + (frac_year(parse_date(dt)) - t0) / (t1 - t0) * (x1 - x0)

        def Y(v):
            return Y1 - (v / vmax) * (Y1 - Y0)

        o.append(f'<g id="diag-chart-aa-speed-{key}">')
        o.append(text(x0 - 48, 34, title, size=S_TITLE, weight=600, fill=FG))
        o.append(text(x0 - 48, 58, sub, size=S_TXT, fill=MUTED))

        for v in ticks:
            y = Y(v)
            if v > 0:
                o.append(gridline(x0, x1, y))
            o.append(text(x0 - 14, y + 6, tick_fmt(v), fill=MUTED, anchor="end"))
        o.append(baseline(x0, x1, Y1))

        for dt, lab, anchor in months:
            x = X(dt)
            o.append(xtick(x, Y1))
            o.append(text(x, Y1 + 28, lab, fill=MUTED, anchor=anchor))

        pts = [(X(p["release_date"]), Y(p["value"])) for p in s["points"]]
        dd = f"M{fmt(pts[0][0])} {fmt(pts[0][1])}"
        for (_, _), (xb, yb) in zip(pts, pts[1:]):
            dd += f" H{fmt(xb)} V{fmt(yb)}"
        o.append(f'<path d="{dd}" fill="none" stroke="{HERO}" stroke-width="3.25" '
                 f'stroke-linejoin="round" stroke-linecap="round"/>')

        # Clean start & end endpoint dots only (zero cluster overlap on rapid consecutive steps)
        for idx, r in ((0, 5), (len(pts) - 1, 6)):
            x, y = pts[idx]
            o.append(f'<circle cx="{fmt(x)}" cy="{fmt(y)}" r="{r}" fill="{HERO}" stroke="{BG}" stroke-width="2.5"/>')
        o.append("</g>")

        a, b = s["points"][0], s["points"][-1]
        (xa, ya), (xb, yb) = pts[0], pts[-1]
        return (xa, ya, start_fmt(a["value"])), (xb, yb, end_fmt(b["value"])), delta(a["value"], b["value"])

    L = panel(
        "output", spd, 108, 496, 2025.5, 2026 + 304 / 365, 400, [0, 100, 200, 300, 400],
        lambda v: f"{v}",
        [("2025-07-01", "Jul 2025", "middle"), ("2026-01-01", "Jan 2026", "middle"), ("2026-07-01", "Jul 2026", "middle")],
        "Output speed at fixed capability", "Progress Index ≥ 260, tokens per second",
        lambda v: f"{v:.0f}", lambda v: f"{v:.0f}", lambda a, b: f"{b / a:.1f}× faster",
    )

    R = panel(
        "task", tpt, 676, 1044, 2026 + 181 / 365, 2026 + 305 / 365, 12, [0, 4, 8, 12],
        lambda v: f"{v}",
        [
            ("2026-07-01", "Jul 2026", "middle"),
            ("2026-08-01", "Aug", "middle"),
            ("2026-09-01", "Sep", "middle"),
            ("2026-10-01", "Oct", "middle"),
            ("2026-11-01", "Nov", "middle"),
        ],
        "Time per task at high capability", "Progress Index ≥ 300, minutes per task",
        lambda v: f"{v:.1f} min", lambda v: f"{v:.1f} min", lambda a, b: f"{a / b:.1f}× quicker",
    )

    o.append('<g id="diag-chart-aa-speed-labels">')
    # Left panel labels (300..400 band is y=104..174.5 -> callout sits cleanly inside)
    (sx, sy, st), (ex, ey, et), dl = L
    o.append(text(sx, sy - 16, st, size=S_VAL, weight=600, fill=FG, halo=True))
    o.append(text(ex - 16, ey + 6, et, size=S_VAL, weight=600, fill=HERO, anchor="end", halo=True))
    o.append(text(124, 138, dl, size=S_CALLOUT, weight=600, fill=FG))
    o.append(text(124, 163, "Jul 2025 to Oct 2026", size=S_TXT, fill=MUTED))

    # Right panel labels (8..12 band is y=104..198 -> callout sits cleanly inside, zero gridline crossing)
    (sx, sy, st), (ex, ey, et), dl = R
    o.append(text(sx + 14, sy - 14, st, size=S_VAL, weight=600, fill=FG, halo=True))
    o.append(text(ex - 16, ey + 7, et, size=S_VAL, weight=600, fill=HERO, anchor="end", halo=True))
    o.append(text(1040, 152, dl, size=S_CALLOUT, weight=600, fill=FG, anchor="end"))
    o.append(text(1040, 177, "Jul to Oct 2026", size=S_TXT, fill=MUTED, anchor="end"))
    o.append("</g>")

    o.append(text(24, 450, "Source: Artificial Analysis Trends (2025–2026)", size=S_NOTE, fill=MUTED))
    return "\n".join(o) + "\n"


def main():
    write_svg(OUT_DIR / "chart-aa-speed.svg", build_speed_svg())
    print("wrote chart-aa-speed.svg")


if __name__ == "__main__":
    main()
