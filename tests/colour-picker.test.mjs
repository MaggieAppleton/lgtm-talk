// Colour picker math and hex input validation.
// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHexInput, hexToRgb, rgbToHex, rgbToHsv, hsvToRgb, hexToHsv, hsvToHex } from '../js/colour-picker.js';

test('parseHexInput accepts 6-digit and 3-digit hex with or without #, and rejects invalid values', () => {
  assert.equal(parseHexInput('#87c3c4'), '#87C3C4');
  assert.equal(parseHexInput('  87c3c4  '), '#87C3C4');
  assert.equal(parseHexInput('#abc'), '#AABBCC');
  assert.equal(parseHexInput('0f8'), '#00FF88');
  for (const bad of ['', '#', '#12', '#12345', '#1234567', '#12345G', 'red', null, undefined]) {
    assert.equal(parseHexInput(bad), null, String(bad));
  }
});

test('RGB <-> HSV <-> Hex conversions round-trip accurately across neutral and saturated colours', () => {
  const samples = [
    '#000000', '#FFFFFF', '#808080',
    '#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF',
    '#87C3C4', '#2B201A', '#EFEAE1', '#673C34', '#A2BEB3', '#AA7F47',
  ];
  for (const hex of samples) {
    const rgb = hexToRgb(hex);
    assert.equal(rgbToHex(rgb.r, rgb.g, rgb.b), hex);
    const hsv = hexToHsv(hex);
    assert.equal(hsvToHex(hsv.h, hsv.s, hsv.v), hex, `round-trip ${hex}`);
  }
  // Hue wraps smoothly at 360 degrees (right edge of the hue slider).
  assert.deepEqual(hsvToRgb(360, 1, 1), { r: 255, g: 0, b: 0 });
  assert.deepEqual(hsvToRgb(-60, 1, 1), { r: 255, g: 0, b: 255 });
  assert.deepEqual(rgbToHsv(0, 0, 0), { h: 0, s: 0, v: 0 });
  assert.deepEqual(rgbToHsv(255, 255, 255), { h: 0, s: 0, v: 1 });
});
