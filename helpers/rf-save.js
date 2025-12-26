// helpers/rf-save.js
// Relic Foundry — Save/Load (localStorage)
//
// Design goals:
// - No hard coupling to module internals.
// - Registry-based adapters + optional autodiscovery (toSave/fromSave).
// - Safe defaults for common RF containers (state/settings/inventory/loadout/etc).
//
// IMPORTANT INVARIANT (safety guard):
// - If a save already exists in localStorage, this tab will NOT overwrite it
//   until it has successfully loaded at least once this session.
//   (Prevents a "fresh boot" tab from clobbering an existing save.)
//
// Expected usage:
//   RF.someModule = { saveKey?, toSave(), fromSave(data) }
//   OR
//   RF.save.register('orbs', () => RF.orbs.toSave(), (d) => RF.orbs.fromSave(d))

(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const d = global.document;

  // Toggleable debug logging
  // Set RF.DEBUG_SAVE = true in dev if you want logs.
  RFNS.DEBUG_SAVE = RFNS.DEBUG_SAVE || false;

  // ----------------------------------------
  // Config
  // ----------------------------------------
  const SAVE_KEY = 'relic_foundry_save';
  const SAVE_VERSION = 1;

  // Autosave defaults
  const DEFAULT_AUTOSAVE_MS = 15000; // 15s
  const MIN_AUTOSAVE_MS = 3000;

  function logDebug(...args) {
    if (!RFNS.DEBUG_SAVE) return;
    try {
      console.log('[RF.save]', ...args);
    } catch (_) {}
  }

  // ----------------------------------------
  // Utilities
  // ----------------------------------------
  function safeNow() {
    return Date.now ? Date.now() : new Date().getTime();
  }

  function safeJSONParse(raw) {
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function safeJSONStringify(obj) {
    try {
      return JSON.stringify(obj);
    } catch (_) {
      return '';
    }
  }

  function deepClone(v) {
    if (v == null) return v;
    // JSON-safe cloning (keeps saves compact/stable)
    const s = safeJSONStringify(v);
    return s ? safeJSONParse(s) : null;
  }

  function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  function canUseStorage() {
    try {
      const k = '__rf_save_test__';
      global.localStorage.setItem(k, '1');
      global.localStorage.removeItem(k);
      return true;
    } catch (_) {
      return false;
    }
  }

  const STORAGE_OK = canUseStorage();

  function loadRaw() {
    if (!STORAGE_OK) return null;
    try {
      const raw = global.localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return safeJSONParse(raw) || null;
    } catch (_) {
      return null;
    }
  }

  // ----------------------------------------
  // Adapter registry
  // ----------------------------------------
  const adapterMap = new Map();

  function register(key, getFn, setFn, opts) {
    if (!key || typeof key !== 'string') return false;

    const adapter = {
      key,
      get: typeof getFn === 'function' ? getFn : null,
      set: typeof setFn === 'function' ? setFn : null,
      priority: opts && Number.isFinite(opts.priority) ? opts.priority : 0,
      optional: !!(opts && opts.optional)
    };

    adapterMap.set(key, adapter);
    logDebug('registered adapter:', key);
    return true;
  }

  // Used for auto-registration only — avoids churn on repeated calls.
  function registerOnce(key, getFn, setFn, opts) {
    if (!key || typeof key !== 'string') return false;
    if (adapterMap.has(key)) return true;
    return register(key, getFn, setFn, opts);
  }

  function unregister(key) {
    if (!key) return false;
    const ok = adapterMap.delete(key);
    if (ok) logDebug('unregistered adapter:', key);
    return ok;
  }

  function listAdapters() {
    // Explicitly-registered adapters (including auto-registered containers)
    return Array.from(adapterMap.values())
      .sort((a, b) => (b.priority || 0) - (a.priority || 0))
      .map((a) => a.key);
  }

  // ----------------------------------------
  // Auto-discovery of contributors (RFNS modules with toSave/fromSave)
  // ----------------------------------------
  let adaptersDiscovered = false;

  function discoverContributors(opts) {
    const force = !!(opts && opts.force);
    if (adaptersDiscovered && !force) return [];
    adaptersDiscovered = true;

    const out = [];

    try {
      Object.keys(RFNS).forEach((prop) => {
        const v = RFNS[prop];
        if (!v || typeof v !== 'object') return;

        const hasTo = typeof v.toSave === 'function';
        const hasFrom = typeof v.fromSave === 'function';
        if (!hasTo || !hasFrom) return;

        const k =
          typeof v.saveKey === 'string' && v.saveKey.trim()
            ? v.saveKey.trim()
            : prop;

        out.push({
          key: k,
          get: () => v.toSave(),
          set: (data) => v.fromSave(data),
          priority: 0,
          optional: true,
          _discovered: true
        });
      });
    } catch (_) {}

    logDebug('discoverContributors found:', out.map((o) => o.key));
    return out;
  }

  // ----------------------------------------
  // Optional auto-registration for common containers
  // ----------------------------------------
  function autoRegisterCommonContainers() {
    // Safe "best guess" containers.
    // We only shallow-merge on load to avoid blowing away live references.

    if (isPlainObject(RFNS.state)) {
      registerOnce(
        'state',
        () => RFNS.state,
        (data) => {
          if (isPlainObject(data)) Object.assign(RFNS.state, data);
        },
        { priority: 5, optional: true }
      );
    }

    if (isPlainObject(RFNS.settings)) {
      registerOnce(
        'settings',
        () => RFNS.settings,
        (data) => {
          if (isPlainObject(data)) Object.assign(RFNS.settings, data);
        },
        { priority: 4, optional: true }
      );
    }

    if (isPlainObject(RFNS.inventory)) {
      registerOnce(
        'inventory',
        () => RFNS.inventory,
        (data) => {
          if (isPlainObject(data)) Object.assign(RFNS.inventory, data);
        },
        { priority: 3, optional: true }
      );
    }

    if (isPlainObject(RFNS.loadout)) {
      registerOnce(
        'loadout',
        () => RFNS.loadout,
        (data) => {
          if (isPlainObject(data)) Object.assign(RFNS.loadout, data);
        },
        { priority: 3, optional: true }
      );
    }

    if (isPlainObject(RFNS.skillEffects)) {
      registerOnce(
        'skillEffects',
        () => RFNS.skillEffects,
        (data) => {
          if (isPlainObject(data)) {
            if (!isPlainObject(RFNS.skillEffects)) RFNS.skillEffects = {};
            Object.assign(RFNS.skillEffects, data);
          }
        },
        { priority: 1, optional: true }
      );
    }
  }

  function getAllAdaptersForSave() {
    // Catch late-initialized containers
    autoRegisterCommonContainers();

    const explicit = Array.from(adapterMap.values());
    const discovered = discoverContributors() || [];

    const seen = new Set(explicit.map((a) => a.key));
    discovered.forEach((a) => {
      if (!seen.has(a.key)) explicit.push(a);
    });

    return explicit.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  }

  autoRegisterCommonContainers();

  // ----------------------------------------
  // Build / apply save payload
  // ----------------------------------------
  function buildPayload() {
    const adapters = getAllAdaptersForSave();
    const payload = {};

    adapters.forEach((a) => {
      if (!a.get) return;
      try {
        const v = a.get();
        if (typeof v === 'undefined') return;
        payload[a.key] = deepClone(v);
      } catch (e) {
        logDebug('adapter get failed:', a.key, e);
      }
    });

    logDebug('buildPayload keys:', Object.keys(payload));
    return payload;
  }

  function applyPayload(payload) {
    if (!isPlainObject(payload)) return;

    const adapters = getAllAdaptersForSave();
    const adapterByKey = new Map(adapters.map((a) => [a.key, a]));

    Object.keys(payload).forEach((k) => {
      const a = adapterByKey.get(k);
      if (!a || !a.set) return;

      try {
        a.set(payload[k]);
      } catch (e) {
        logDebug('adapter set failed:', k, e);
      }
    });
  }

  // ----------------------------------------
  // Versioning / migration
  // ----------------------------------------
  function migrateSaveObject(saveObj) {
    if (!saveObj || typeof saveObj !== 'object') return null;

    const v = Number(saveObj.version || 0);

    // v1 is current
    if (v === SAVE_VERSION) return saveObj;

    // Older but compatible: preserve data, bump version
    if (v > 0 && v < SAVE_VERSION) {
      return {
        version: SAVE_VERSION,
        ts: saveObj.ts || safeNow(),
        meta: saveObj.meta || {},
        data: saveObj.data || {}
      };
    }

    // Unknown future version: do not clobber live state
    if (v > SAVE_VERSION) {
      logDebug('save is from newer version; skipping migrate.');
      return null;
    }

    // No version: legacy wrap (only if it looks like our shape)
    if (!v && isPlainObject(saveObj.data)) {
      return {
        version: SAVE_VERSION,
        ts: saveObj.ts || safeNow(),
        meta: saveObj.meta || {},
        data: saveObj.data
      };
    }

    return null;
  }

  // ----------------------------------------
  // Public API internals
  // ----------------------------------------
  let autosaveTimer = null;
  let lastSaveMeta = null;
  let saving = false;
  let loading = false;
  let hasLoadedThisSession = false;

  function getLastSaveMeta() {
    return lastSaveMeta ? Object.assign({}, lastSaveMeta) : null;
  }

  function saveNow(reason) {
    if (!STORAGE_OK) return false;
    if (saving) return false;

    saving = true;

    try {
      const payload = buildPayload();

      // Don’t clobber an existing save with an empty payload
      if (!payload || (isPlainObject(payload) && Object.keys(payload).length === 0)) {
        saving = false;
        return false;
      }

      // Do NOT overwrite an existing save until this tab has loaded it once
      const existing = loadRaw();
      if (existing && !hasLoadedThisSession) {
        saving = false;
        return false;
      }

      const allAdaptersUsed = getAllAdaptersForSave().map((a) => a.key);

      const saveObj = {
        version: SAVE_VERSION,
        ts: safeNow(),
        meta: {
          reason: reason || 'manual',
          // Keep the old field for compatibility with your debugging,
          // but make it accurate and add explicit list too.
          adapters: allAdaptersUsed,
          explicitAdapters: listAdapters()
        },
        data: payload
      };

      const raw = safeJSONStringify(saveObj);
      if (!raw) {
        saving = false;
        return false;
      }

      global.localStorage.setItem(SAVE_KEY, raw);

      lastSaveMeta = {
        ts: saveObj.ts,
        version: saveObj.version,
        reason: saveObj.meta.reason
      };

      try {
        const ev = new CustomEvent('rf:save', { detail: getLastSaveMeta() });
        global.dispatchEvent(ev);
      } catch (_) {}

      logDebug('saved', lastSaveMeta);
      saving = false;
      return true;
    } catch (e) {
      logDebug('saveNow failed', e);
      saving = false;
      return false;
    }
  }

  function loadNow(opts) {
    if (!STORAGE_OK) return null;
    if (loading) return null;

    loading = true;

    const options = opts || {};
    const silent = !!options.silent;

    try {
      const raw = global.localStorage.getItem(SAVE_KEY);
      if (!raw) {
        loading = false;
        return null;
      }

      const parsed = safeJSONParse(raw);
      if (!parsed) {
        if (!silent) logDebug('save parse failed (corrupt?)');
        loading = false;
        return null;
      }

      const migrated = migrateSaveObject(parsed);
      if (!migrated) {
        loading = false;
        return null;
      }

      applyPayload(migrated.data);

      hasLoadedThisSession = true;

      lastSaveMeta = {
        ts: migrated.ts || safeNow(),
        version: migrated.version,
        reason: (migrated.meta && migrated.meta.reason) || 'load'
      };

      try {
        const ev = new CustomEvent('rf:load', { detail: getLastSaveMeta() });
        global.dispatchEvent(ev);
      } catch (_) {}

      if (!silent) logDebug('loaded', lastSaveMeta);

      loading = false;
      return deepClone(migrated);
    } catch (e) {
      if (!silent) logDebug('loadNow failed', e);
      loading = false;
      return null;
    }
  }

  function clearSave(opts) {
    if (!STORAGE_OK) return false;

    const options = opts || {};
    const hard = !!options.hard;

    try {
      global.localStorage.removeItem(SAVE_KEY);
      lastSaveMeta = null;

      // OPTIONAL HARD RUNTIME RESET
      if (hard) {
        if (RFNS.loadout && typeof RFNS.loadout === 'object') {
          RFNS.loadout.weapon = null;
          RFNS.loadout.armor = null;
          RFNS.loadout.trinket1 = null;
          RFNS.loadout.trinket2 = null;
          RFNS.loadout.meta = null;
        }

        if (RFNS.metashop && typeof RFNS.metashop.setState === 'function') {
          RFNS.metashop.setState({ shards: 0, upgrades: {} });
        }

        if ('currentItem' in RFNS) RFNS.currentItem = null;
        if (Array.isArray(RFNS.items)) RFNS.items.length = 0;
        if (Array.isArray(RFNS.stash)) RFNS.stash.length = 0;

        if (RFNS.metaState && typeof RFNS.metaState === 'object') {
          RFNS.metaState.total = 0;
          RFNS.metaState.keptRelic = null;
        }

        if (RFNS.duelStats && typeof RFNS.duelStats === 'object') {
          RFNS.duelStats.totalDuels = 0;
          RFNS.duelStats.wins = 0;
          RFNS.duelStats.losses = 0;
          RFNS.duelStats.draws = 0;
          RFNS.duelStats.standoffs = 0;
          RFNS.duelStats.bestDepthWin = 0;
          RFNS.duelStats.totalEchoFromDuels = 0;
        }
      }

      try {
        const ev = new CustomEvent('rf:clearSave', { detail: { hard } });
        global.dispatchEvent(ev);
      } catch (_) {}

      return true;
    } catch (_) {
      return false;
    }
  }

  function clearSaveHard() {
    return clearSave({ hard: true });
  }

  function hasSave() {
    if (!STORAGE_OK) return false;
    const rawObj = loadRaw();
    if (!rawObj || !isPlainObject(rawObj)) return false;
    const data = rawObj.data;
    return isPlainObject(data) && Object.keys(data).length > 0;
  }

  function hasPlayableSave() {
    if (!STORAGE_OK) return false;
    const rawObj = loadRaw();
    if (!rawObj || !isPlainObject(rawObj)) return false;

    const data = rawObj.data;
    if (!isPlainObject(data)) return false;

    // Project-specific optional adapter check
    const core = data.gameCore;
    if (core && isPlainObject(core)) {
      const stash = core.stash || core.items || [];
      const duel = core.duelStats || {};
      const rolls = core.rollsLeft;

      const hasProgress =
        (Array.isArray(stash) && stash.length > 0) ||
        core.currentItem != null ||
        (duel && (duel.totalDuels || 0) > 0) ||
        (typeof rolls === 'number' && rolls !== 0);

      if (hasProgress) return true;
    }

    // Fallback generic: at least one non-empty module
    return Object.keys(data).some((k) => {
      const v = data[k];
      if (Array.isArray(v)) return v.length > 0;
      if (isPlainObject(v)) return Object.keys(v).length > 0;
      return false;
    });
  }

  function exportSave(pretty) {
    if (!STORAGE_OK) return '';
    const raw = global.localStorage.getItem(SAVE_KEY) || '';
    if (!raw) return '';
    if (!pretty) return raw;

    const parsed = safeJSONParse(raw);
    return parsed ? JSON.stringify(parsed, null, 2) : raw;
  }

  function importSave(json, opts) {
    if (!STORAGE_OK) return false;
    if (!json || typeof json !== 'string') return false;

    const parsed = safeJSONParse(json);
    if (!parsed) return false;

    const migrated = migrateSaveObject(parsed) || parsed;
    const raw = safeJSONStringify(migrated);
    if (!raw) return false;

    try {
      global.localStorage.setItem(SAVE_KEY, raw);

      const options = opts || {};
      if (options.autoLoad !== false) {
        loadNow({ silent: true });
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function startAutoSave(ms) {
    const interval = Math.max(
      MIN_AUTOSAVE_MS,
      Number.isFinite(ms) ? ms : DEFAULT_AUTOSAVE_MS
    );

    stopAutoSave();
    autosaveTimer = global.setInterval(() => {
      saveNow('auto');
    }, interval);

    logDebug('autosave started', interval);
    return interval;
  }

  function stopAutoSave() {
    if (!autosaveTimer) return false;
    try {
      global.clearInterval(autosaveTimer);
    } catch (_) {}
    autosaveTimer = null;
    logDebug('autosave stopped');
    return true;
  }

  // Best-effort save on page hide/unload
  function bindLifecycleSaves() {
    try {
      global.addEventListener('beforeunload', () => {
        saveNow('beforeunload');
      });
    } catch (_) {}

    // iOS/PWA friendliness
    try {
      global.addEventListener('visibilitychange', () => {
        if (d && d.visibilityState === 'hidden') {
          saveNow('visibility-hidden');
        }
      });
    } catch (_) {}
  }

  bindLifecycleSaves();

  // ----------------------------------------
  // Expose API
  // ----------------------------------------
  RFNS.save = {
    KEY: SAVE_KEY,
    VERSION: SAVE_VERSION,

    register,
    unregister,
    listAdapters,

    saveNow,
    loadNow,
    clearSave,
    clearSaveHard,
    hasSave,
    hasPlayableSave,

    exportSave,
    importSave,

    startAutoSave,
    stopAutoSave,

    getLastSaveMeta,

    // Status flags (useful for debugging)
    isSaving: () => saving,
    isLoading: () => loading,
    storageOK: () => STORAGE_OK,

    // Debug escape hatch (optional): allow rediscovery if needed
    _debug: {
      rediscover: () => discoverContributors({ force: true })
    }
  };
})(window);
