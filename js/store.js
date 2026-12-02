// Deck state, history and persistence.
// - Every change goes through change(), which records undo history and schedules a save.
// - Saves are serialised: one PUT in flight; edits made meanwhile trigger another save.
// - External disk edits are detected via lightweight revision polling and 3-way merged.
// - Every change is mirrored to localStorage so a failed save never loses work.

import { mergeDecks, deepEqual, changedSlideIds } from './merge.js';

const LEGACY_RECOVERY_KEY = 'lgtm-deck-recovery';
const RECOVERY_PREFIX = `${LEGACY_RECOVERY_KEY}:`;
const ACTIVE_PREFIX = 'lgtm-deck-active:';
const TAB_KEY = 'lgtm-deck-tab';
const LEASE_MS = 20000;
const SAVE_DELAY = 700;
const COALESCE_MS = 1200;
const HISTORY_LIMIT = 200;
// Undo steps kept (rebased) when someone else changes the deck: each costs one 3-way merge (about 3ms on a fully
// converted deck), so a deep history is cut back to this many.
const REBASE_LIMIT = 50;
const POLL_INTERVAL_MS = 1500;
const SILENT_RETRY_MS = 600;
const MAX_MERGE_RETRIES = 3;

const randomId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const pageId = randomId();
const readJSON = (key) => {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
};
let tabId;
try {
  tabId = sessionStorage.getItem(TAB_KEY);
  // Duplicating a tab can copy its sessionStorage. A live lease distinguishes
  // that new tab from a reload (pagehide releases the previous page's lease).
  const active = tabId && readJSON(ACTIVE_PREFIX + tabId);
  if (!tabId || (active && Date.now() - active.at < LEASE_MS)) tabId = randomId();
  sessionStorage.setItem(TAB_KEY, tabId);
} catch { tabId = randomId(); }
const recoveryKey = RECOVERY_PREFIX + tabId;
const activeKey = ACTIVE_PREFIX + tabId;
const heartbeat = () => {
  try { localStorage.setItem(activeKey, JSON.stringify({ pageId, at: Date.now() })); } catch { /* storage unavailable */ }
};
if (typeof window !== 'undefined') {
  let timer;
  const startHeartbeat = () => {
    clearInterval(timer);
    heartbeat();
    timer = setInterval(heartbeat, 5000);
    timer.unref?.();
  };
  startHeartbeat();
  addEventListener('pagehide', () => {
    clearInterval(timer);
    try {
      if (readJSON(activeKey)?.pageId === pageId) localStorage.removeItem(activeKey);
    } catch { /* storage unavailable */ }
  });
  addEventListener('pageshow', startHeartbeat);
}

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function api(path, options = {}) {
  let res;
  try {
    res = await fetch(path, { cache: 'no-store', ...options });
  } catch (err) {
    throw new ApiError('The deck server is not responding.', 0);
  }
  let body = null;
  try { body = await res.json(); } catch { /* non-JSON body */ }
  if (!res.ok) throw new ApiError(body?.error || `Server error ${res.status}`, res.status, body);
  return body;
}

export function newId(slides) {
  const taken = new Set(slides.map((s) => s.id));
  let id;
  do id = `s-${Math.random().toString(36).slice(2, 8)}`; while (taken.has(id));
  return id;
}

export function readRecoveries() {
  const results = [];
  const own = readJSON(recoveryKey);
  if (own?.deck?.slides) results.push({ ...own, recoveryKey });
  const others = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key === recoveryKey) continue;
      if (key !== LEGACY_RECOVERY_KEY && !key?.startsWith(RECOVERY_PREFIX)) continue;
      if (key !== LEGACY_RECOVERY_KEY) {
        const active = readJSON(ACTIVE_PREFIX + key.slice(RECOVERY_PREFIX.length));
        if (active && Date.now() - active.at < LEASE_MS) continue;
      }
      const record = readJSON(key);
      if (record?.deck?.slides) others.push({ ...record, recoveryKey: key });
    }
  } catch { /* storage unavailable */ }
  others.sort((a, b) => b.at - a.at);
  return [...results, ...others];
}

export function readRecovery() {
  return readRecoveries()[0] || null;
}

export function reconcileRecovery(diskDeck, diskRevision) {
  for (const record of readRecoveries()) {
    if (deepEqual(record.deck, diskDeck)) {
      clearRecovery(record);
      continue;
    }
    if (record.revision !== diskRevision && record.baseDeck) {
      const merged = mergeDecks(record.baseDeck, record.deck, diskDeck);
      if (merged.ok) {
        if (!merged.changedFromRemote) {
          clearRecovery(record);
          continue;
        }
        return { record, mergedDeck: merged.deck, cleanMerge: true };
      }
    }
    return { record, mergedDeck: null, cleanMerge: false };
  }
  return null;
}

export function clearRecovery(record) {
  const key = record?.recoveryKey || recoveryKey;
  if (key !== LEGACY_RECOVERY_KEY && !key.startsWith(RECOVERY_PREFIX)) return;
  try {
    // An offered orphan may have been edited again in its original tab since
    // the banner appeared. Never clear a newer copy using an old banner.
    if (record) {
      const current = readJSON(key);
      if (!current || current.at !== record.at || (record.token ? current.token !== record.token
        : JSON.stringify(current.deck) !== JSON.stringify(record.deck))) return;
    }
    localStorage.removeItem(key);
  } catch { /* storage unavailable */ }
}

export function exportJSON(deck, name = 'slides-backup.json') {
  const blob = new Blob([JSON.stringify(deck, null, 2) + '\n'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function uploadAsset(file) {
  const res = await api('/api/assets', {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'X-Filename': encodeURIComponent(file.name || 'upload'),
    },
    body: file,
  });
  if (!res?.url) throw new ApiError('Upload finished without a file address.', 500);
  return res.url;
}

export class Store extends EventTarget {
  constructor() {
    super();
    this.deck = null;
    this.baseDeck = null;
    this.revision = null;
    this.conflictRevision = null;
    this.conflicts = null;
    this.undoStack = [];
    this.redoStack = [];
    this.lastKey = null;
    this.lastAt = 0;
    // Save state: 'saved' | 'pending' | 'saving' | 'error' | 'conflict'
    this.status = 'saved';
    this.error = null;
    this.version = 0; // bumps on every local change
    this.savedVersion = 0;
    this.inFlight = null;
    this.timer = null;
    this.retryDelay = 0;
    this.silentRetryMs = SILENT_RETRY_MS;
    this.silentRetryDone = false;
    this.pollIntervalMs = POLL_INTERVAL_MS;
    this.pollTimer = null;
    this.pollCleanup = null;
    this.syncing = false;
  }

  async load() {
    const { deck, revision } = await api('/api/deck');
    if (!deck || !Array.isArray(deck.slides)) throw new ApiError('The server sent a deck without slides.', 500);
    this.deck = deck;
    this.baseDeck = structuredClone(deck);
    this.revision = revision;
    this.conflictRevision = null;
    this.conflicts = null;
    this.error = null;
    this.retryDelay = 0;
    this.silentRetryDone = false;
    this.undoStack = [];
    this.redoStack = [];
    this.version = this.savedVersion = 0;
    this.setStatus('saved');
    this.emit('replace', { source: 'load' });
    return deck;
  }

  get slides() { return this.deck.slides; }
  find(id) { return this.deck.slides.find((s) => s.id === id); }
  indexOf(id) { return this.deck.slides.findIndex((s) => s.id === id); }

  // --- mutation ---------------------------------------------------------------

  /**
   * Apply a change. `fn` mutates this.deck in place.
   * `key` coalesces rapid edits (e.g. typing in one field) into one undo step.
   * `detail` is passed to listeners (e.g. { ids, source }).
   */
  change(fn, { key = null, detail = {} } = {}) {
    const before = JSON.stringify(this.deck);
    fn(this.deck);
    const after = JSON.stringify(this.deck);
    if (before === after) return false;
    const now = performance.now();
    const coalesce = key && key === this.lastKey && now - this.lastAt < COALESCE_MS;
    if (!coalesce) {
      this.undoStack.push(before);
      if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    }
    this.redoStack = [];
    this.lastKey = key;
    this.lastAt = now;
    this.touch();
    this.emit('change', detail);
    return true;
  }

  breakCoalescing() { this.lastKey = null; }

  undo() { return this.travel(this.undoStack, this.redoStack); }
  redo() { return this.travel(this.redoStack, this.undoStack); }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  travel(from, to) {
    if (!from.length) return false;
    to.push(JSON.stringify(this.deck));
    this.deck = JSON.parse(from.pop());
    this.lastKey = null;
    this.touch();
    this.emit('replace', { history: true });
    return true;
  }

  // Replace the whole deck (e.g. restoring a recovered copy) as one undoable step.
  replaceDeck(deck) {
    this.undoStack.push(JSON.stringify(this.deck));
    this.redoStack = [];
    this.deck = deck;
    this.touch();
    this.emit('replace');
  }

  restoreRecovery(record, deckOverride = null) {
    this.replaceDeck(structuredClone(deckOverride || record.deck));
    if (record.recoveryKey !== recoveryKey) clearRecovery(record);
  }

  // --- live sync & 3-way merge ------------------------------------------------

  startPolling({ intervalMs = this.pollIntervalMs } = {}) {
    this.stopPolling();
    this.pollIntervalMs = intervalMs;
    const tick = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        this.checkRemote();
      }
    };
    this.pollTimer = setInterval(tick, intervalMs);
    this.pollTimer.unref?.();
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const onFocus = () => this.checkRemote();
      const onVis = () => { if (document.visibilityState === 'visible') this.checkRemote(); };
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onVis);
      this.pollCleanup = () => {
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onVis);
      };
    }
  }

  stopPolling() {
    clearInterval(this.pollTimer);
    this.pollTimer = null;
    this.pollCleanup?.();
    this.pollCleanup = null;
  }

  async checkRemote() {
    if (!this.deck || !this.revision || this.inFlight || this.syncing || this.status === 'conflict') return false;
    this.syncing = true;
    let outcome = null;
    try {
      const rev = await api('/api/deck/revision');
      if (!rev?.revision || rev.revision === this.revision) return false;
      if (this.inFlight || this.status === 'conflict') return false;
      const remote = await api('/api/deck');
      if (!remote?.deck || !Array.isArray(remote.deck.slides) || !remote.revision) return false;
      if (this.inFlight || this.status === 'conflict' || remote.revision === this.revision) return false;
      outcome = this.applyRemote(remote.deck, remote.revision);
    } catch {
      return false;
    } finally {
      this.syncing = false;
    }
    if (outcome?.ok && outcome.needsSave) {
      await this.save();
    }
    return Boolean(outcome?.ok);
  }

  /**
   * Someone else changed the deck from `from` (what we last synced) to `to`. Undo and redo restore whole-deck
   * snapshots, so each one gets that change merged in; otherwise ⌘Z would quietly revert (and then save over)
   * another editor's or an agent's edit. The newest REBASE_LIMIT steps are kept; a step that can't merge (it undoes
   * the very field they changed) is dropped with everything older. A gesture never coalesces across their change.
   */
  rebaseHistory(from, to) {
    this.lastKey = null;
    if (deepEqual(from, to)) return;
    const rebase = (stack) => {
      const kept = [];
      for (let i = stack.length - 1; i >= 0 && kept.length < REBASE_LIMIT; i--) {
        const merged = mergeDecks(from, JSON.parse(stack[i]), to);
        if (!merged.ok) break;
        kept.unshift(JSON.stringify(merged.deck));
      }
      return kept;
    };
    this.undoStack = rebase(this.undoStack);
    this.redoStack = rebase(this.redoStack);
  }

  applyRemote(remoteDeck, remoteRevision) {
    if (this.undoStack.length || this.redoStack.length || this.lastKey) this.rebaseHistory(this.baseDeck, remoteDeck);
    if (!this.dirty) {
      if (deepEqual(this.deck, remoteDeck)) {
        this.revision = remoteRevision;
        this.baseDeck = structuredClone(remoteDeck);
        clearRecovery();
        return { ok: true, kind: 'noop', needsSave: false };
      }
      const changedIds = changedSlideIds(this.deck, remoteDeck);
      this.deck = structuredClone(remoteDeck);
      this.baseDeck = structuredClone(remoteDeck);
      this.revision = remoteRevision;
      this.conflictRevision = null;
      this.conflicts = null;
      this.error = null;
      clearRecovery();
      this.setStatus('saved');
      this.emit('replace', { source: 'remote', merged: false, changedIds });
      this.emit('sync', { kind: 'updated' });
      return { ok: true, kind: 'updated', needsSave: false };
    }

    const result = mergeDecks(this.baseDeck, this.deck, remoteDeck);
    if (!result.ok) {
      this.conflictRevision = remoteRevision;
      this.conflicts = result.conflicts;
      this.error = new ApiError(
        'The deck changed elsewhere. Reload before saving again; export your edits first.',
        409,
        { revision: remoteRevision, conflicts: result.conflicts },
      );
      this.setStatus('conflict');
      return { ok: false, kind: 'conflict', conflicts: result.conflicts };
    }

    const changedIds = changedSlideIds(this.deck, result.deck);
    this.deck = result.deck;
    this.baseDeck = structuredClone(remoteDeck);
    this.revision = remoteRevision;
    this.conflictRevision = null;
    this.conflicts = null;
    this.error = null;

    if (!result.changedFromRemote) {
      this.savedVersion = this.version;
      this.retryDelay = 0;
      this.silentRetryDone = false;
      clearRecovery();
      this.setStatus('saved');
      this.emit('replace', { source: 'merge', merged: true, changedIds });
      this.emit('sync', { kind: 'merged', saved: true });
      return { ok: true, kind: 'merged', needsSave: false };
    }

    this.writeRecovery();
    if (this.status === 'conflict') this.setStatus('pending');
    this.emit('replace', { source: 'merge', merged: true, changedIds });
    this.emit('sync', { kind: 'merged', saved: false });
    return { ok: true, kind: 'merged', needsSave: true };
  }

  // --- persistence ------------------------------------------------------------

  touch() {
    this.version++;
    this.writeRecovery();
    if (this.status !== 'conflict') this.setStatus(this.inFlight ? 'saving' : 'pending');
    this.schedule(SAVE_DELAY);
  }

  writeRecovery() {
    const payload = {
      deck: this.deck,
      baseDeck: this.baseDeck,
      revision: this.revision,
      at: Date.now(),
      token: randomId(),
    };
    try {
      localStorage.setItem(recoveryKey, JSON.stringify(payload));
    } catch {
      try {
        delete payload.baseDeck;
        localStorage.setItem(recoveryKey, JSON.stringify(payload));
      } catch { /* storage full or blocked: the server save still runs */ }
    }
  }

  schedule(delay) {
    clearTimeout(this.timer);
    if (this.status === 'conflict') return;
    this.timer = setTimeout(() => this.save(), delay);
  }

  get dirty() { return this.version !== this.savedVersion; }

  async save({ keepalive = false } = {}) {
    clearTimeout(this.timer);
    if (this.inFlight) return this.inFlight;
    if (!this.dirty || this.status === 'conflict') return;
    this.setStatus('saving');
    let scheduledRetry = false;
    this.inFlight = (async () => {
      try {
        for (let attempt = 0; attempt <= MAX_MERGE_RETRIES; attempt++) {
          const version = this.version;
          const sentDeck = JSON.parse(JSON.stringify(this.deck));
          const body = JSON.stringify({ deck: sentDeck, revision: this.revision });
          const useKeepalive = keepalive && new TextEncoder().encode(body).length <= 60 * 1024;
          try {
            const res = await api('/api/deck', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body,
              ...(useKeepalive ? { keepalive: true } : {}),
            });
            this.revision = res.revision;
            this.baseDeck = sentDeck;
            this.savedVersion = version;
            this.retryDelay = 0;
            this.silentRetryDone = false;
            this.error = null;
            this.conflictRevision = null;
            this.conflicts = null;
            if (!this.dirty) {
              clearRecovery();
              this.setStatus('saved');
            } else this.writeRecovery(); // the next save must use this new revision
            break;
          } catch (err) {
            this.error = err;
            if (err.status === 409) {
              const remoteDeck = err.body?.deck;
              const remoteRevision = err.body?.revision;
              if (remoteDeck && Array.isArray(remoteDeck.slides) && remoteRevision && attempt < MAX_MERGE_RETRIES) {
                const outcome = this.applyRemote(remoteDeck, remoteRevision);
                if (outcome.ok) {
                  if (!outcome.needsSave) break;
                  continue; // immediately retry PUT with the merged deck & new revision
                }
                break; // true conflict already recorded by applyRemote
              }
              this.conflictRevision = remoteRevision || null;
              this.setStatus('conflict');
              break;
            }
            if (err.status === 0 && !this.silentRetryDone) {
              // Brief server restart gap: wait one short silent retry before showing red Not saved.
              this.silentRetryDone = true;
              scheduledRetry = true;
              this.schedule(this.silentRetryMs);
              break;
            }
            this.setStatus('error');
            // Network trouble retries on its own; a rejected deck waits for an edit or Retry.
            if (err.status === 0 || err.status >= 500) {
              this.retryDelay = Math.min(30000, (this.retryDelay || 1000) * 2);
              scheduledRetry = true;
              this.schedule(this.retryDelay);
            }
            break;
          }
        }
      } finally {
        this.inFlight = null;
      }
      if (!scheduledRetry && this.dirty && (this.status === 'saved' || this.status === 'saving')) {
        this.setStatus('saving');
        return this.save();
      }
    })();
    return this.inFlight;
  }

  // Wait until everything is on disk. Throws if it can't get there.
  async flush() {
    if (this.status === 'conflict') throw this.error || new ApiError('The deck changed elsewhere.', 409);
    if (this.status === 'error') this.setStatus('pending');
    for (let i = 0; i < 5 && (this.dirty || this.inFlight); i++) {
      await (this.inFlight || this.save());
      if (this.status === 'error' || this.status === 'conflict') throw this.error;
    }
    if (this.dirty || this.inFlight) throw new ApiError('Edits are still being saved. Please try presenting again.', 0);
  }

  retry() {
    this.silentRetryDone = false;
    if (this.status === 'error') this.setStatus('pending');
    return this.save();
  }

  // Conflict: keep my version and write it over the newer one on disk.
  async overwrite() {
    if (this.conflictRevision) this.revision = this.conflictRevision;
    else this.revision = (await api('/api/deck')).revision;
    this.conflictRevision = null;
    this.conflicts = null;
    this.silentRetryDone = false;
    this.setStatus('pending');
    if (!this.dirty) this.version++;
    return this.save();
  }

  setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    this.emit('status');
  }

  emit(type, detail = {}) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}
