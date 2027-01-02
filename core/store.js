const DB_NAME = "OpenSchoolDB";
const DB_VERSION = 1;
const STORES = ["progress", "observations", "settings"];
const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
const MAX_RECORDS_PER_STORE = 500;
const MAX_TRIALS_PER_LAB = 1000;
const MAX_TREE_DEPTH = 12;
const LAB_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const ENDPOINT_PROTOCOL_RE = /^https?:\/\//i;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const ALLOWED_SETTINGS_KEYS = new Set([
  "key",
  "audioEnabled",
  "parallaxEnabled",
  "theme",
  "aiEndpoint",
  "aiModel",
  "studentName",
  "apiKey"
]);

const memory = new Map();
let databasePromise = null;
let mutationQueue = Promise.resolve();

function clone(value) {
  if (value === undefined) return undefined;
  return typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("IndexedDB transaction failed"));
    transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction aborted"));
  });
}

function openDatabase() {
  if (databasePromise) return databasePromise;
  if (!globalThis.indexedDB) return Promise.resolve(null);
  const promise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("progress")) db.createObjectStore("progress", { keyPath: "labId" });
      if (!db.objectStoreNames.contains("observations")) db.createObjectStore("observations", { keyPath: "labId" });
      if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "key" });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        if (databasePromise === promise) databasePromise = null;
        try { db.close(); } catch { /* already closed */ }
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error("Could not open OpenSchoolDB"));
    request.onblocked = () => reject(new Error("OpenSchoolDB upgrade is blocked by another tab"));
  }).catch((error) => {
    if (databasePromise === promise) databasePromise = null;
    throw error;
  });
  databasePromise = promise;
  return databasePromise;
}

async function read(storeName, key) {
  const db = await openDatabase();
  if (!db) return clone(memory.get(`${storeName}:${key}`));
  const transaction = db.transaction(storeName, "readonly");
  return clone(await requestResult(transaction.objectStore(storeName).get(key)));
}

// Serialize same-page read/modify/write operations. IndexedDB readwrite transactions
// also serialize the read and write when another tab is writing the same store.
function serializeMutation(operation) {
  const run = mutationQueue.catch(() => {}).then(operation);
  mutationQueue = run.catch(() => {});
  return run;
}

function defaultProgress(labId) {
  return { labId, stagesCompleted: [false, false, false, false, false], lastOpened: null, vivaScore: null };
}

function defaultObservations(labId) {
  return { labId, trials: [], updatedAt: null };
}

function defaultSettings() {
  return { key: "preferences", audioEnabled: true, parallaxEnabled: true, theme: "light", aiEndpoint: "", aiModel: "" };
}

function updateRecord(storeName, key, createDefault, updater) {
  return serializeMutation(async () => {
    const db = await openDatabase();
    if (!db) {
      const memoryKey = `${storeName}:${key}`;
      const current = clone(memory.get(memoryKey)) || createDefault();
      const nextValue = updater(current);
      memory.set(memoryKey, clone(nextValue));
      return clone(nextValue);
    }
    return new Promise((resolve, reject) => {
      let nextValue;
      let settled = false;
      const transaction = db.transaction(storeName, "readwrite");
      const fail = (error) => {
        if (settled) return;
        settled = true;
        reject(error || new Error("IndexedDB update failed"));
      };
      transaction.oncomplete = () => {
        if (settled) return;
        settled = true;
        resolve(clone(nextValue));
      };
      transaction.onerror = () => fail(transaction.error);
      transaction.onabort = () => fail(transaction.error || new Error("IndexedDB update aborted"));
      const store = transaction.objectStore(storeName);
      const request = store.get(key);
      request.onsuccess = () => {
        try {
          const current = request.result || createDefault();
          nextValue = updater(current);
          store.put(clone(nextValue));
        } catch (error) {
          fail(error);
          try { transaction.abort(); } catch { /* already aborted */ }
        }
      };
      request.onerror = () => fail(request.error);
    });
  });
}

export async function getProgress(labId) {
  return (await read("progress", labId)) || defaultProgress(labId);
}

export async function saveProgress(labId, patch = {}) {
  const changes = clone(patch);
  return updateRecord("progress", labId, () => defaultProgress(labId), (current) => ({
    ...current,
    ...changes,
    labId,
    lastOpened: changes.lastOpened === undefined ? new Date().toISOString() : changes.lastOpened
  }));
}

export async function getObservations(labId) {
  return (await read("observations", labId)) || defaultObservations(labId);
}

export async function saveObservations(labId, trials) {
  if (!Array.isArray(trials)) throw new TypeError("Observations must be an array");
  const savedTrials = clone(trials);
  return updateRecord("observations", labId, () => defaultObservations(labId), (current) => ({
    ...current,
    labId,
    trials: savedTrials,
    updatedAt: new Date().toISOString()
  }));
}

export async function addObservation(labId, reading) {
  return updateRecord("observations", labId, () => defaultObservations(labId), (current) => {
    const trial = {
      id: reading.id || globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      ...clone(reading),
      loggedAt: reading.loggedAt || new Date().toISOString()
    };
    return {
      ...current,
      labId,
      trials: [...(current.trials || []), trial],
      updatedAt: new Date().toISOString()
    };
  });
}

export async function deleteObservation(labId, trialId) {
  return updateRecord("observations", labId, () => defaultObservations(labId), (current) => ({
    ...current,
    labId,
    trials: (current.trials || []).filter((trial) => trial.id !== trialId),
    updatedAt: new Date().toISOString()
  }));
}

export async function getSettings() {
  return (await read("settings", "preferences")) || defaultSettings();
}

export async function saveSettings(patch = {}) {
  const changes = clone(patch);
  return updateRecord("settings", "preferences", defaultSettings, (current) => ({
    ...current,
    ...changes,
    key: "preferences"
  }));
}

async function readExportSnapshot(db) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORES, "readonly");
    const values = {};
    transaction.oncomplete = () => resolve(values);
    transaction.onerror = () => reject(transaction.error || new Error("Could not export OpenSchoolDB"));
    transaction.onabort = () => reject(transaction.error || new Error("Export transaction aborted"));
    for (const storeName of STORES) {
      const request = transaction.objectStore(storeName).getAll();
      request.onsuccess = () => { values[storeName] = clone(request.result); };
      request.onerror = () => reject(request.error || new Error(`Could not read ${storeName}`));
    }
  });
}

export async function exportData() {
  await mutationQueue.catch(() => {});
  const db = await openDatabase();
  if (!db) {
    return {
      format: "openschool-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      progress: [...memory.entries()].filter(([key]) => key.startsWith("progress:")).map(([, value]) => clone(value)),
      observations: [...memory.entries()].filter(([key]) => key.startsWith("observations:")).map(([, value]) => clone(value)),
      settings: clone(memory.get("settings:preferences")) || defaultSettings()
    };
  }
  const snapshot = await readExportSnapshot(db);
  return {
    format: "openschool-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    progress: snapshot.progress || [],
    observations: snapshot.observations || [],
    settings: snapshot.settings?.[0] || defaultSettings()
  };
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function utf8ByteLength(text) {
  if (typeof TextEncoder === "function") return new TextEncoder().encode(text).byteLength;
  return text.length;
}

function assertSafeJsonTree(value, depth = 0, label = "backup") {
  if (depth > MAX_TREE_DEPTH) {
    throw new Error(`Invalid backup: nesting depth exceeds ${MAX_TREE_DEPTH} at ${label}`);
  }
  if (value === null || value === undefined) return;
  const t = typeof value;
  if (t === "boolean" || t === "string") return;
  if (t === "number") {
    if (!Number.isFinite(value)) throw new Error(`Invalid backup: non-finite number at ${label}`);
    return;
  }
  if (t !== "object") {
    throw new Error(`Invalid backup: unsupported value type (${t}) at ${label}`);
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertSafeJsonTree(value[i], depth + 1, `${label}[${i}]`);
    }
    return;
  }
  if (!isPlainObject(value)) {
    throw new Error(`Invalid backup: non-plain object at ${label}`);
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new Error(`Invalid backup: forbidden property "${key}" at ${label}`);
    }
    assertSafeJsonTree(value[key], depth + 1, `${label}.${key}`);
  }
}

function assertValidTimestamp(value, label) {
  if (value === undefined || value === null) return;
  if (typeof value !== "string" || value.length > 64) {
    throw new Error(`Invalid ${label}: expected timestamp string`);
  }
}

export function validateBackup(data, options = {}) {
  if (!isPlainObject(data) || data.format !== "openschool-backup" || data.version !== 1) {
    throw new Error("Invalid .openschool.json backup");
  }

  // Enforce raw file size ceiling when provided or via serialized JSON byte length
  if (Number.isFinite(options.byteSize) && options.byteSize > MAX_BACKUP_BYTES) {
    throw new Error(`Backup exceeds maximum allowed size (${MAX_BACKUP_BYTES / (1024 * 1024)} MB)`);
  }
  let serialized;
  try {
    serialized = JSON.stringify(data);
  } catch {
    throw new Error("Invalid backup: payload is not JSON-serializable");
  }
  if (typeof serialized !== "string" || utf8ByteLength(serialized) > MAX_BACKUP_BYTES) {
    throw new Error(`Backup exceeds maximum allowed size (${MAX_BACKUP_BYTES / (1024 * 1024)} MB)`);
  }

  assertSafeJsonTree(data, 0, "backup");
  assertValidTimestamp(data.exportedAt, "exportedAt");

  for (const key of ["progress", "observations"]) {
    if (!Array.isArray(data[key])) throw new Error(`Backup field ${key} must be an array`);
    if (data[key].length > MAX_RECORDS_PER_STORE) {
      throw new Error(`Backup field ${key} exceeds maximum of ${MAX_RECORDS_PER_STORE} records`);
    }
    for (let i = 0; i < data[key].length; i += 1) {
      const item = data[key][i];
      if (!isPlainObject(item) || typeof item.labId !== "string" || !LAB_ID_RE.test(item.labId)) {
        throw new Error(`Invalid ${key} record at index ${i}`);
      }
      if (key === "progress") {
        if (
          !Array.isArray(item.stagesCompleted)
          || item.stagesCompleted.length !== 5
          || !item.stagesCompleted.every((flag) => typeof flag === "boolean")
        ) {
          throw new Error(`Invalid progress.stagesCompleted for "${item.labId}"`);
        }
        if (item.vivaScore !== undefined && item.vivaScore !== null) {
          if (typeof item.vivaScore !== "number" || !Number.isFinite(item.vivaScore) || item.vivaScore < 0 || item.vivaScore > 100) {
            throw new Error(`Invalid progress.vivaScore for "${item.labId}"`);
          }
        }
        assertValidTimestamp(item.lastOpened, `progress.lastOpened for "${item.labId}"`);
      } else {
        if (!Array.isArray(item.trials) || item.trials.length > MAX_TRIALS_PER_LAB) {
          throw new Error(`Invalid observations.trials for "${item.labId}"`);
        }
        for (let j = 0; j < item.trials.length; j += 1) {
          const trial = item.trials[j];
          if (!isPlainObject(trial)) {
            throw new Error(`Invalid trial at index ${j} for "${item.labId}"`);
          }
          if (trial.id !== undefined && (typeof trial.id !== "string" || trial.id.length === 0 || trial.id.length > 128)) {
            throw new Error(`Invalid trial.id at index ${j} for "${item.labId}"`);
          }
          assertValidTimestamp(trial.loggedAt, `trial.loggedAt at index ${j} for "${item.labId}"`);
          if (trial.values !== undefined && !isPlainObject(trial.values)) {
            throw new Error(`Invalid trial.values at index ${j} for "${item.labId}"`);
          }
        }
        assertValidTimestamp(item.updatedAt, `observations.updatedAt for "${item.labId}"`);
      }
    }
  }

  if (data.settings !== undefined && data.settings !== null) {
    if (!isPlainObject(data.settings)) {
      throw new Error("Backup field settings must be a plain object");
    }
    for (const key of Object.getOwnPropertyNames(data.settings)) {
      if (!ALLOWED_SETTINGS_KEYS.has(key)) {
        throw new Error(`Invalid settings key "${key}"`);
      }
    }
    if (data.settings.key !== undefined && data.settings.key !== "preferences") {
      throw new Error("Invalid settings.key: expected \"preferences\"");
    }
    for (const boolKey of ["audioEnabled", "parallaxEnabled"]) {
      if (data.settings[boolKey] !== undefined && typeof data.settings[boolKey] !== "boolean") {
        throw new Error(`Invalid settings.${boolKey}: expected boolean`);
      }
    }
    if (data.settings.theme !== undefined && data.settings.theme !== "light" && data.settings.theme !== "dark") {
      throw new Error('Invalid settings.theme: expected "light" or "dark"');
    }
    if (data.settings.aiEndpoint !== undefined) {
      if (typeof data.settings.aiEndpoint !== "string" || data.settings.aiEndpoint.length > 512) {
        throw new Error("Invalid settings.aiEndpoint: expected string <= 512 chars");
      }
      if (data.settings.aiEndpoint !== "" && !ENDPOINT_PROTOCOL_RE.test(data.settings.aiEndpoint)) {
        throw new Error("Invalid settings.aiEndpoint: only http/https URLs are allowed");
      }
    }
    for (const strKey of ["aiModel", "studentName", "apiKey"]) {
      if (data.settings[strKey] !== undefined && (typeof data.settings[strKey] !== "string" || data.settings[strKey].length > 256)) {
        throw new Error(`Invalid settings.${strKey}: expected string <= 256 chars`);
      }
    }
  }
}

export async function importData(data, options = {}) {
  validateBackup(data, options);
  return serializeMutation(async () => {
    const db = await openDatabase();
    if (!db) {
      for (const item of data.progress) memory.set(`progress:${item.labId}`, clone(item));
      for (const item of data.observations) memory.set(`observations:${item.labId}`, clone(item));
      if (data.settings) memory.set("settings:preferences", { ...clone(data.settings), key: "preferences" });
      return { imported: data.progress.length + data.observations.length };
    }
    const transaction = db.transaction(STORES, "readwrite");
    for (const item of data.progress) transaction.objectStore("progress").put(clone(item));
    for (const item of data.observations) transaction.objectStore("observations").put(clone(item));
    if (data.settings) transaction.objectStore("settings").put({ ...clone(data.settings), key: "preferences" });
    await transactionDone(transaction);
    return { imported: data.progress.length + data.observations.length };
  });
}

export async function clearAllData() {
  return serializeMutation(async () => {
    const db = await openDatabase();
    if (!db) {
      memory.clear();
      return;
    }
    const transaction = db.transaction(STORES, "readwrite");
    for (const storeName of STORES) transaction.objectStore(storeName).clear();
    await transactionDone(transaction);
  });
}

export const storeInfo = { DB_NAME, DB_VERSION, STORES };
