---
id: 01M8P59JXJPP70ARH2EE5D5JTA
anchor: function renderSection
created: 2026-11-30T12:01:24Z
norm: '1'
sig: 02d5a6c459bcf980
body_hash: 9c07df2d425ad975
raw_hash: 7d37baaeb59cbd6b
lines: 554-635
---

In data-auto-animate slides, never put data-id on .slide-copy or non-diagram .media-frame wrappers: Reveal computes global bounding boxes without subtracting ancestor transforms, so matching both parent and child (h1/h2/p or img/video) double-translates and distorts aspect ratios. Keep data-id on leaf title/sub/body, img/video (or .media-frame.diagram-svg for inline SVGs), and .theme-decor (prevents background/grain cross-fade flash).
