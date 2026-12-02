// Pure 3-way merge for deck snapshots (base -> local vs base -> remote).
// Merges disjoint top-level settings, nested objects (theme, headingStyle,
// slide.style, slide.boxes), and arrays of objects with `id` (slides,
// slide.tree.nodes and their children) by id. Other arrays and strings are atomic.

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a == null || b == null || typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const aKeys = Object.keys(a).filter((k) => a[k] !== undefined);
    const bKeys = Object.keys(b).filter((k) => b[k] !== undefined);
    if (aKeys.length !== bKeys.length) return false;
    for (const k of aKeys) {
      if (!Object.prototype.hasOwnProperty.call(b, k) || !deepEqual(a[k], b[k])) return false;
    }
    return true;
  }
  return false;
}

const arraysEqual = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

function mergeObjects(base, local, remote, path, conflicts, skipKeys = null) {
  const keys = new Set();
  for (const obj of [base, local, remote]) {
    if (!isPlainObject(obj)) continue;
    for (const k of Object.keys(obj)) {
      if (skipKeys?.has(k)) continue;
      if (obj[k] !== undefined) keys.add(k);
    }
  }
  const out = {};
  for (const k of keys) {
    const b = base?.[k];
    const l = local?.[k];
    const r = remote?.[k];
    const keyPath = path ? `${path}.${k}` : k;

    if (deepEqual(l, r)) {
      if (l !== undefined) out[k] = structuredClone(l);
      continue;
    }
    if (deepEqual(b, l)) {
      if (r !== undefined) out[k] = structuredClone(r);
      continue;
    }
    if (deepEqual(b, r)) {
      if (l !== undefined) out[k] = structuredClone(l);
      continue;
    }
    if (isPlainObject(l) && isPlainObject(r) && (b === undefined || isPlainObject(b))) {
      const merged = mergeObjects(b || {}, l, r, keyPath, conflicts);
      if (Object.keys(merged).length > 0 || (isPlainObject(b) && Object.keys(b).length === 0)) {
        out[k] = merged;
      }
      continue;
    }
    if (isKeyedMerge(b, l, r)) {
      const merged = mergeKeyed(b || [], l, r, keyPath, conflicts, CHILD_KEY);
      if (merged) {
        out[k] = merged;
        continue;
      }
    }
    conflicts.push({ path: keyPath, base: b, local: l, remote: r });
  }
  return out;
}

// Arrays whose items all carry a unique `id` (slides, tree nodes) merge by id
// instead of atomically. A node's `children` array is part of the same keyed
// forest, so moves between parents merge like reorders.
const CHILD_KEY = 'children';
const hasId = (v) => isPlainObject(v) && (typeof v.id === 'string' || typeof v.id === 'number') && v.id !== '';
const isKeyedArray = (a) => Array.isArray(a) && a.every(hasId);

function isKeyedMerge(b, l, r) {
  if (!isKeyedArray(l) || !isKeyedArray(r)) return false;
  if (b !== undefined && !isKeyedArray(b)) return false;
  return l.length > 0 || r.length > 0 || (b?.length ?? 0) > 0;
}

// Flatten a keyed forest into id -> { fields, parent, obj } and parent -> [ids].
// A keyed `children` array is replaced in `fields` by the marker `true`.
// Returns null when an item lacks an id or an id repeats anywhere in the forest.
function flatten(list, childKey) {
  const nodes = new Map();
  const order = new Map();
  const walk = (items, parent) => {
    const ids = [];
    for (const item of items) {
      if (!hasId(item) || nodes.has(item.id)) return false;
      const fields = { ...item };
      const kids = childKey ? item[childKey] : undefined;
      const keyedKids = childKey && isKeyedArray(kids);
      if (keyedKids) fields[childKey] = true;
      nodes.set(item.id, { fields, parent, obj: item });
      ids.push(item.id);
      if (keyedKids && !walk(kids, item.id)) return false;
    }
    order.set(parent, ids);
    return true;
  };
  return walk(list, null) ? { nodes, order } : null;
}

// Group contiguous inserted IDs by the nearest surviving base ID before them.
function collectInsertions(sideOrder, addedSet, baseIndex, baseOrder, survivingSet) {
  const buckets = new Map(); // anchorId (id | null) -> id[]
  let lastBaseId = null;

  const resolveAnchor = (id) => {
    if (id === null) return null;
    if (survivingSet.has(id)) return id;
    let idx = baseIndex.get(id);
    while (idx > 0) {
      idx--;
      if (survivingSet.has(baseOrder[idx])) return baseOrder[idx];
    }
    return null;
  };

  for (const id of sideOrder) {
    if (!addedSet.has(id)) {
      if (baseIndex.has(id)) lastBaseId = id;
      continue;
    }
    const anchor = resolveAnchor(lastBaseId);
    let list = buckets.get(anchor);
    if (!list) {
      list = [];
      buckets.set(anchor, list);
    }
    list.push(id);
  }
  return buckets;
}

// Merge one sibling order. `keep` is the set of IDs that end up in this list.
// Returns null when both sides reordered the surviving IDs differently.
function mergeOrder(baseOrder, localOrder, remoteOrder, keep) {
  const baseIndex = new Map(baseOrder.map((id, i) => [id, i]));
  const survivingSet = new Set(baseOrder.filter((id) => keep.has(id)));
  const localAdded = new Set(localOrder.filter((id) => !baseIndex.has(id) && keep.has(id)));
  const remoteAdded = new Set(remoteOrder.filter((id) => !baseIndex.has(id) && keep.has(id)));

  const localOrderChanged = !arraysEqual(baseOrder, localOrder);
  const remoteOrderChanged = !arraysEqual(baseOrder, remoteOrder);

  let finalOrder;
  if (!localOrderChanged && !remoteOrderChanged) {
    finalOrder = baseOrder.filter((id) => survivingSet.has(id));
  } else if (localOrderChanged && !remoteOrderChanged) {
    finalOrder = localOrder.filter((id) => survivingSet.has(id) || localAdded.has(id));
  } else if (!localOrderChanged && remoteOrderChanged) {
    finalOrder = remoteOrder.filter((id) => survivingSet.has(id) || remoteAdded.has(id));
  } else {
    const baseSurviving = baseOrder.filter((id) => survivingSet.has(id));
    const localSurviving = localOrder.filter((id) => survivingSet.has(id));
    const remoteSurviving = remoteOrder.filter((id) => survivingSet.has(id));
    const localReordered = !arraysEqual(baseSurviving, localSurviving);
    const remoteReordered = !arraysEqual(baseSurviving, remoteSurviving);

    if (localReordered && remoteReordered && !arraysEqual(localSurviving, remoteSurviving)) return null;

    const backbone = localReordered ? localSurviving : remoteReordered ? remoteSurviving : baseSurviving;
    const localBuckets = collectInsertions(localOrder, localAdded, baseIndex, baseOrder, survivingSet);
    const remoteBuckets = collectInsertions(remoteOrder, remoteAdded, baseIndex, baseOrder, survivingSet);

    finalOrder = [];
    const seen = new Set();
    const pushUnique = (ids) => {
      if (!ids) return;
      for (const id of ids) {
        if (!seen.has(id)) {
          seen.add(id);
          finalOrder.push(id);
        }
      }
    };

    pushUnique(localBuckets.get(null));
    pushUnique(remoteBuckets.get(null));
    for (const id of backbone) {
      pushUnique([id]);
      pushUnique(localBuckets.get(id));
      pushUnique(remoteBuckets.get(id));
    }
  }
  // Anything kept but not placed (should not happen) goes last rather than vanishing.
  for (const id of keep) {
    if (!finalOrder.includes(id)) finalOrder.push(id);
  }
  return finalOrder;
}

/**
 * 3-way merge of keyed arrays by id: inserts, deletes, reorders, per-item field
 * merges, and (with childKey) nested children and moves between parents.
 * Returns the merged array, or null when the arrays are not keyed forests.
 */
function mergeKeyed(base, local, remote, path, conflicts, childKey) {
  const B = flatten(base, childKey);
  const L = flatten(local, childKey);
  const R = flatten(remote, childKey);
  if (!B || !L || !R) return null;

  const at = (id) => `${path}[${id}]`;
  const merged = new Map(); // id -> { fields, parent }
  const ids = new Set([...B.nodes.keys(), ...L.nodes.keys(), ...R.nodes.keys()]);

  for (const id of ids) {
    const b = B.nodes.get(id);
    const l = L.nodes.get(id);
    const r = R.nodes.get(id);
    if (b) {
      if (!l && !r) continue;
      const unchanged = (x) => x.parent === b.parent && deepEqual(x.fields, b.fields);
      if (!l) {
        if (!unchanged(r)) {
          conflicts.push({ path: at(id), reason: 'Deleted locally while modified on disk', base: b.obj, local: undefined, remote: r.obj });
        }
        continue;
      }
      if (!r) {
        if (!unchanged(l)) {
          conflicts.push({ path: at(id), reason: 'Modified locally while deleted on disk', base: b.obj, local: l.obj, remote: undefined });
        }
        continue;
      }
      let parent;
      if (l.parent === r.parent || r.parent === b.parent) parent = l.parent;
      else if (l.parent === b.parent) parent = r.parent;
      else {
        conflicts.push({ path: at(id), reason: 'Moved to different parents on each side', base: b.parent, local: l.parent, remote: r.parent });
        continue;
      }
      merged.set(id, { fields: mergeObjects(b.fields, l.fields, r.fields, at(id), conflicts), parent });
    } else if (l && r) {
      if (l.parent !== r.parent) {
        conflicts.push({ path: at(id), reason: 'Added under different parents on each side', base: undefined, local: l.parent, remote: r.parent });
        continue;
      }
      merged.set(id, { fields: mergeObjects({}, l.fields, r.fields, at(id), conflicts), parent: l.parent });
    } else {
      const x = l || r;
      merged.set(id, { fields: structuredClone(x.fields), parent: x.parent });
    }
  }

  const childrenOf = new Map(); // parent -> Set of ids
  for (const [id, { parent }] of merged) {
    if (parent !== null && !merged.has(parent)) {
      conflicts.push({ path: at(id), reason: 'Its parent was deleted on the other side' });
      continue;
    }
    if (!childrenOf.has(parent)) childrenOf.set(parent, new Set());
    childrenOf.get(parent).add(id);
  }

  const orderOf = (parent) => {
    const keep = childrenOf.get(parent) || new Set();
    const get = (side) => side.order.get(parent) || [];
    const order = mergeOrder(get(B), get(L), get(R), keep);
    if (order) return order;
    const listPath = parent === null ? path : `${at(parent)}.${childKey}`;
    conflicts.push({ path: `${listPath}.order`, reason: `Both sides reordered ${listPath} differently` });
    return get(L).filter((id) => keep.has(id));
  };

  const built = new Set();
  const build = (parent) => orderOf(parent).map((id) => {
    built.add(id);
    const node = merged.get(id).fields;
    if (childKey && node[childKey] === true) node[childKey] = build(id);
    else if (childKey && childrenOf.has(id)) {
      conflicts.push({ path: at(id), reason: 'Children added to a node that no longer has children' });
    }
    return node;
  });
  const result = build(null);

  for (const [id, { parent }] of merged) {
    if (!built.has(id) && merged.has(parent)) {
      conflicts.push({ path: at(id), reason: 'Moves on each side form a cycle' });
    }
  }
  return result;
}

function mergeSlides(baseSlides, localSlides, remoteSlides, conflicts) {
  const slides = mergeKeyed(baseSlides, localSlides, remoteSlides, 'slides', conflicts, null);
  if (!slides) {
    conflicts.push({ path: 'slides', reason: 'Every slide needs a unique id' });
    return [];
  }
  if (slides.length === 0) {
    conflicts.push({ path: 'slides', reason: 'Merge would leave an empty deck' });
  }
  return slides;
}

/**
 * 3-way merge of deck JSON objects.
 * Returns { ok: true, deck, changedFromLocal, changedFromRemote }
 *      or { ok: false, conflicts }.
 */
export function mergeDecks(base, local, remote) {
  if (!isPlainObject(local) || !Array.isArray(local.slides) || !isPlainObject(remote) || !Array.isArray(remote.slides)) {
    return { ok: false, conflicts: [{ path: '', reason: 'Invalid deck snapshot' }] };
  }
  if (deepEqual(local, remote)) {
    return { ok: true, deck: structuredClone(remote), changedFromLocal: false, changedFromRemote: false };
  }
  if (!isPlainObject(base) || !Array.isArray(base.slides)) {
    return { ok: false, conflicts: [{ path: '', reason: 'No common base deck available' }] };
  }
  if (deepEqual(base, local)) {
    return { ok: true, deck: structuredClone(remote), changedFromLocal: true, changedFromRemote: false };
  }
  if (deepEqual(base, remote)) {
    return { ok: true, deck: structuredClone(local), changedFromLocal: false, changedFromRemote: true };
  }

  const conflicts = [];
  const topSkip = new Set(['slides']);
  const mergedTop = mergeObjects(base, local, remote, '', conflicts, topSkip);
  const mergedSlides = mergeSlides(base.slides, local.slides, remote.slides, conflicts);

  if (conflicts.length > 0) {
    return { ok: false, conflicts };
  }

  // Keep canonical key ordering (top-level metadata, then slides).
  const deck = { ...mergedTop, slides: mergedSlides };
  return {
    ok: true,
    deck,
    changedFromLocal: !deepEqual(deck, local),
    changedFromRemote: !deepEqual(deck, remote),
  };
}

/**
 * Returns the set of slide IDs whose content changed between two decks,
 * plus slides added or removed.
 */
export function changedSlideIds(beforeDeck, afterDeck) {
  const changed = new Set();
  const before = new Map((beforeDeck?.slides || []).map((s) => [s.id, s]));
  const after = new Map((afterDeck?.slides || []).map((s) => [s.id, s]));
  for (const [id, slide] of after) {
    if (!before.has(id) || !deepEqual(before.get(id), slide)) changed.add(id);
  }
  for (const id of before.keys()) {
    if (!after.has(id)) changed.add(id);
  }
  return changed;
}
