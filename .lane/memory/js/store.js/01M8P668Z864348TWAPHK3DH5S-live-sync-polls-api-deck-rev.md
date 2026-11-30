---
id: 01M8P668Z864348TWAPHK3DH5S
anchor: method applyRemote
created: 2026-11-30T12:17:04Z
norm: '1'
sig: 3ee4170f2768c175
body_hash: 4c552f17a90cff50
raw_hash: dd3b4afcdad9989c
lines: 334-393
---

Live sync polls /api/deck/revision every 1.5s and uses 3-way mergeDecks() against baseDeck on both polls and 409 responses (which include remote deck) so disjoint external edits never trigger false Changed on disk banners.
