// Rotation in Magic Move (js/magic-rotate.js): parsing computed values, deciding which pairs to take over, and the
// keyframes that start the new element where the old one was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../js/magic-rotate.js';

const M = globalThis.MagicMoveRotation;

// A w×h box centred at (cx, cy) on the slide, drawn with its own rotate/scale/translate and centre origin.
function el({ cx, cy, w, h, rotate = 0, scale = 1, translate = [0, 0], ancestors = [] }) {
  return M.describe({
    rect: { left: cx - 1, top: cy - 1, width: 2, height: 2 },
    box: [w, h],
    own: {
      rotate: rotate ? `${rotate}deg` : 'none',
      scale: scale === 1 ? 'none' : String(scale),
      translate: translate[0] || translate[1] ? `${translate[0]}px ${translate[1]}px` : 'none',
      transform: 'none',
      transformOrigin: `${w / 2}px ${h / 2}px`,
    },
    ancestors,
  });
}

test('parses computed rotate, scale, translate, matrix and origin', () => {
  assert.equal(M.parseRotate('none'), 0);
  assert.equal(M.parseRotate('45deg'), 45);
  assert.equal(M.parseRotate('0 0 1 30deg'), 30);
  assert.equal(M.parseRotate('0.25turn'), 90);
  assert.ok(Math.abs(M.parseRotate(`${Math.PI}rad`) - 180) < 1e-9);
  assert.deepEqual(M.parseScale('none'), [1, 1]);
  assert.deepEqual(M.parseScale('1.5'), [1.5, 1.5]);
  assert.deepEqual(M.parseScale('2 0.5'), [2, 0.5]);
  assert.deepEqual(M.parseTranslate('10px -4px'), [10, -4]);
  assert.deepEqual(M.parseTranslate('50% 0px', 200, 100), [100, 0]);
  assert.deepEqual(M.parseMatrix('matrix(0, 1, -1, 0, 5, 6)'), [0, 1, -1, 0, 5, 6]);
  assert.deepEqual(M.parseOrigin('20px 10px 0px', 40, 20), [20, 10]);
});

test('takes over only pairs that turn, or turned pairs that move or resize', () => {
  const flat = el({ cx: 100, cy: 100, w: 200, h: 100 });
  assert.equal(M.needsTurn(flat, el({ cx: 300, cy: 100, w: 200, h: 100 })), false, 'unturned pairs stay with Reveal');
  const turned = el({ cx: 100, cy: 100, w: 200, h: 100, rotate: 5 });
  assert.equal(M.needsTurn(turned, el({ cx: 100, cy: 100, w: 200, h: 100, rotate: 5 })), false, 'a still, turned pair is left alone');
  assert.equal(M.needsTurn(flat, turned), true, 'a change of angle');
  assert.equal(M.needsTurn(turned, el({ cx: 140, cy: 100, w: 200, h: 100, rotate: 5 })), true, 'a turned element that moves');
  assert.equal(M.needsTurn(turned, el({ cx: 100, cy: 100, w: 200, h: 100, rotate: 365 })), false, 'a full turn is no turn');
});

test('starts at the old centre, size and angle, and ends as drawn', () => {
  const from = el({ cx: 200, cy: 150, w: 100, h: 50, rotate: 0 });
  const to = el({ cx: 600, cy: 350, w: 200, h: 100, rotate: 30, translate: [12, -8] });
  const [start, end] = M.plan(from, to);
  assert.deepEqual(end, { translate: '12px -8px', rotate: '30deg', scale: '1 1' });
  assert.equal(start.rotate, '0deg');
  assert.equal(start.scale, '0.5 0.5');
  assert.equal(start.translate, `${12 - 400}px ${-8 - 200}px`);
});

test('turns the short way round', () => {
  const [start] = M.plan(el({ cx: 0, cy: 0, w: 10, h: 10, rotate: 170 }), el({ cx: 0, cy: 0, w: 10, h: 10, rotate: -170 }));
  assert.equal(start.rotate, '-190deg'); // 170° is -190°: 20° the short way to -170°
});

test('divides by Reveal\'s scale and works in a turned parent\'s own axes', () => {
  const parent = [{ rotate: '90deg', scale: 'none', transform: 'none' }];
  const from = el({ cx: 200, cy: 100, w: 10, h: 10 });
  const to = el({ cx: 100, cy: 100, w: 10, h: 10, rotate: 10, ancestors: parent });
  // 100 screen px right at Reveal scale 0.5 is 200 slide px; in a parent turned 90°, that is 200px along its -y.
  const [start] = M.plan(from, to, 0.5);
  assert.equal(start.translate, '0px -200px');
  assert.equal(start.rotate, '-90deg', 'the old element was upright; the new one is 10° plus its parent\'s 90°');
});

test('makes up for an origin that is not the centre', () => {
  const from = M.describe({ rect: { left: 0, top: 0, width: 100, height: 100 }, box: [100, 100],
    own: { rotate: 'none', scale: 'none', translate: 'none', transform: 'none', transformOrigin: '0px 0px' } });
  // The same box turned 90° about its top-left corner: its centre moves from (50, 50) to (-50, 50).
  const to = M.describe({ rect: { left: -100, top: 0, width: 100, height: 100 }, box: [100, 100],
    own: { rotate: '90deg', scale: 'none', translate: 'none', transform: 'none', transformOrigin: '0px 0px' } });
  const [start] = M.plan(from, to);
  // At 0° about the corner, no extra translate is needed to sit back at (50, 50).
  assert.equal(start.rotate, '0deg');
  assert.equal(start.translate, '0px 0px');
});

test('present.html and index.html both run it', () => {
  const present = readFileSync(new URL('../js/present.js', import.meta.url), 'utf8');
  assert.match(present, /import '\.\/magic-rotate\.js'/);
  assert.match(present, /MagicMoveRotation\.adjust\(pairs, this\)/);
  assert.match(present, /MagicMoveRotation\.install\(reveal\)/);
  const build = readFileSync(new URL('../build.py', import.meta.url), 'utf8');
  assert.match(build, /<script src="js\/magic-rotate\.js"><\/script>/);
  assert.match(build, /MagicMoveRotation\.adjust\(/);
  assert.match(build, /MagicMoveRotation\.install\(deck\)/);
});
