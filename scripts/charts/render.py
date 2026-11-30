"""Render Slides 4-6 chart SVGs to high-res PNG previews on the live Walnut & teal palette."""
import argparse
import subprocess
from pathlib import Path
from common import OUT_DIR, ROOT

FONT = ROOT / "assets" / "fonts" / "allo" / "AlloVariable.woff2"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# Live Walnut & teal palette from theme.py + slides.json (paper #EDE3D0, ink #2B201A, a1 #673C34, a2 #87C3C4)
THEMES = {
    "walnut": ("#EDE3D0", "#2B201A", "#673C34"),
    "ink": ("#2B201A", "#EDE3D0", "#87C3C4"),
}


def render_svg(svg_path, png_path, theme="walnut", scale=2):
    bg, fg, label = THEMES[theme]
    svg = Path(svg_path).read_text(encoding="utf-8")
    html = f"""<!doctype html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family: "Allo"; src: url("file://{FONT}") format("woff2"); font-weight: 100 900; }}
html, body {{ margin: 0; background: {bg}; }}
section {{
  --font-slide: "Allo", system-ui, sans-serif;
  --diag-bg: {bg};
  --diag-fg: {fg};
  --diag-label: {label};
  --diag-muted: color-mix(in srgb, var(--diag-fg) 62%, var(--diag-bg));
  --diag-line: color-mix(in srgb, var(--diag-fg) 35%, var(--diag-bg));
  --diag-subtle: color-mix(in srgb, var(--diag-fg) 26%, var(--diag-bg));
  --diag-faint: color-mix(in srgb, var(--diag-fg) 16%, var(--diag-bg));
  width: 1088px;
  height: 460px;
  padding: 20px 24px;
  box-sizing: content-box;
}}
svg {{ display: block; width: 1088px; height: 460px; overflow: visible; }}
</style></head><body><section>{svg}</section></body></html>"""
    png_path = Path(png_path)
    png_path.parent.mkdir(parents=True, exist_ok=True)
    html_path = png_path.with_suffix(".html")
    html_path.write_text(html, encoding="utf-8")
    subprocess.run(
        [
            CHROME,
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            "--allow-file-access-from-files",
            f"--force-device-scale-factor={scale}",
            f"--screenshot={png_path}",
            "--window-size=1136,500",
            "file://" + str(html_path),
        ],
        check=True,
        capture_output=True,
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-dir", type=Path, default=Path("/tmp/chartgen-v2"))
    ap.add_argument("--alt-epoch", type=Path, default=None)
    args = ap.parse_args()

    targets = [
        ("slide4-metr-linear", OUT_DIR / "chart-metr-horizons.svg"),
        ("slide5-epoch-option-a-log", OUT_DIR / "chart-epoch-price.svg"),
        ("slide6-aa-speed", OUT_DIR / "chart-aa-speed.svg"),
    ]
    if args.alt_epoch and args.alt_epoch.exists():
        targets.append(("slide5-epoch-option-b-linear", args.alt_epoch))

    for name, svg in targets:
        out = args.out_dir / f"{name}.png"
        render_svg(svg, out, theme="walnut", scale=2)
        print("rendered", out)


if __name__ == "__main__":
    main()
