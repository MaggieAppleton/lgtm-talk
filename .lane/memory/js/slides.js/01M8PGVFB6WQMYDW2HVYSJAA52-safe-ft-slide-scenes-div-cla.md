---
id: 01M8PGVFB6WQMYDW2HVYSJAA52
anchor: function isInlineScene
created: 2026-11-30T15:23:24Z
norm: '1'
sig: 860d49bc3334c495
body_hash: 2f5b7d0cfbb1ea59
raw_hash: 65becd14e4f61df0
lines: 629-633
---

Safe .ft-slide scenes (<div class="ft-slide"...>...</div> with no script/style/iframe/embeds/event handlers) render inline inside .custom-html.ft-inline for live theming, Reveal auto-animate, and .fragment reveals; all other slide.html stays in a sandboxed iframe. Mirrors build.py is_inline_scene().
