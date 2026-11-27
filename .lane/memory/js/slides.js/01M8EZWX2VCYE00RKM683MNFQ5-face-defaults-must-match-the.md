---
id: 01M8EZWX2VCYE00RKM683MNFQ5
anchor: const HEADING_FACES
created: 2026-11-27T17:12:24Z
norm: '1'
sig: d08a6a1590f28f23
body_hash: 0bec032a4606783e
raw_hash: 62e70add0daa9d35
lines: 43-47
---

Face defaults must match the talk.css tokens for each face; tests/test_deck.py test_face_defaults_match_talk_css enforces it. patchHeadingStyle drops values equal to the face default so headingStyle stays omitted when untouched.
