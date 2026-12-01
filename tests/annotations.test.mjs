// Editor feedback records (js/annotations.js): slide id and element, synced to server.py.
import test from 'node:test';
import assert from 'node:assert/strict';

import { AnnotationSync, anchorElement, anchorFor, elementAt, pinPosition, slideContext, toRecord } from '../js/annotations.js';

// A tiny stand-in for the DOM: elements that know their attributes and ancestors.
function el(attrs, parent = null) {
  return {
    dataset: attrs, parent,
    matches(sel) {
      return sel.split(',').some((s) => {
        const m = s.trim().match(/^(\.card)?\[data-(\w+)\]$/);
        return m && attrs[m[2]] !== undefined && (!m[1] || attrs.card);
      });
    },
    closest(sel) { for (let n = this; n; n = n.parent) if (n.matches(sel)) return n; return null; },
  };
}

const deck = { slides: [{ id: 'a', title: 'First' }, { id: 'b', title: 'Second' }] };
const card = el({ card: true, id: 'b' });
const media = el({ box: 'media' }, card);
const slot = el({ slot: 'agent-loop' }, media);

test('slideContext names the slide, its number and title, the block and the slot', () => {
  assert.deepEqual(slideContext(slot, deck), { slideId: 'b', slideNumber: 2, slideTitle: 'Second', box: 'media', slot: 'agent-loop' });
  assert.deepEqual(slideContext(el({}), deck), {});
  assert.deepEqual(slideContext(null, deck), {});
});

test('toRecord keeps what an agent needs and drops empty fields', () => {
  const record = toRecord({ id: '1', comment: 'Bigger', element: 'h2', elementPath: 'h2', computedStyles: 'x', selectedText: '' }, { slideId: 'b', box: 'title' });
  assert.deepEqual(record, { id: '1', slideId: 'b', box: 'title', element: 'h2', elementPath: 'h2', comment: 'Bigger' });
});

test('elementAt takes the topmost non-toolbar element at the box centre', () => {
  const toolbar = el({ toolbar: '' });
  const calls = [];
  const doc = { elementsFromPoint: (x, y) => { calls.push([x, y]); return [toolbar, slot, media]; }, defaultView: { scrollY: 0 } };
  assert.equal(elementAt({ boundingBox: { x: 10, y: 20, width: 100, height: 40 } }, { doc, skip: (e) => e === toolbar }), slot);
  assert.deepEqual(calls, [[60, 40]]);
  assert.equal(elementAt({}, { doc }), null);
});

// A slide card on screen: rects in viewport pixels, as getBoundingClientRect gives them.
// zoom and pan stand in for the canvas camera: everything in the card scales together.
function screenCard({ zoom = 1, panX = 0, panY = 0, titleAt = { x: 100, y: 80 } } = {}) {
  const rect = (x, y, w, h) => () => ({ left: panX + x * zoom, top: panY + y * zoom, width: w * zoom, height: h * zoom });
  const node = (attrs, getBoundingClientRect, kids = []) => ({ attrs, getBoundingClientRect, kids,
    querySelector(sel) {
      const m = sel.match(/^\[data-(\w+)="(.*)"\]$/) || [null, sel === '.card-surface' ? 'surface' : null, ''];
      for (const k of this.kids) {
        if (k.attrs[m[1]] !== undefined && (m[1] === 'surface' || k.attrs[m[1]] === m[2])) return k;
        const deeper = k.querySelector(sel);
        if (deeper) return deeper;
      }
      return null;
    } });
  const slot = node({ slot: 'loop' }, rect(700, 300, 200, 100));
  const media = node({ box: 'media' }, rect(640, 200, 560, 400), [slot]);
  const title = node({ box: 'title' }, rect(titleAt.x, titleAt.y, 400, 60));
  return node({}, rect(0, 0, 1280, 720), [node({ surface: '' }, rect(0, 0, 1280, 720), [title, media])]);
}

test('anchorElement finds the slot, else its block, and nothing for a bare slide', () => {
  const card = screenCard();
  assert.equal(anchorElement(card, { box: 'media', slot: 'loop' }).attrs.slot, 'loop');
  assert.equal(anchorElement(card, { box: 'media', slot: 'gone' }).attrs.box, 'media');
  assert.equal(anchorElement(card, { box: 'title' }).attrs.box, 'title');
  assert.equal(anchorElement(card, {}), null);
  assert.equal(anchorElement(card, { box: 'gone' }), null);
});

test('a comment keeps its place on its slide element at any pan and zoom', () => {
  const context = { slideId: 'b', box: 'title' };
  // Clicked a quarter of the way along the title, at 25% zoom with the canvas panned.
  const made = screenCard({ zoom: 0.25, panX: 900, panY: -300 });
  const point = { x: 900 + (100 + 100) * 0.25, y: -300 + (80 + 30) * 0.25 };
  const anchor = anchorFor(made, context, point);
  assert.deepEqual(anchor, { x: round(200 / 1280), y: round(110 / 720), ex: 0.25, ey: 0.5 });
  const record = { ...context, anchor };
  // Same spot on the slide after panning and zooming, so the marker inside the card stays put.
  for (const view of [{ zoom: 1 }, { zoom: 0.08, panX: -40, panY: 600 }, { zoom: 2.5, panX: -2000 }]) {
    const at = pinPosition(record, screenCard(view));
    assert.ok(Math.abs(at.x - 200 / 1280) < 1e-9 && Math.abs(at.y - 110 / 720) < 1e-9, JSON.stringify(view));
  }
  // The title is dragged elsewhere on the slide: the marker follows it.
  const moved = pinPosition(record, screenCard({ titleAt: { x: 500, y: 400 } }));
  assert.ok(Math.abs(moved.x - 600 / 1280) < 1e-9 && Math.abs(moved.y - 430 / 720) < 1e-9);
});

test('pinPosition falls back to the slide point, then to the block corner for older records', () => {
  const card = screenCard();
  assert.deepEqual(pinPosition({ box: 'gone', anchor: { x: 0.4, y: 0.6, ex: 0.1, ey: 0.1 } }, card), { x: 0.4, y: 0.6 });
  assert.deepEqual(pinPosition({ anchor: { x: 0.4, y: 0.6 } }, card), { x: 0.4, y: 0.6 });
  const legacy = pinPosition({ slideId: 'b', box: 'title' }, card);
  assert.ok(Math.abs(legacy.x - 100 / 1280) < 1e-9 && Math.abs(legacy.y - 80 / 720) < 1e-9);
  assert.deepEqual(pinPosition({ slideId: 'b' }, card), { x: 0.03, y: 0.05 });
});

function round(n) { return Math.round(n * 1e4) / 1e4; }

test('AnnotationSync posts records with their slide and anchor, remembers them for edits, and deletes', async () => {
  const sent = [];
  const fetch = async (url, { method, body }) => {
    sent.push({ url, method, body: body && JSON.parse(body) });
    return { ok: true, json: async () => ({ annotations: body ? JSON.parse(body).annotations : [] }) };
  };
  let where = { element: slot, point: { x: 10, y: 10 } };
  const changes = [];
  const sync = new AnnotationSync({ fetch, locate: () => where, deck: () => deck, onChange: (r) => changes.push(r.length) });
  await sync.save([{ id: '1', comment: 'Label the loop' }]);
  where = null; // an edit later finds nothing under the box, but keeps its slide
  await sync.save([{ id: '1', comment: 'Label the loop, bigger' }]);
  await sync.remove({ id: '1' });
  await sync.clear();
  assert.equal(sent[0].body.annotations[0].slideId, 'b');
  assert.equal(sent[1].body.annotations[0].slot, 'agent-loop');
  assert.equal(sent[1].body.annotations[0].comment, 'Label the loop, bigger');
  assert.deepEqual(sent.slice(2).map((s) => `${s.method} ${s.url}`), ['DELETE /api/annotations/1', 'DELETE /api/annotations']);
  assert.deepEqual(changes, [1, 1, 0, 0]);
});

test('AnnotationSync never saves a comment made off every slide', async () => {
  const sent = [];
  const fetch = async (url, init) => { sent.push(init.method); return { ok: true, json: async () => ({ annotations: [] }) }; };
  const unanchored = [];
  const sync = new AnnotationSync({ fetch, locate: () => ({ element: el({}), point: { x: 1, y: 1 } }), onUnanchored: (a) => unanchored.push(a.id) });
  await sync.save([{ id: '9', comment: 'On the canvas' }]);
  assert.deepEqual(sent, []);
  assert.deepEqual(unanchored, ['9']);
});

test('AnnotationSync load remembers each record’s slide and anchor', async () => {
  const saved = { id: '1', slideId: 'github-next', box: 'title', anchor: { x: 0.1, y: 0.2 }, comment: 'Stars' };
  const fetch = async () => ({ ok: true, json: async () => ({ annotations: [saved] }) });
  const seen = [];
  const sync = new AnnotationSync({ fetch, onChange: (r) => seen.push(r) });
  await sync.load();
  assert.deepEqual(seen, [[saved]]);
  assert.deepEqual(sync.contexts.get('1'), { slideId: 'github-next', box: 'title', anchor: { x: 0.1, y: 0.2 } });
});

test('AnnotationSync reports server errors', async () => {
  const errors = [];
  const fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: 'Each annotation needs an id.' }) });
  const sync = new AnnotationSync({ fetch, locate: () => ({ element: slot }), deck: () => deck, onError: (e) => errors.push(e.message) });
  await assert.rejects(sync.save([{ id: '', comment: '' }]));
  assert.deepEqual(errors, ['Each annotation needs an id.']);
});
