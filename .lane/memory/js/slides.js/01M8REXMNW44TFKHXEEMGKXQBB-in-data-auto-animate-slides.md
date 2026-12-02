---
id: 01M8REXMNW44TFKHXEEMGKXQBB
anchor: function renderSection
created: 2026-12-01T09:28:07Z
norm: '1'
sig: 02d5a6c459bcf980
body_hash: 192c59ca31a54d70
raw_hash: 8ba797c3f1c96a41
vouched: 2026-12-02T11:59:51Z
lines: 909-994
supersedes: 01M8P59JXJPP70ARH2EE5D5JTA
---

In data-auto-animate slides, never put data-id on container wrappers (.slide-copy, .theme-decor, .theme-marks, or non-diagram .media-frame): Reveal computes global bounding boxes without subtracting ancestor transforms, so matching both parent and child double-translates and distorts aspect ratios. Keep leaf data-id on .theme-bg, .theme-mark, .theme-grain.is-dark/.is-light (lets the star glide/scale/recolour while background/grain never flash), img/video (or .media-frame.diagram-svg), and named-group visible title/sub/body (never on .slide-copy.is-hidden). Keep asterisk rotation on .theme-mark path and scale .theme-mark.has-box via width (--mark-w * --box-scale) rather than CSS scale.
