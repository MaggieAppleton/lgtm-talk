// Editor feedback records (js/annotations.js): slide id and element, synced to server.py.
import test from 'node:test';
import assert from 'node:assert/strict';

import { AnnotationSync, elementAt, slideContext, toRecord } from '../js/annotations.js';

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

test('AnnotationSync posts records with their slide, remembers it for edits, and deletes', async () => {
  const sent = [];
  const fetch = async (url, { method, body }) => {
    sent.push({ url, method, body: body && JSON.parse(body) });
    return { ok: true, json: async () => ({ annotations: [] }) };
  };
  let where = slot;
  const sync = new AnnotationSync({ fetch, locate: () => where, deck: () => deck });
  await sync.save([{ id: '1', comment: 'Label the loop' }]);
  where = null; // an edit later finds nothing under the box, but keeps its slide
  await sync.save([{ id: '1', comment: 'Label the loop, bigger' }]);
  await sync.remove({ id: '1' });
  await sync.clear();
  assert.equal(sent[0].body.annotations[0].slideId, 'b');
  assert.equal(sent[1].body.annotations[0].slot, 'agent-loop');
  assert.equal(sent[1].body.annotations[0].comment, 'Label the loop, bigger');
  assert.deepEqual(sent.slice(2).map((s) => `${s.method} ${s.url}`), ['DELETE /api/annotations/1', 'DELETE /api/annotations']);
});

test('AnnotationSync reports server errors', async () => {
  const errors = [];
  const fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: 'Each annotation needs an id.' }) });
  const sync = new AnnotationSync({ fetch, onError: (e) => errors.push(e.message) });
  await assert.rejects(sync.save([{ id: '', comment: '' }]));
  assert.deepEqual(errors, ['Each annotation needs an id.']);
});
