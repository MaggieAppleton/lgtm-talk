"""Generate a standalone Reveal presentation: python3 build.py."""
import html
import json
from pathlib import Path
import re

from deck import migrate, validate

ROOT = Path(__file__).resolve().parent
e = html.escape


def heading_markup(text):
    parts = []
    cursor = 0
    for match in re.finditer(r"(?<!\*)\*([^*\n]+)\*(?!\*)", text):
        parts.append(e(text[cursor:match.start()]))
        parts.append(f'<span class="heading-em">{e(match[1])}</span>')
        cursor = match.end()
    parts.append(e(text[cursor:]))
    return "".join(parts)


def body_markup(text):
    blocks = []
    for block in re.split(r"\n\s*\n", text.replace("\r", "")):
        lines = [line for line in block.split("\n") if line.strip()]
        if not lines:
            continue
        if all(re.match(r"^\s*[-*]\s+", line) for line in lines):
            items = [e(re.sub(r"^\s*[-*]\s+", "", line)) for line in lines]
            blocks.append("<ul>" + "".join(f"<li>{item}</li>" for item in items) + "</ul>")
        else:
            blocks.append("<p>" + "<br>".join(e(line) for line in lines) + "</p>")
    plain = str(not bool(re.search(r"^\s*[-*]\s+", text, re.MULTILINE))).lower()
    return f'<div class="body" data-field="body" data-plain="{plain}">' + "".join(blocks) + "</div>"


def slide_markup(slide, number=None):
    kind = slide["kind"]
    parts = []
    if kind == "divider":
        parts.append(f'<p class="num">{e(slide.get("sub") or str(number or ""))}</p>')
    tag = "h1" if kind == "title" else "h2"
    parts.append(f'<{tag}>{heading_markup(slide["title"])}</{tag}>')
    if slide.get("sub") and kind != "divider":
        parts.append(f'<p class="sub">{e(slide["sub"])}</p>')
    if slide.get("body") and kind != "divider":
        parts.append(body_markup(slide["body"]))
    if slide.get("html"):
        document = '<style>html,body{margin:0;width:100%;height:100%;font-family:system-ui,sans-serif;}*{box-sizing:border-box;}</style>' + slide["html"]
        parts.append(f'<div class="custom-html"><iframe sandbox="" title="Slide visual" srcdoc="{e(document)}"></iframe></div>')
    elif slide.get("mediaSrc") and kind != "divider":
        source = e(slide["mediaSrc"])
        media_type = slide.get("mediaType")
        if media_type not in {"image", "video"}:
            media_type = "video" if re.search(r"\.(mp4|webm|mov|m4v)(\?|#|$)", slide["mediaSrc"], re.I) else "image"
        if media_type == "video":
            label = f' aria-label="{e(slide["media"])}"' if slide.get("media") else ""
            parts.append(f'<div class="media-frame video"><video src="{source}" controls playsinline preload="metadata"{label}></video></div>')
        else:
            parts.append(f'<div class="media-frame image"><img src="{source}" alt="{e(slide.get("media", ""))}" decoding="async" draggable="false"></div>')
    elif slide.get("media") and kind != "divider":
        label = "Demo video" if kind == "demo" else "Visual"
        media_class = "demo" if kind == "demo" else "visual"
        parts.append(f'<div class="media {media_class}"><span class="tag">{label}</span><span data-field="media">{e(slide["media"])}</span></div>')
    parts.append(f'<aside class="notes">{e(slide["notes"])}</aside>')
    classes = f"k-{kind}" + (" divider" if kind == "divider" else "")
    if kind != "divider" and (slide.get("media") or slide.get("mediaSrc") or slide.get("html")):
        classes += " has-media"
    background = slide.get("background") or ("#0f3b3a" if kind == "divider" else "#ffffff")
    return f'<section class="{classes}" data-slide-id="{e(slide["id"])}" data-background-color="{e(background)}">' + "\n".join(parts) + "</section>"


def render(source):
    deck = validate(migrate(source))
    number = 0
    sections = []
    for slide in deck["slides"]:
        if slide["kind"] == "divider":
            number += 1
        sections.append(slide_markup(slide, number))
    slides = "\n".join(sections)
    return f'''<!DOCTYPE html>
<html lang="en-GB">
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
<style>
.reveal .notes{{white-space:pre-wrap;}}
</style>
</head>
<body>
<div class="reveal"><div class="slides">{slides}</div></div>
<button id="notes-toggle" type="button" aria-pressed="false">Show notes</button>
<script src="vendor/reveal/reveal.js"></script>
<script src="vendor/reveal/plugin/notes/notes.js"></script>
<script>
// Use the same browser colour parsing and luminance threshold as js/slides.js.
const probe=document.createElement('canvas').getContext('2d');
for(const section of document.querySelectorAll('.slides > section')){{
  let bg=section.dataset.backgroundColor;
  if(!CSS.supports('color',bg)) bg=section.classList.contains('divider')?'#0f3b3a':'#ffffff';
  section.dataset.backgroundColor=bg;
  probe.fillStyle=bg;
  const parsed=probe.fillStyle;
  const rgb=parsed.startsWith('#')?[1,3,5].map(i=>parseInt(parsed.slice(i,i+2),16)):(parsed.match(/[\\d.]+/g)||[]).slice(0,3).map(Number);
  const [r,g,b]=rgb.map(c=>{{c/=255;return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4;}});
  const dark=0.2126*r+0.7152*g+0.0722*b<0.32;
  section.classList.add(dark?'on-dark':'on-light');
}}
const deck = new Reveal({{hash:true,slideNumber:'c/t',width:1280,height:720,margin:0.06,transition:'fade',transitionSpeed:'fast',plugins:[RevealNotes]}});
deck.initialize();
const btn=document.getElementById('notes-toggle');
btn.addEventListener('click',()=>{{const on=!deck.getConfig().showNotes;deck.configure({{showNotes:on}});deck.layout();btn.setAttribute('aria-pressed',String(on));btn.textContent=on?'Hide notes':'Show notes';}});
</script>
</body></html>
'''


def main():
    source = json.loads((ROOT / "slides.json").read_text())
    (ROOT / "index.html").write_text(render(source))
    print(f'wrote index.html with {len(migrate(source)["slides"])} slides')


if __name__ == "__main__":
    main()
