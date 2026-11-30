import test from 'node:test';
import assert from 'node:assert/strict';
import { deepEqual, mergeDecks, changedSlideIds } from '../js/merge.js';

const makeDeck = (overrides = {}) => ({
  version: 2,
  title: 'LGTM Talk',
  headingFont: 'allo',
  theme: {
    preset: 'walnut',
    palettes: { walnut: { a1: '#673C34', a2: '#4A6B6E' } },
    grounds: { content: 'paper', accent: 'a1' },
  },
  slides: [
    { id: 's1', kind: 'title', title: 'Intro', sub: 'Maggie', notes: 'Welcome' },
    { id: 's2', kind: 'text', title: 'Context', body: 'Old body', notes: 'Note 2' },
    { id: 's3', kind: 'visual', title: 'Chart', notes: 'Note 3', style: { align: 'left', mediaFit: 'contain' } },
    { id: 's9', kind: 'visual', title: 'Scout', notes: 'Note 9', layout: 'center' },
  ],
  ...overrides,
});

test('deepEqual handles primitives, nested objects, arrays, and undefined keys', () => {
  assert.equal(deepEqual({ a: 1, b: undefined }, { a: 1 }), true);
  assert.equal(deepEqual([1, { x: 'y' }], [1, { x: 'y' }]), true);
  assert.equal(deepEqual([1, 2], [1, 3]), false);
  assert.equal(deepEqual({ a: 1 }, { a: 1, b: 2 }), false);
});

test('disjoint edits on different slides merge cleanly', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  local.slides[2].notes = 'Maggie edited slide 3 notes';
  remote.slides[0].sub = 'Maggie Appleton · 2026';
  remote.slides[2].style.mediaBg = '#ffffff';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.equal(res.changedFromLocal, true);
  assert.equal(res.changedFromRemote, true);
  assert.equal(res.deck.slides[0].sub, 'Maggie Appleton · 2026');
  assert.equal(res.deck.slides[2].notes, 'Maggie edited slide 3 notes');
  assert.equal(res.deck.slides[2].style.mediaBg, '#ffffff');
  assert.equal(res.deck.slides[2].style.align, 'left');
});

test('same-slide edits on disjoint fields and nested style/boxes merge cleanly', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  local.slides[1].notes = 'Updated speaker notes';
  local.slides[1].style = { align: 'center', titleFont: 'lyon' };
  local.slides[1].boxes = { title: { x: 20, y: 10 } };

  remote.slides[1].title = 'New Context Heading';
  remote.slides[1].style = { mediaBg: '#efefef' };
  remote.slides[1].boxes = { media: { w: 500 } };

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.equal(res.deck.slides[1].title, 'New Context Heading');
  assert.equal(res.deck.slides[1].notes, 'Updated speaker notes');
  assert.deepEqual(res.deck.slides[1].style, { align: 'center', titleFont: 'lyon', mediaBg: '#efefef' });
  assert.deepEqual(res.deck.slides[1].boxes, { title: { x: 20, y: 10 }, media: { w: 500 } });
});

test('top-level theme and headingStyle sub-keys merge cleanly', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  local.theme.palettes.walnut.a1 = '#87C3C4';
  local.headingStyle = { weight: 600 };
  remote.theme.grounds.accent = 'a2';
  remote.headingStyle = { tracking: -0.02 };
  remote.title = 'LGTM Keynote';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.equal(res.deck.title, 'LGTM Keynote');
  assert.equal(res.deck.theme.palettes.walnut.a1, '#87C3C4');
  assert.equal(res.deck.theme.grounds.accent, 'a2');
  assert.deepEqual(res.deck.headingStyle, { weight: 600, tracking: -0.02 });
});

test('remote splitting Slide 9 into 3 slides merges with local edit on Slide 3', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  local.slides[2].notes = 'Keep my Slide 3 notes';
  remote.slides[3].animate = 'scout';
  remote.slides.push(
    { id: 's9b', kind: 'visual', title: 'Scout stage 2', notes: '', animate: 'scout' },
    { id: 's9c', kind: 'visual', title: 'Scout stage 3', notes: '', animate: 'scout' },
  );

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(res.deck.slides.map((s) => s.id), ['s1', 's2', 's3', 's9', 's9b', 's9c']);
  assert.equal(res.deck.slides[2].notes, 'Keep my Slide 3 notes');
  assert.equal(res.deck.slides[3].animate, 'scout');
});

test('remote split of Slide 9 merges cleanly with local deletion of Slide 2', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  // Local deletes s2
  local.slides.splice(1, 1);
  // Remote splits s9 into s9, s9b, s9c
  remote.slides.push(
    { id: 's9b', kind: 'visual', title: 'Scout 2', notes: '' },
    { id: 's9c', kind: 'visual', title: 'Scout 3', notes: '' },
  );

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(res.deck.slides.map((s) => s.id), ['s1', 's3', 's9', 's9b', 's9c']);
});

test('disjoint insertions from both sides preserve anchor positions', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  local.slides.splice(1, 0, { id: 's1-local', kind: 'text', title: 'Local insert', notes: '' });
  remote.slides.splice(3, 0, { id: 's3-remote', kind: 'text', title: 'Remote insert', notes: '' });

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(res.deck.slides.map((s) => s.id), ['s1', 's1-local', 's2', 's3', 's3-remote', 's9']);
});

test('insertion after a slide deleted by the other side falls back to nearest surviving predecessor', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  // Local deletes s2
  local.slides.splice(1, 1);
  // Remote inserts s2b right after s2
  remote.slides.splice(2, 0, { id: 's2b', kind: 'text', title: 'After s2', notes: '' });

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(res.deck.slides.map((s) => s.id), ['s1', 's2b', 's3', 's9']);
});

test('single-side reorder merges with other-side field edits', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  // Local moves s9 to position 1
  const [s9] = local.slides.splice(3, 1);
  local.slides.splice(1, 0, s9);
  // Remote edits s9 title
  remote.slides[3].title = 'Everyone needs a scout';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(res.deck.slides.map((s) => s.id), ['s1', 's9', 's2', 's3']);
  assert.equal(res.deck.slides[1].title, 'Everyone needs a scout');
});

test('identical edits on both sides produce no conflict and no changes', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  local.slides[0].title = 'Same title';
  remote.slides[0].title = 'Same title';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.equal(res.changedFromLocal, false);
  assert.equal(res.changedFromRemote, false);
  assert.equal(res.deck.slides[0].title, 'Same title');
});

test('same field edited to different values on the same slide conflicts', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  local.slides[0].title = 'Maggie title';
  remote.slides[0].title = 'Agent title';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, false);
  assert.equal(res.conflicts.length, 1);
  assert.equal(res.conflicts[0].path, 'slides[s1].title');
});

test('same top-level theme key changed to different values conflicts', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  local.theme.preset = 'slate';
  remote.theme.preset = 'cream';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, false);
  assert.equal(res.conflicts[0].path, 'theme.preset');
});

test('deleting a slide modified by the other side conflicts in either direction', () => {
  const base = makeDeck();
  const localDel = structuredClone(base);
  const remoteMod = structuredClone(base);
  localDel.slides.splice(1, 1);
  remoteMod.slides[1].title = 'Modified on disk';

  const res1 = mergeDecks(base, localDel, remoteMod);
  assert.equal(res1.ok, false);
  assert.equal(res1.conflicts[0].path, 'slides[s2]');

  const localMod = structuredClone(base);
  const remoteDel = structuredClone(base);
  localMod.slides[1].notes = 'Modified locally';
  remoteDel.slides.splice(1, 1);

  const res2 = mergeDecks(base, localMod, remoteDel);
  assert.equal(res2.ok, false);
  assert.equal(res2.conflicts[0].path, 'slides[s2]');
});

test('conflicting reorders on both sides fail with a slides.order conflict', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);

  local.slides.reverse();
  [remote.slides[0], remote.slides[1]] = [remote.slides[1], remote.slides[0]];

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, false);
  assert.equal(res.conflicts[0].path, 'slides.order');
});

test('changedSlideIds detects modified, added, and removed slides', () => {
  const a = makeDeck();
  const b = structuredClone(a);
  b.slides[0].title = 'Changed';
  b.slides.splice(1, 1);
  b.slides.push({ id: 's10', kind: 'text', title: 'Added', notes: '' });

  const ids = changedSlideIds(a, b);
  assert.deepEqual([...ids].sort(), ['s1', 's10', 's2']);
});
