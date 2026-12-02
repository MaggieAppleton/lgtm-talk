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

// --- Keyed arrays (slide.tree.nodes) merge by id ---

const treeDeck = () => makeDeck({
  slides: [
    { id: 's1', kind: 'title', title: 'Intro', notes: '' },
    {
      id: 't1',
      kind: 'text',
      notes: '',
      tree: {
        v: 1,
        nodes: [
          { id: 'head', type: 'text', tag: 'h2', text: 'Heading' },
          {
            id: 'row',
            type: 'frame',
            style: { layout: 'row', gap: 's' },
            children: [
              { id: 'a', type: 'text', text: 'A' },
              { id: 'b', type: 'text', text: 'B' },
              {
                id: 'card',
                type: 'frame',
                children: [
                  { id: 'c1', type: 'text', text: 'C1' },
                  { id: 'c2', type: 'image', src: 'assets/x.png' },
                ],
              },
            ],
          },
          { id: 'foot', type: 'text', text: 'Footer', style: { size: 's' } },
        ],
      },
    },
  ],
});

const sides = () => {
  const base = treeDeck();
  return [base, structuredClone(base), structuredClone(base)];
};
const nodesOf = (deck) => deck.slides.find((s) => s.id === 't1').tree.nodes;
const find = (nodes, id) => {
  for (const n of nodes) {
    if (n.id === id) return n;
    const hit = n.children && find(n.children, id);
    if (hit) return hit;
  }
  return null;
};
const ids = (list) => list.map((n) => n.id);
const outline = (list) => list.map((n) => (n.children ? { [n.id]: outline(n.children) } : n.id));

test('tree: disjoint field edits on different nodes merge without conflict', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'head').text = 'Local heading';
  find(nodesOf(remote), 'c1').text = 'Remote C1';
  find(nodesOf(remote), 'foot').style.color = 'a2';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  const nodes = nodesOf(res.deck);
  assert.equal(find(nodes, 'head').text, 'Local heading');
  assert.equal(find(nodes, 'c1').text, 'Remote C1');
  assert.deepEqual(find(nodes, 'foot').style, { size: 's', color: 'a2' });
  assert.deepEqual(outline(nodes), outline(nodesOf(base)));
});

test('tree: disjoint style keys on the same node merge', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'row').style.gap = 'l';
  find(nodesOf(remote), 'row').style.align = 'center';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(find(nodesOf(res.deck), 'row').style, { layout: 'row', gap: 'l', align: 'center' });
});

test('tree: the same field on the same node edited differently conflicts with a node path', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'c1').text = 'Maggie';
  find(nodesOf(remote), 'c1').text = 'Agent';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, false);
  assert.equal(res.conflicts.length, 1);
  assert.equal(res.conflicts[0].path, 'slides[t1].tree.nodes[c1].text');
});

test('tree: inserts on both sides land at their anchors, top level and nested', () => {
  const [base, local, remote] = sides();
  nodesOf(local).splice(1, 0, { id: 'sub', type: 'text', text: 'Subtitle' });
  find(nodesOf(local), 'card').children.push({ id: 'c3', type: 'text', text: 'C3' });
  find(nodesOf(remote), 'row').children.splice(1, 0, { id: 'a2', type: 'text', text: 'A2' });
  nodesOf(remote).push({ id: 'credit', type: 'text', text: 'Credit' });

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(outline(nodesOf(res.deck)), [
    'head', 'sub',
    { row: ['a', 'a2', 'b', { card: ['c1', 'c2', 'c3'] }] },
    'foot', 'credit',
  ]);
});

test('tree: deletes on one side merge with edits elsewhere on the other', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'card').children.splice(1, 1); // delete c2
  nodesOf(local).pop(); // delete foot
  find(nodesOf(remote), 'a').text = 'Remote A';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(outline(nodesOf(res.deck)), ['head', { row: ['a', 'b', { card: ['c1'] }] }]);
  assert.equal(find(nodesOf(res.deck), 'a').text, 'Remote A');
});

test('tree: deleting a whole group removes its descendants', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'row').children.pop(); // delete card with c1, c2
  find(nodesOf(remote), 'head').text = 'Remote heading';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.equal(find(nodesOf(res.deck), 'c1'), null);
  assert.equal(find(nodesOf(res.deck), 'c2'), null);
  assert.deepEqual(outline(nodesOf(res.deck)), ['head', { row: ['a', 'b'] }, 'foot']);
});

test('tree: delete versus edit of the same node conflicts in either direction', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'card').children.splice(0, 1); // delete c1
  find(nodesOf(remote), 'c1').text = 'Edited on disk';

  const res1 = mergeDecks(base, local, remote);
  assert.equal(res1.ok, false);
  assert.equal(res1.conflicts[0].path, 'slides[t1].tree.nodes[c1]');
  assert.equal(res1.conflicts[0].reason, 'Deleted locally while modified on disk');

  const res2 = mergeDecks(base, remote, local);
  assert.equal(res2.ok, false);
  assert.equal(res2.conflicts[0].path, 'slides[t1].tree.nodes[c1]');
  assert.equal(res2.conflicts[0].reason, 'Modified locally while deleted on disk');
});

test('tree: deleting a group while the other side edits a child inside it conflicts', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'row').children.pop(); // delete card
  find(nodesOf(remote), 'c2').src = 'assets/y.png';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, false);
  assert.deepEqual(res.conflicts.map((c) => c.path), ['slides[t1].tree.nodes[c2]']);
});

test('tree: adding a child to a group the other side deleted conflicts', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'row').children.pop(); // delete card
  find(nodesOf(remote), 'card').children.push({ id: 'c3', type: 'text', text: 'New' });

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, false);
  assert.equal(res.conflicts[0].path, 'slides[t1].tree.nodes[c3]');
});

test('tree: a reorder on one side merges with an edit to the moved node on the other', () => {
  const [base, local, remote] = sides();
  const row = find(nodesOf(local), 'row');
  row.children.unshift(row.children.pop()); // card first
  find(nodesOf(remote), 'card').style = { fill: 'a1' };
  find(nodesOf(remote), 'c2').src = 'assets/y.png';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  const nodes = nodesOf(res.deck);
  assert.deepEqual(ids(find(nodes, 'row').children), ['card', 'a', 'b']);
  assert.deepEqual(find(nodes, 'card').style, { fill: 'a1' });
  assert.equal(find(nodes, 'c2').src, 'assets/y.png');
});

test('tree: moving a node to another parent merges with an edit to that node', () => {
  const [base, local, remote] = sides();
  // Local moves b out of row into card, after c1.
  const row = find(nodesOf(local), 'row');
  const [b] = row.children.splice(1, 1);
  find(nodesOf(local), 'card').children.splice(1, 0, b);
  // Remote edits b and styles it.
  const rb = find(nodesOf(remote), 'b');
  rb.text = 'B edited';
  rb.style = { weight: 'bold' };

  for (const [l, r] of [[local, remote], [remote, local]]) {
    const res = mergeDecks(base, l, r);
    assert.equal(res.ok, true);
    const nodes = nodesOf(res.deck);
    assert.deepEqual(outline(nodes), ['head', { row: ['a', { card: ['c1', 'b', 'c2'] }] }, 'foot']);
    assert.equal(find(nodes, 'b').text, 'B edited');
    assert.deepEqual(find(nodes, 'b').style, { weight: 'bold' });
  }
});

test('tree: moving a node to the top level merges with inserts in its old parent', () => {
  const [base, local, remote] = sides();
  const card = find(nodesOf(local), 'card');
  const [c1] = card.children.splice(0, 1);
  nodesOf(local).splice(1, 0, c1); // c1 after head at top level
  find(nodesOf(remote), 'card').children.push({ id: 'c3', type: 'text', text: 'C3' });

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(outline(nodesOf(res.deck)), ['head', 'c1', { row: ['a', 'b', { card: ['c2', 'c3'] }] }, 'foot']);
});

test('tree: moving the same node to different parents conflicts', () => {
  const [base, local, remote] = sides();
  const take = (deck) => {
    const row = find(nodesOf(deck), 'row');
    return row.children.splice(0, 1)[0]; // a
  };
  find(nodesOf(local), 'card').children.push(take(local));
  nodesOf(remote).push(take(remote));

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, false);
  assert.equal(res.conflicts[0].path, 'slides[t1].tree.nodes[a]');
  assert.equal(res.conflicts[0].reason, 'Moved to different parents on each side');
});

test('tree: moves that would nest two groups inside each other conflict', () => {
  const base = treeDeck();
  nodesOf(base).push({ id: 'g2', type: 'frame', children: [{ id: 'z', type: 'text', text: 'Z' }] });
  const local = structuredClone(base);
  const remote = structuredClone(base);
  // Local puts g2 inside card; remote puts card inside g2.
  const lNodes = nodesOf(local);
  find(lNodes, 'card').children.push(lNodes.pop());
  const rRow = find(nodesOf(remote), 'row');
  const rCard = rRow.children.pop();
  find(nodesOf(remote), 'g2').children.push(rCard);

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, false);
  assert.ok(res.conflicts.some((c) => c.reason === 'Moves on each side form a cycle'));
});

test('tree: reorders on both sides in different parents merge', () => {
  const [base, local, remote] = sides();
  nodesOf(local).reverse(); // top level: foot, row, head
  find(nodesOf(remote), 'card').children.reverse(); // c2, c1

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(outline(nodesOf(res.deck)), ['foot', { row: ['a', 'b', { card: ['c2', 'c1'] }] }, 'head']);
});

test('tree: identical reorders on both sides merge', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'row').children.reverse();
  find(nodesOf(remote), 'row').children.reverse();
  find(nodesOf(remote), 'head').text = 'Remote heading';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(ids(find(nodesOf(res.deck), 'row').children), ['card', 'b', 'a']);
  assert.equal(find(nodesOf(res.deck), 'head').text, 'Remote heading');
});

test('tree: different reorders of the same children conflict with an order path', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'row').children.reverse();
  const rRow = find(nodesOf(remote), 'row');
  [rRow.children[0], rRow.children[1]] = [rRow.children[1], rRow.children[0]];

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, false);
  assert.equal(res.conflicts[0].path, 'slides[t1].tree.nodes[row].children.order');
});

test('tree: a reorder on one side merges with an insert in the same list on the other', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'row').children.reverse(); // card, b, a
  find(nodesOf(remote), 'row').children.splice(1, 0, { id: 'a2', type: 'text', text: 'A2' }); // after a

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(ids(find(nodesOf(res.deck), 'row').children), ['card', 'b', 'a', 'a2']);
});

test('tree: both sides adding the same node identically merge; differently conflict', () => {
  const [base, local, remote] = sides();
  const node = { id: 'new', type: 'text', text: 'Same' };
  nodesOf(local).push(structuredClone(node));
  nodesOf(remote).push(structuredClone(node));
  find(nodesOf(remote), 'a').text = 'Remote A';
  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(ids(nodesOf(res.deck)), ['head', 'row', 'foot', 'new']);

  const [base2, local2, remote2] = sides();
  nodesOf(local2).push({ id: 'new', type: 'text', text: 'Mine' });
  nodesOf(remote2).push({ id: 'new', type: 'text', text: 'Theirs' });
  const res2 = mergeDecks(base2, local2, remote2);
  assert.equal(res2.ok, false);
  assert.equal(res2.conflicts[0].path, 'slides[t1].tree.nodes[new].text');
});

test('tree: both sides converting a slide to a tree merge their node lists', () => {
  const base = makeDeck();
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.slides[1].tree = { v: 1, nodes: [{ id: 'x', type: 'text', text: 'X' }] };
  remote.slides[1].tree = { v: 1, nodes: [{ id: 'x', type: 'text', text: 'X', style: { size: 'l' } }] };

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(res.deck.slides[1].tree.nodes, [{ id: 'x', type: 'text', text: 'X', style: { size: 'l' } }]);
});

test('tree: emptying a group keeps an empty children array', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'card').children = [];
  find(nodesOf(remote), 'head').text = 'Remote heading';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(find(nodesOf(res.deck), 'card').children, []);
});

test('tree: merged nodes keep their key order', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'row').style.gap = 'l';
  find(nodesOf(remote), 'c1').text = 'Remote';

  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, true);
  assert.deepEqual(Object.keys(find(nodesOf(res.deck), 'row')), ['id', 'type', 'style', 'children']);
});

test('arrays without unique ids stay atomic', () => {
  const base = makeDeck({ tags: ['a', 'b'] });
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.tags = ['a', 'b', 'c'];
  remote.tags = ['z', 'a', 'b'];
  const res = mergeDecks(base, local, remote);
  assert.equal(res.ok, false);
  assert.equal(res.conflicts[0].path, 'tags');

  const [b2, l2, r2] = sides();
  nodesOf(l2).push({ id: 'head', type: 'text', text: 'Duplicate id' });
  find(nodesOf(r2), 'a').text = 'Remote A';
  const res2 = mergeDecks(b2, l2, r2);
  assert.equal(res2.ok, false);
  assert.equal(res2.conflicts[0].path, 'slides[t1].tree.nodes');
});

test('tree: merge result does not share objects with its inputs', () => {
  const [base, local, remote] = sides();
  find(nodesOf(local), 'head').text = 'Local';
  find(nodesOf(remote), 'c1').text = 'Remote';
  const res = mergeDecks(base, local, remote);
  find(nodesOf(res.deck), 'row').style.gap = 'xl';
  find(nodesOf(res.deck), 'c2').src = 'changed';
  assert.equal(find(nodesOf(local), 'row').style.gap, 's');
  assert.equal(find(nodesOf(remote), 'c2').src, 'assets/x.png');
  assert.equal(find(nodesOf(base), 'c2').src, 'assets/x.png');
});
