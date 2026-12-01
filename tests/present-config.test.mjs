import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The speaker view's preview frames are narrower than Reveal's default 435px scroll-view threshold; in scroll view
// fragments don't step, so the Next preview would stay on a slide's first step.
test('present.js turns off Reveal scroll view', () => {
  const src = readFileSync(new URL('../js/present.js', import.meta.url), 'utf8');
  assert.match(src, /scrollActivationWidth:\s*null/);
});
