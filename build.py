"""Generate index.html from slides.json. Run: python3 build.py"""
import html
import json
from pathlib import Path

ROOT = Path(__file__).parent
data = json.loads((ROOT / "slides.json").read_text())

e = html.escape


def slide(s):
    kind = s["kind"]
    parts = []
    if kind == "title":
        parts.append(f'<h1>{e(s["title"])}</h1>')
    else:
        parts.append(f'<h2>{e(s["title"])}</h2>')
    if s.get("sub"):
        parts.append(f'<p class="sub">{e(s["sub"])}</p>')
    if s.get("media"):
        label = "Demo video" if kind == "demo" else "Visual"
        parts.append(
            f'<div class="media {kind}"><span class="tag">{label}</span>'
            f'<span>{e(s["media"])}</span></div>'
        )
    parts.append(f'<aside class="notes">{e(s["notes"])}</aside>')
    cls = f"k-{kind}" + (" has-media" if s.get("media") else "")
    return f'      <section class="{cls}">\n        ' + "\n        ".join(parts) + "\n      </section>"


sections = []
for i, sec in enumerate(data, 1):
    body = []
    if i > 1:
        body.append(
            f'      <section class="divider" data-background-color="#0f3b3a">\n'
            f'        <p class="num">{i}</p>\n        <h2>{e(sec["section"])}</h2>\n'
            f'        <aside class="notes">Section {i}.</aside>\n      </section>'
        )
    else:
        pass
    for s in sec["slides"]:
        body.append(slide(s))
        if i == 1 and s["kind"] == "title":
            body.append(
                f'      <section class="divider" data-background-color="#0f3b3a">\n'
                f'        <p class="num">1</p>\n        <h2>{e(sec["section"])}</h2>\n'
                f'        <aside class="notes">Section 1.</aside>\n      </section>'
            )
    sections.append("\n".join(body))

page = f"""<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Speculative Design in Unreasonable Times</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@600;700&family=Inter:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="vendor/reveal/reveal.css">
<link rel="stylesheet" href="css/talk.css">
</head>
<body>
  <div class="reveal">
    <div class="slides">
{chr(10).join(sections)}
    </div>
  </div>
  <button id="notes-toggle" type="button" aria-pressed="false">Show notes</button>
  <script src="vendor/reveal/reveal.js"></script>
  <script src="vendor/reveal/plugin/notes/notes.js"></script>
  <script>
  {{
    const deck = new Reveal({{ hash: true, slideNumber: 'c/t', width: 1280, height: 720, margin: 0.06, transition: 'fade', transitionSpeed: 'fast', plugins: [RevealNotes] }});
    deck.initialize();
    const btn = document.getElementById('notes-toggle');
    btn.addEventListener('click', () => {{
      const on = !deck.getConfig().showNotes;
      deck.configure({{ showNotes: on }}); setTimeout(() => deck.layout(), 50);
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = on ? 'Hide notes' : 'Show notes';
    }});
  }}
  </script>
</body>
</html>
"""
(ROOT / "index.html").write_text(page)
count = sum(len(s["slides"]) for s in data) + len(data)
print(f"wrote index.html with {count} slides")
