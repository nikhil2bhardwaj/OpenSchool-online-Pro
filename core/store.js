const DB_NAME = "OpenSchoolDB";
const DB_VERSION = 1;
const STORES = ["progress", "observations", "settings"];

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
  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("progress")) db.createObjectStore("progress", { keyPath: "labId" });
      if (!db.objectStoreNames.contains("observations")) db.createObjectStore("observations", { keyPath: "labId" });
      if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "key" });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error("Could not open OpenSchoolDB"));
    request.onblocked = () => reject(new Error("OpenSchoolDB upgrade is blocked by another tab"));
  }).catch((error) => {
    databasePromise = null;
    throw error;
  });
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
  return { key: "preferences", audioEnabled: true, parallaxEnabled: true, aiEndpoint: "", aiModel: "" };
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

function validateBackup(data) {
  if (!data || data.format !== "openschool-backup" || data.version !== 1) {
    throw new Error("Invalid .openschool.json backup");
  }
  for (const key of ["progress", "observations"]) {
    if (!Array.isArray(data[key])) throw new Error(`Backup field ${key} must be an array`);
    for (const item of data[key]) {
      if (!item || typeof item.labId !== "string") throw new Error(`Invalid ${key} record`);
    }
  }
}

export async function importData(data) {
  validateBackup(data);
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
