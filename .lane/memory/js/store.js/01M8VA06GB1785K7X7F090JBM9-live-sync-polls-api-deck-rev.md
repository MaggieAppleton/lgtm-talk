---
id: 01M8VA06GB1785K7X7F090JBM9
anchor: method applyRemote
created: 2026-12-02T11:59:51Z
norm: '1'
sig: 3ee4170f2768c175
body_hash: 68f3dc5c2fd44675
raw_hash: efa94f92c5f31715
lines: 359-419
supersedes: 01M8P668Z864348TWAPHK3DH5S
---

Live sync polls /api/deck/revision every 1.5s and uses 3-way mergeDecks() against baseDeck on both polls and 409 responses (which include remote deck) so disjoint external edits never trigger false Changed on disk banners. Every foreign change is also merged into the undo/redo snapshots (rebaseHistory), so undo never reverts or overwrites another editor's edit.
