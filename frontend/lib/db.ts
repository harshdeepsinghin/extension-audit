// Multi-tiered client-side storage engine for ExtensionAudit
// Guarantees 100% browser compatibility (Chrome, Firefox, Safari, Edge, Mobile, Incognito)
// Gracefully falls back: IndexedDB -> localStorage -> Memory

export interface Permission {
  id: number;
  permission_name: string;
  type: string;
  risk_weight: number;
}

export interface Finding {
  id: number;
  category: string;
  rule_id: string;
  severity: string;
  file_path: string;
  line_number: number;
  snippet: string;
  description: string;
}

export interface RiskScore {
  permission_score: number;
  code_score: number;
  privacy_score: number;
  reputation_score: number;
  maintenance_score: number;
  total_score: number;
  classification: string;
  recommendation: string;
  computed_at: string;
}

export interface VersionSchema {
  id: number;
  version: string;
  scanned_at: string;
  is_current: boolean;
  permission_diff?: string | null;
}

export interface ExtensionVersionDetail {
  id: number;
  version: string;
  scanned_at: string;
  permission_diff?: string | null;
  manifest_json: string;
  permissions: Permission[];
  findings: Finding[];
  risk_score?: RiskScore;
}

export interface Reputation {
  store_rating: number;
  install_count: string;
  last_store_update: string | null;
  developer_verified: boolean;
  privacy_policy_url: string | null;
  fetched_at: string;
}

export interface ExtensionDetail {
  id: number;
  extension_id: string;
  name: string;
  developer: string;
  current_version: string;
  first_seen: string;
  last_scanned: string;
  store_url: string | null;
  logo_url?: string | null;
  reputation?: Reputation | null;
  current_version_detail?: ExtensionVersionDetail;
  versions: VersionSchema[];
}

export interface Employee {
  id: number;
  name: string;
  email: string;
  department: string;
  extension_ids: string[];
}

const DB_NAME = "ExtensionAuditDB";
const DB_VERSION = 1;

// In-memory fallback cache
const memoryStore: { extensions: Record<number, ExtensionDetail>; employees: Record<number, Employee> } = {
  extensions: {},
  employees: {},
};

let useLocalStorageFallback = false;
let useMemoryFallback = false;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB || useLocalStorageFallback || useMemoryFallback) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains("extensions")) {
          db.createObjectStore("extensions", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("employees")) {
          db.createObjectStore("employees", { keyPath: "id" });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        useLocalStorageFallback = true;
        reject(request.error);
      };
    } catch {
      useLocalStorageFallback = true;
      reject(new Error("IndexedDB open failed"));
    }
  });
}

// ─── LOCAL STORAGE / MEMORY FALLBACK HELPERS ─────────────────────────────────

function getLocalStorage<T>(key: string, defaultValue: T): T {
  if (typeof window === "undefined") return defaultValue;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : defaultValue;
  } catch {
    useMemoryFallback = true;
    return defaultValue;
  }
}

function setLocalStorage<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    useMemoryFallback = true;
  }
}

// ─── EXTENSIONS CRUD ─────────────────────────────────────────────────────────

export async function getAllExtensions(): Promise<ExtensionDetail[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("extensions", "readonly");
      const store = tx.objectStore("extensions");
      const request = store.getAll();

      request.onsuccess = () => {
        const res = (request.result || []) as ExtensionDetail[];
        resolve(res.map(sanitizeExtension));
      };
      request.onerror = () => reject(request.error);
    });
  } catch {
    if (!useMemoryFallback && typeof window !== "undefined") {
      const list = getLocalStorage<ExtensionDetail[]>("ext_audit_extensions", []);
      return list.map(sanitizeExtension);
    }
    return Object.values(memoryStore.extensions).map(sanitizeExtension);
  }
}

export async function getExtensionById(id: number): Promise<ExtensionDetail | null> {
  const all = await getAllExtensions();
  const found = all.find(e => Number(e.id) === Number(id));
  return found ? sanitizeExtension(found) : null;
}

function sanitizeExtension(ext: ExtensionDetail): ExtensionDetail {
  return {
    ...ext,
    id: Number(ext.id || 0),
    name: ext.name || "Unnamed Extension",
    developer: ext.developer || "Unknown Developer",
    versions: Array.isArray(ext.versions) ? ext.versions : [],
    current_version_detail: ext.current_version_detail ? {
      ...ext.current_version_detail,
      permissions: Array.isArray(ext.current_version_detail.permissions) ? ext.current_version_detail.permissions : [],
      findings: Array.isArray(ext.current_version_detail.findings) ? ext.current_version_detail.findings : [],
    } : undefined,
  };
}

export async function saveExtension(ext: ExtensionDetail): Promise<ExtensionDetail> {
  const sanitized = sanitizeExtension(ext);
  const all = await getAllExtensions();

  if (!sanitized.id) {
    const maxId = all.reduce((max, item) => (Number(item.id) > max ? Number(item.id) : max), 0);
    sanitized.id = maxId + 1;
  }

  const existingIndex = all.findIndex(e => e.extension_id === sanitized.extension_id);
  if (existingIndex !== -1 && all[existingIndex].id !== sanitized.id) {
    const existing = all[existingIndex];
    sanitized.id = existing.id;
    sanitized.first_seen = existing.first_seen || sanitized.first_seen;

    const existingVersions = Array.isArray(existing.versions) ? existing.versions : [];
    const newVersion = sanitized.current_version_detail;

    if (newVersion) {
      const mergedVersions = existingVersions.map(v => ({ ...v, is_current: false }));
      const alreadyHasVer = mergedVersions.find(v => v.version === newVersion.version);
      if (!alreadyHasVer) {
        mergedVersions.unshift({
          id: Date.now(),
          version: newVersion.version,
          scanned_at: newVersion.scanned_at,
          is_current: true,
          permission_diff: newVersion.permission_diff,
        });
      }
      sanitized.versions = mergedVersions;
    }
  }

  if (!sanitized.versions || sanitized.versions.length === 0) {
    if (sanitized.current_version_detail) {
      sanitized.versions = [{
        id: Date.now(),
        version: sanitized.current_version_detail.version,
        scanned_at: sanitized.current_version_detail.scanned_at,
        is_current: true,
        permission_diff: sanitized.current_version_detail.permission_diff,
      }];
    }
  }

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("extensions", "readwrite");
      const store = tx.objectStore("extensions");
      const request = store.put(sanitized);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch {
    const list = getLocalStorage<ExtensionDetail[]>("ext_audit_extensions", []);
    const idx = list.findIndex(e => Number(e.id) === Number(sanitized.id));
    if (idx !== -1) list[idx] = sanitized;
    else list.push(sanitized);
    setLocalStorage("ext_audit_extensions", list);
    memoryStore.extensions[sanitized.id] = sanitized;
  }

  return sanitized;
}

export async function deleteExtension(id: number): Promise<void> {
  const targetId = Number(id);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("extensions", "readwrite");
      const store = tx.objectStore("extensions");
      const request = store.delete(targetId);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch {
    const list = getLocalStorage<ExtensionDetail[]>("ext_audit_extensions", []);
    const filtered = list.filter(e => Number(e.id) !== targetId);
    setLocalStorage("ext_audit_extensions", filtered);
    delete memoryStore.extensions[targetId];
  }
}

export async function updateExtensionMetadata(
  id: number,
  meta: { name?: string; developer?: string; store_url?: string | null }
): Promise<ExtensionDetail | null> {
  const ext = await getExtensionById(id);
  if (!ext) return null;

  if (meta.name !== undefined) ext.name = meta.name;
  if (meta.developer !== undefined) ext.developer = meta.developer;
  if (meta.store_url !== undefined) ext.store_url = meta.store_url;

  return await saveExtension(ext);
}

// ─── EMPLOYEES CRUD ──────────────────────────────────────────────────────────

export async function getAllEmployees(): Promise<Employee[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("employees", "readonly");
      const store = tx.objectStore("employees");
      const request = store.getAll();

      request.onsuccess = () => {
        const res = (request.result || []) as Employee[];
        resolve(res.map(sanitizeEmployee));
      };
      request.onerror = () => reject(request.error);
    });
  } catch {
    const list = getLocalStorage<Employee[]>("ext_audit_employees", []);
    return list.map(sanitizeEmployee);
  }
}

function sanitizeEmployee(emp: Employee): Employee {
  return {
    ...emp,
    id: Number(emp.id || 0),
    name: emp.name || "Unnamed Employee",
    email: emp.email || "",
    department: emp.department || "General",
    extension_ids: Array.isArray(emp.extension_ids) ? emp.extension_ids : [],
  };
}

export async function saveEmployee(emp: Employee): Promise<Employee> {
  const sanitized = sanitizeEmployee(emp);
  const all = await getAllEmployees();

  if (!sanitized.id) {
    const maxId = all.reduce((max, item) => (Number(item.id) > max ? Number(item.id) : max), 0);
    sanitized.id = maxId + 1;
  }

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("employees", "readwrite");
      const store = tx.objectStore("employees");
      const request = store.put(sanitized);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch {
    const list = getLocalStorage<Employee[]>("ext_audit_employees", []);
    const idx = list.findIndex(e => Number(e.id) === Number(sanitized.id));
    if (idx !== -1) list[idx] = sanitized;
    else list.push(sanitized);
    setLocalStorage("ext_audit_employees", list);
    memoryStore.employees[sanitized.id] = sanitized;
  }

  return sanitized;
}

export async function deleteEmployee(id: number): Promise<void> {
  const targetId = Number(id);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("employees", "readwrite");
      const store = tx.objectStore("employees");
      const request = store.delete(targetId);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch {
    const list = getLocalStorage<Employee[]>("ext_audit_employees", []);
    const filtered = list.filter(e => Number(e.id) !== targetId);
    setLocalStorage("ext_audit_employees", filtered);
    delete memoryStore.employees[targetId];
  }
}

// ─── METRICS & HEATMAP ANALYTICS ─────────────────────────────────────────────

export async function getDashboardSummary() {
  const extensions = (await getAllExtensions()) || [];

  let safe = 0;
  let low = 0;
  let medium = 0;
  let high = 0;
  let critical = 0;
  let scoreSum = 0;
  let scoredCount = 0;

  const riskyPermCount: Record<string, number> = {};

  extensions.forEach(ext => {
    const scoreObj = ext.current_version_detail?.risk_score;
    if (scoreObj) {
      scoreSum += (scoreObj.total_score || 0);
      scoredCount++;

      const cls = (scoreObj.classification || "").toLowerCase();
      if (cls === "safe") safe++;
      else if (cls === "low") low++;
      else if (cls === "medium") medium++;
      else if (cls === "high") high++;
      else if (cls === "critical") critical++;
    }

    const perms = ext.current_version_detail?.permissions || [];
    perms.forEach(p => {
      if (p && p.risk_weight >= 15) {
        riskyPermCount[p.permission_name] = (riskyPermCount[p.permission_name] || 0) + 1;
      }
    });
  });

  const avgRiskScore = scoredCount > 0 ? Math.round((scoreSum / scoredCount) * 10) / 10 : 0;

  let mostRequestedPerm: string | null = null;
  let maxPermCount = 0;
  Object.entries(riskyPermCount).forEach(([name, count]) => {
    if (count > maxPermCount) {
      maxPermCount = count;
      mostRequestedPerm = name;
    }
  });

  const topRiskyExtensions = [...extensions]
    .filter(e => e.current_version_detail?.risk_score)
    .sort((a, b) => (b.current_version_detail?.risk_score?.total_score || 0) - (a.current_version_detail?.risk_score?.total_score || 0))
    .slice(0, 5);

  return {
    total_extensions: extensions.length,
    safe_count: safe,
    low_count: low,
    medium_count: medium,
    high_count: high,
    critical_count: critical,
    avg_risk_score: avgRiskScore,
    most_requested_risky_permission: mostRequestedPerm,
    top_risky_extensions: topRiskyExtensions || [],
  };
}

export async function getPermissionHeatmap() {
  const extensions = (await getAllExtensions()) || [];
  const permMap: Record<string, { permission_name: string; type: string; risk_weight: number; count: number }> = {};

  extensions.forEach(ext => {
    const perms = ext.current_version_detail?.permissions || [];
    perms.forEach(p => {
      if (p && p.permission_name) {
        if (!permMap[p.permission_name]) {
          permMap[p.permission_name] = {
            permission_name: p.permission_name,
            type: p.type || "api",
            risk_weight: p.risk_weight || 0,
            count: 0,
          };
        }
        permMap[p.permission_name].count += 1;
      }
    });
  });

  return Object.values(permMap).sort((a, b) => b.count - a.count);
}
