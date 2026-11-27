// Match image: dominant edge colour. Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { dominantEdgeColour } from '../js/edge-colour.js';

function image(w, h, paint) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(paint(x, y), (y * w + x) * 4);
  return data;
}

test('the edge colour wins over a different centre', () => {
  const data = image(10, 8, (x, y) => (x > 2 && x < 7 && y > 2 && y < 5 ? [255, 0, 0, 255] : [239, 234, 225, 255]));
  assert.equal(dominantEdgeColour(data, 10, 8), '#efeae1');
});

test('near-identical edge pixels are averaged; a minority colour loses', () => {
  const data = image(12, 12, (x, y) => (y === 0 && x < 3 ? [10, 10, 10, 255] : (x + y) % 2 ? [100, 150, 200, 255] : [102, 152, 202, 255]));
  // Between #6496c8 and #6698ca: one bucket, averaged.
  assert.match(dominantEdgeColour(data, 12, 12), /^#6[4-6]9[6-8]c[8-a]$/);
});

test('a transparent edge has no colour', () => {
  assert.equal(dominantEdgeColour(image(6, 6, () => [0, 0, 0, 0]), 6, 6), null);
});
