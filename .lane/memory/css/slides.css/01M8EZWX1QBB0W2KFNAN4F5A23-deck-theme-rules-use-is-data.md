---
id: 01M8EZWX1QBB0W2KFNAN4F5A23
anchor: '@file'
created: 2026-11-27T17:12:24Z
norm: '1'
sig: e3b0c44298fc1c14
body_hash: a5abade27686925b
raw_hash: 9c676c82351417b1
vouched: 2026-12-01T16:54:25Z
lines: 1-173
---

Deck-theme rules use :is([data-deck-theme] .reveal, .reveal[data-deck-theme]) so they outrank the generated .reveal section.role-* rules in css/theme.css without regenerating it; custom grounds rely on inline --slide-* winning over both.
