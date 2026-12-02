---
id: 01M8VA0GRG5WE6EFAB4K6HCP76
anchor: method rebaseHistory
created: 2026-12-02T12:00:02Z
norm: '1'
sig: adaf21f90197b61b
body_hash: 9e656a39afdf8fe8
raw_hash: 9df522cb8fb9d317
lines: 343-357
---

Undo restores whole-deck snapshots, so each foreign change is merged into them; a step that can't merge is dropped with everything older, and only the newest REBASE_LIMIT are kept (each merge is ~3ms on a fully converted deck).
