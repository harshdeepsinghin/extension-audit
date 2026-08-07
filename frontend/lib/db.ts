// IndexedDB client-side storage engine for ExtensionAudit
// Ensures full privacy: data remains strictly inside the user's browser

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

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB is not supported in this environment"));
      return;
    }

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
    request.onerror = () => reject(request.error);
  });
}

// ─── EXTENSIONS CRUD ─────────────────────────────────────────────────────────

export async function getAllExtensions(): Promise<ExtensionDetail[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("extensions", "readonly");
    const store = tx.objectStore("extensions");
    const request = store.getAll();

    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

export async function getExtensionById(id: number): Promise<ExtensionDetail | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("extensions", "readonly");
    const store = tx.objectStore("extensions");
    const request = store.get(id);

    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

export async function saveExtension(ext: ExtensionDetail): Promise<ExtensionDetail> {
  const db = await openDB();
  const all = await getAllExtensions();

  // If numeric ID is missing or 0, generate new ID
  if (!ext.id) {
    const maxId = all.reduce((max, item) => (item.id > max ? item.id : max), 0);
    ext.id = maxId + 1;
  }

  // Check if extension with same extension_id exists to merge versions
  const existingIndex = all.findIndex(e => e.extension_id === ext.extension_id);
  if (existingIndex !== -1 && all[existingIndex].id !== ext.id) {
    const existing = all[existingIndex];
    ext.id = existing.id;
    ext.first_seen = existing.first_seen || ext.first_seen;

    // Merge versions history
    const existingVersions = existing.versions || [];
    const newVersion = ext.current_version_detail;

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
      ext.versions = mergedVersions;
    }
  }

  if (!ext.versions || ext.versions.length === 0) {
    if (ext.current_version_detail) {
      ext.versions = [{
        id: Date.now(),
        version: ext.current_version_detail.version,
        scanned_at: ext.current_version_detail.scanned_at,
        is_current: true,
        permission_diff: ext.current_version_detail.permission_diff,
      }];
    }
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction("extensions", "readwrite");
    const store = tx.objectStore("extensions");
    const request = store.put(ext);

    request.onsuccess = () => resolve(ext);
    request.onerror = () => reject(request.error);
  });
}

export async function deleteExtension(id: number): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("extensions", "readwrite");
    const store = tx.objectStore("extensions");
    const request = store.delete(id);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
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
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("employees", "readonly");
    const store = tx.objectStore("employees");
    const request = store.getAll();

    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

export async function saveEmployee(emp: Employee): Promise<Employee> {
  const db = await openDB();
  const all = await getAllEmployees();

  if (!emp.id) {
    const maxId = all.reduce((max, item) => (item.id > max ? item.id : max), 0);
    emp.id = maxId + 1;
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction("employees", "readwrite");
    const store = tx.objectStore("employees");
    const request = store.put(emp);

    request.onsuccess = () => resolve(emp);
    request.onerror = () => reject(request.error);
  });
}

export async function deleteEmployee(id: number): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("employees", "readwrite");
    const store = tx.objectStore("employees");
    const request = store.delete(id);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// ─── METRICS & HEATMAP ANALYTICS ─────────────────────────────────────────────

export async function getDashboardSummary() {
  const extensions = await getAllExtensions();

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
      scoreSum += scoreObj.total_score;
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
      if (p.risk_weight >= 15) {
        riskyPermCount[p.permission_name] = (riskyPermCount[p.permission_name] || 0) + 1;
      }
    });
  });

  const avgRiskScore = scoredCount > 0 ? Math.round((scoreSum / scoredCount) * 10) / 10 : 0;

  // Most requested risky permission
  let mostRequestedPerm: string | null = null;
  let maxPermCount = 0;
  Object.entries(riskyPermCount).forEach(([name, count]) => {
    if (count > maxPermCount) {
      maxPermCount = count;
      mostRequestedPerm = name;
    }
  });

  // Top risky extensions (limit 5)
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
    top_risky_extensions: topRiskyExtensions,
  };
}

export async function getPermissionHeatmap() {
  const extensions = await getAllExtensions();
  const permMap: Record<string, { permission_name: string; type: string; risk_weight: number; count: number }> = {};

  extensions.forEach(ext => {
    const perms = ext.current_version_detail?.permissions || [];
    perms.forEach(p => {
      if (!permMap[p.permission_name]) {
        permMap[p.permission_name] = {
          permission_name: p.permission_name,
          type: p.type,
          risk_weight: p.risk_weight,
          count: 0,
        };
      }
      permMap[p.permission_name].count += 1;
    });
  });

  return Object.values(permMap).sort((a, b) => b.count - a.count);
}
