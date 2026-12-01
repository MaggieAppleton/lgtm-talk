import test from 'node:test';
import assert from 'node:assert/strict';
import { createLink, linkReveal, escapeStep, handleEscape, positionOf, samePosition, stateOf, stepsOf, clock } from '../js/present-sync.js';

// A bus that delivers to every other window, later (like BroadcastChannel), so ordering bugs show up.
function bus() {
  const members = [];
  const queue = [];
  return {
    join(receive) { const m = { receive }; members.push(m); return (msg) => queue.push([m, structuredClone(msg)]); },
    flush() { while (queue.length) { const [from, msg] = queue.shift(); for (const m of members) if (m !== from) m.receive(msg); } },
  };
}

// A window: a position plus a link. Applying a remote position fires the deck's change event, as Reveal does.
function win(b, start = { h: 0, v: 0, f: -1 }) {
  const w = { pos: { ...start }, sent: 0 };
  let link;
  const post = b.join((m) => link.receive(m));
  link = createLink({
    post: (m) => { if (m.type === 'position') w.sent++; post(m); },
    read: () => ({ ...w.pos }),
    apply: (p) => { w.pos = { ...p }; link.moved(); },
  });
  w.link = link;
  w.go = (p) => { w.pos = { ...w.pos, ...p }; link.moved(); };
  return w;
}

test('a move in either window reaches the other', () => {
  const b = bus();
  const audience = win(b);
  const speaker = win(b);
  audience.go({ f: 0 });
  b.flush();
  assert.deepEqual(speaker.pos, { h: 0, v: 0, f: 0 });
  speaker.go({ h: 1, f: -1 });
  b.flush();
  assert.deepEqual(audience.pos, { h: 1, v: 0, f: -1 });
});

test('quick presses never bounce the presenter back to an earlier step', () => {
  const b = bus();
  const audience = win(b);
  const speaker = win(b);
  speaker.go({ f: 0 });
  speaker.go({ f: 1 });
  speaker.go({ f: 2 });
  b.flush();
  assert.deepEqual(audience.pos, { h: 0, v: 0, f: 2 });
  assert.deepEqual(speaker.pos, { h: 0, v: 0, f: 2 });
  assert.equal(audience.sent, 0, 'applying remote moves is not re-broadcast');
});

test('a window that opens later adopts the position of the one already presenting', () => {
  const b = bus();
  const audience = win(b, { h: 7, v: 0, f: 1 });
  const speaker = win(b, { h: 2, v: 0, f: -1 });
  speaker.link.hello();
  b.flush();
  assert.deepEqual(speaker.pos, { h: 7, v: 0, f: 1 });
  assert.deepEqual(audience.pos, { h: 7, v: 0, f: 1 });
});

test('positions convert to and from Reveal state', () => {
  assert.deepEqual(positionOf({ indexh: 3, indexv: 0 }), { h: 3, v: 0, f: -1 });
  assert.deepEqual(positionOf({ indexh: 3, indexv: 0, indexf: 2 }), { h: 3, v: 0, f: 2 });
  assert.deepEqual(stateOf({ h: 3, v: 0, f: -1 }), { indexh: 3, indexv: 0, indexf: undefined });
  assert.ok(samePosition({ h: 1, v: 0, f: -1 }, positionOf({ indexh: 1, indexv: 0, indexf: undefined })));
  assert.ok(!samePosition(null, { h: 0, v: 0, f: -1 }));
});

test('linkReveal syncs two decks over a real BroadcastChannel', async () => {
  const fakeReveal = (h) => {
    const handlers = {};
    const r = {
      state: { indexh: h, indexv: 0 },
      getState: () => ({ ...r.state }),
      setState: (s) => { r.state = { ...s }; handlers.slidechanged?.forEach((f) => f()); },
      on: (ev, f) => { (handlers[ev] ||= []).push(f); },
      go: (s) => { r.state = { ...r.state, ...s }; handlers.fragmentshown?.forEach((f) => f()); },
    };
    return r;
  };
  const a = fakeReveal(4);
  const b = fakeReveal(0);
  const channel = `test-${Math.random()}`;
  const la = linkReveal(a, { channel });
  await new Promise((r) => setTimeout(r, 20));
  const lb = linkReveal(b, { channel });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(b.state.indexh, 4, 'the newcomer adopts the open deck');
  b.go({ indexf: 0 });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(a.state.indexf, 0);
  la.close();
  lb.close();
});

test('fragment steps count distinct indices and report the one showing', () => {
  const frag = (i, visible) => ({ getAttribute: () => String(i), classList: { contains: () => visible } });
  const slide = (items) => ({ querySelectorAll: () => items });
  assert.deepEqual(stepsOf(slide([])), { count: 0, at: 0 });
  assert.deepEqual(stepsOf(slide([frag(0, true), frag(1, false), frag(1, false), frag(2, false)])), { count: 3, at: 1 });
  assert.deepEqual(stepsOf(slide([frag(0, true), frag(1, true)])), { count: 2, at: 2 });
  assert.deepEqual(stepsOf(null), { count: 0, at: 0 });
});

test('the clock reads minutes and seconds', () => {
  assert.equal(clock(0), '0:00');
  assert.equal(clock(65_400), '1:05');
  assert.equal(clock(3_725_000), '1:02:05');
});

test('ending the talk in one window ends it in the others', () => {
  const b = bus();
  const at = () => ({ h: 0, v: 0, f: -1 });
  let ended = 0;
  let other;
  b.join((m) => other.receive(m));
  other = createLink({ post: () => {}, read: at, apply: () => {}, ended: () => ended++ });
  const me = createLink({ post: b.join(() => {}), read: at, apply: () => {} });
  me.end();
  b.flush();
  assert.equal(ended, 1);
});

test('Escape peels back fullscreen, overlays, overview and pause before leaving', () => {
  const calls = [];
  const deck = (o = {}) => ({
    isOverlayOpen: () => !!o.overlay, isOverview: () => !!o.overview, isPaused: () => !!o.paused,
    closeOverlay: () => calls.push('closeOverlay'), toggleOverview: (v) => calls.push(`overview:${v}`),
    togglePause: (v) => calls.push(`pause:${v}`),
  });
  const doc = (fs) => ({ fullscreenElement: fs ? {} : null, exitFullscreen: () => calls.push('exitFullscreen') });
  const exit = () => calls.push('exit');
  assert.equal(escapeStep(deck({ overview: true }), doc(true)), 'fullscreen');
  assert.equal(handleEscape(deck({ overview: true, paused: true }), doc(false), exit), 'overview');
  assert.equal(handleEscape(deck({ paused: true }), doc(false), exit), 'paused');
  assert.equal(handleEscape(deck({ overlay: true }), doc(false), exit), 'overlay');
  assert.equal(handleEscape(deck(), doc(true), exit), 'fullscreen');
  assert.equal(handleEscape(deck(), doc(false), exit), 'exit');
  assert.deepEqual(calls, ['overview:false', 'pause:false', 'closeOverlay', 'exitFullscreen', 'exit']);
});
