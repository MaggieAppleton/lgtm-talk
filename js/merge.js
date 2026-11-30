// Pure 3-way merge for deck snapshots (base -> local vs base -> remote).
// Merges disjoint top-level settings, nested objects (theme, headingStyle,
// slide.style, slide.boxes), per-slide fields, and slide insertions/deletions.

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
    conflicts.push({ path: keyPath, base: b, local: l, remote: r });
  }
  return out;
}

// Group contiguous inserted slide IDs by the nearest surviving base slide before them.
function collectInsertions(sideOrder, addedSet, baseIndex, baseOrder, survivingSet) {
  const buckets = new Map(); // anchorId (string | null) -> id[]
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

function mergeSlides(baseSlides, localSlides, remoteSlides, conflicts) {
  const baseMap = new Map(baseSlides.map((s) => [s.id, s]));
  const localMap = new Map(localSlides.map((s) => [s.id, s]));
  const remoteMap = new Map(remoteSlides.map((s) => [s.id, s]));

  const baseOrder = baseSlides.map((s) => s.id);
  const localOrder = localSlides.map((s) => s.id);
  const remoteOrder = remoteSlides.map((s) => s.id);
  const baseIndex = new Map(baseOrder.map((id, i) => [id, i]));

  const mergedById = new Map();
  const survivingSet = new Set();

  // 1. Reconcile slides present in base (field merges and delete-vs-modify checks).
  for (const id of baseOrder) {
    const b = baseMap.get(id);
    const l = localMap.get(id);
    const r = remoteMap.get(id);
    if (!l && !r) continue;
    if (!l && r) {
      if (!deepEqual(b, r)) {
        conflicts.push({ path: `slides[${id}]`, reason: 'Deleted locally while modified on disk', base: b, local: undefined, remote: r });
      }
      continue;
    }
    if (l && !r) {
      if (!deepEqual(b, l)) {
        conflicts.push({ path: `slides[${id}]`, reason: 'Modified locally while deleted on disk', base: b, local: l, remote: undefined });
      }
      continue;
    }
    survivingSet.add(id);
    mergedById.set(id, mergeObjects(b, l, r, `slides[${id}]`, conflicts));
  }

  // 2. Collect newly added slides from either side.
  const localAdded = new Set();
  const remoteAdded = new Set();
  for (const id of localOrder) {
    if (!baseMap.has(id)) localAdded.add(id);
  }
  for (const id of remoteOrder) {
    if (!baseMap.has(id)) remoteAdded.add(id);
  }
  for (const id of localAdded) {
    if (remoteAdded.has(id)) {
      const l = localMap.get(id);
      const r = remoteMap.get(id);
      mergedById.set(id, deepEqual(l, r) ? structuredClone(l) : mergeObjects({}, l, r, `slides[${id}]`, conflicts));
    } else {
      mergedById.set(id, structuredClone(localMap.get(id)));
    }
  }
  for (const id of remoteAdded) {
    if (!localAdded.has(id)) {
      mergedById.set(id, structuredClone(remoteMap.get(id)));
    }
  }

  // 3. Reconcile slide ordering.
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

    if (localReordered && remoteReordered && !arraysEqual(localSurviving, remoteSurviving)) {
      conflicts.push({ path: 'slides.order', reason: 'Both sides reordered slides differently' });
      return [];
    }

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

  const slides = finalOrder.map((id) => mergedById.get(id)).filter(Boolean);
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
