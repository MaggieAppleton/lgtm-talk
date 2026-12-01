---
id: 01M8REXMNW44TFKHXEEMGKXQBB
anchor: function renderSection
created: 2026-12-01T09:28:07Z
norm: '1'
sig: 02d5a6c459bcf980
body_hash: f940ba89db9e2ba3
raw_hash: 677b1049ae78b55c
vouched: 2026-12-01T16:54:25Z
lines: 909-994
supersedes: 01M8P59JXJPP70ARH2EE5D5JTA
---

In data-auto-animate slides, never put data-id on container wrappers (.slide-copy, .theme-decor, .theme-marks, or non-diagram .media-frame): Reveal computes global bounding boxes without subtracting ancestor transforms, so matching both parent and child double-translates and distorts aspect ratios. Keep leaf data-id on .theme-bg, .theme-mark, .theme-grain.is-dark/.is-light (lets the star glide/scale/recolour while background/grain never flash), img/video (or .media-frame.diagram-svg), and named-group visible title/sub/body (never on .slide-copy.is-hidden). Keep asterisk rotation on .theme-mark path and scale .theme-mark.has-box via width (--mark-w * --box-scale) rather than CSS scale.
