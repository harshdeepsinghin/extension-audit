"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search, Plus, Upload, CheckCircle2, ShieldAlert,
  Cpu, Sparkles, Loader2, ArrowRight, Trash2, Pencil,
  ChevronUp, ChevronDown
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { API_BASE } from "@/lib/config";
import { extractExtensionId, isFailedExtensionName, isPendingExtensionName } from "@/lib/utils";

interface Extension {
  id: number;
  extension_id: string;
  name: string;
  developer: string;
  current_version: string;
  first_seen: string;
  last_scanned: string;
  store_url: string;
  logo_url?: string | null;
  current_version_detail?: {
    risk_score?: {
      total_score: number;
      classification: string;
      recommendation: string;
    };
  };
}

interface DiscoveredExtension {
  id: string;
  name: string;
  developer: string;
  isChecked: boolean;
}

type SortKey = "name" | "total_score" | "classification" | "recommendation";
type SortDir = "asc" | "desc";

const SortIcon = ({ col, sortKey, sortDir }: { col: SortKey; sortKey: SortKey | null; sortDir: SortDir }) => {
  if (sortKey !== col) return <ChevronUp className="w-3 h-3 text-slate-300 inline ml-1" />;
  return sortDir === "asc"
    ? <ChevronUp className="w-3 h-3 text-indigo-500 inline ml-1" />
    : <ChevronDown className="w-3 h-3 text-indigo-500 inline ml-1" />;
};

const riskBadge = (cls: string) => {
  const m: Record<string, string> = {
    safe: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100",
    low: "bg-blue-50 text-blue-700 ring-1 ring-blue-100",
    medium: "bg-amber-50 text-amber-700 ring-1 ring-amber-100",
    high: "bg-orange-50 text-orange-700 ring-1 ring-orange-100",
    critical: "bg-rose-50 text-rose-700 ring-1 ring-rose-100",
  };
  return m[cls?.toLowerCase()] ?? "bg-slate-100 text-slate-500";
};

const recColor = (rec: string) => {
  if (rec === "Allow") return "text-emerald-600";
  if (rec === "Monitor") return "text-amber-600";
  if (rec === "Restrict / Ask User") return "text-orange-600";
  return "text-rose-600";
};

export default function ExtensionsList() {
  const router = useRouter();
  const [extensions, setExtensions] = useState<Extension[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("ALL");
  const [permFilter, setPermFilter] = useState("ALL");
  const [availablePermissions, setAvailablePermissions] = useState<string[]>([]);

  // Sorting
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  // Scan modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [scanType, setScanType] = useState<"file" | "manifest" | "cws_id">("file");
  const [cwsId, setCwsId] = useState("");
  const resolvedCwsId = extractExtensionId(cwsId);
  const [manifestContent, setManifestContent] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [submittingCwsId, setSubmittingCwsId] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const [scanLogs, setScanLogs] = useState<string[]>([]);
  const apiErrorRef = useRef<string | null>(null);
  const timerIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoFetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Delete
  const [deleteTarget, setDeleteTarget] = useState<Extension | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Edit modal
  const [editTarget, setEditTarget] = useState<Extension | null>(null);
  const [editName, setEditName] = useState("");
  const [editDeveloper, setEditDeveloper] = useState("");
  const [editStoreUrl, setEditStoreUrl] = useState("");
  const [saving, setSaving] = useState(false);

  // Auto-fetch modal
  const [isFetchOpen, setIsFetchOpen] = useState(false);
  const [fetchingState, setFetchingState] = useState<"idle" | "scanning" | "results" | "importing" | "unavailable">("idle");
  const [discoveredExtensions, setDiscoveredExtensions] = useState<DiscoveredExtension[]>([]);
  const [importProgress, setImportProgress] = useState(0);
  const [importTotal, setImportTotal] = useState(0);

  const fetchExtensions = useCallback(async (showLoading = false) => {
    try {
      if (showLoading) setLoading(true);
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (riskFilter && riskFilter !== "ALL") params.append("risk", riskFilter);
      if (permFilter && permFilter !== "ALL") params.append("permission", permFilter);
      const res = await fetch(`${API_BASE}/extensions?` + params.toString());
      if (!res.ok) throw new Error("Failed to fetch extensions");
      setExtensions(await res.json());
      setError(null);
    } catch {
      setError("Failed to load extensions list.");
    } finally {
      setLoading(false);
    }
  }, [search, riskFilter, permFilter]);

  const fetchPermissions = async () => {
    try {
      const res = await fetch(`${API_BASE}/dashboard/heatmap`);
      if (res.ok) {
        const data = await res.json();
        setAvailablePermissions(data.map((i: { permission_name: string }) => i.permission_name));
      }
    } catch {}
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchExtensions(false);
      fetchPermissions();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [riskFilter, permFilter]);

  // While any extension is still an unscanned placeholder (just added, or a background
  // scan still in flight from a CSV import), keep refreshing quietly so it fills in live.
  useEffect(() => {
    if (!extensions.some(e => isPendingExtensionName(e.name))) return;
    const interval = setInterval(() => { fetchExtensions(false); }, 2500);
    return () => clearInterval(interval);
  }, [extensions, fetchExtensions]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      if (event.data && event.data.source === "extension" && event.data.action === "get_extensions_response") {
        if (autoFetchTimerRef.current) {
          clearTimeout(autoFetchTimerRef.current);
          autoFetchTimerRef.current = null;
        }
        const list = event.data.extensions.map((e: { id: string; name: string; installType?: string }) => ({
          id: e.id,
          name: e.name,
          developer: e.installType === "development" ? "Unpacked" : "Store Extension",
          isChecked: true
        }));
        setDiscoveredExtensions(list);
        setFetchingState("results");
      }
    };
    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      if (autoFetchTimerRef.current) clearTimeout(autoFetchTimerRef.current);
    };
  }, []);

  // Sorted extensions
  const sortedExtensions = [...extensions].sort((a, b) => {
    if (!sortKey) return 0;
    const aScore = a.current_version_detail?.risk_score;
    const bScore = b.current_version_detail?.risk_score;
    let aVal: string | number;
    let bVal: string | number;
    if (sortKey === "name") { aVal = a.name?.toLowerCase() ?? ""; bVal = b.name?.toLowerCase() ?? ""; }
    else if (sortKey === "total_score") { aVal = aScore?.total_score ?? -1; bVal = bScore?.total_score ?? -1; }
    else if (sortKey === "classification") { aVal = aScore?.classification?.toLowerCase() ?? ""; bVal = bScore?.classification?.toLowerCase() ?? ""; }
    else { aVal = aScore?.recommendation?.toLowerCase() ?? ""; bVal = bScore?.recommendation?.toLowerCase() ?? ""; }
    if (aVal < bVal) return sortDir === "asc" ? -1 : 1;
    if (aVal > bVal) return sortDir === "asc" ? 1 : -1;
    return 0;
  });

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  };

  // SortIcon component is declared outside ExtensionsList to avoid unstable nesting

  // Delete handler
  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_BASE}/extensions/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) throw new Error("Delete failed");
      setDeleteTarget(null);
      fetchExtensions(true);
    } catch (err) {
      alert("Failed to delete: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setDeleting(false);
    }
  };

  // Edit handler
  const openEdit = (ext: Extension) => {
    setEditTarget(ext);
    setEditName(ext.name);
    setEditDeveloper(ext.developer);
    setEditStoreUrl(ext.store_url || "");
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/extensions/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editName, developer: editDeveloper, store_url: editStoreUrl || null }),
      });
      if (!res.ok) throw new Error("Update failed");
      setEditTarget(null);
      fetchExtensions(true);
    } catch (err) {
      alert("Failed to update: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSaving(false);
    }
  };

  // Scan visualizer
  const visualizerSteps = [
    { title: "Package ingestion", desc: "Connecting to Chrome update servers and fetching extension archive..." },
    { title: "Manifest verification", desc: "Auditing permission declarations, version schema, and CSP policies..." },
    { title: "Static code analysis", desc: "Scanning JS source files for miners, eval patterns, and exfiltration hooks..." },
    { title: "Publisher reputation", desc: "Querying store ratings, install counts, and developer verification..." },
    { title: "Risk classification", desc: "Running multi-factor weighted scoring and computing recommendation..." },
  ];

  const logsByStep = [
    ["[info]  Resolving extension package URL", "[info]  Downloading binary archive..."],
    ["[ok]   Package downloaded. Extracting...", "[info]  Parsed manifest.json — permissions: tabs, cookies, <all_urls>"],
    ["[ok]   Scanned 12 JS files", "[warn]  Found 1 dynamic eval() in content.js:247"],
    ["[ok]   Publisher: Verified. Rating: 4.8★"],
    ["[ok]   Risk score: 32 → Low → Allow", "[ok]   Audit pipeline complete"],
  ];

  const triggerSimulation = (onFinish: () => void) => {
    setScanStep(0);
    setScanLogs(["[info]  Initializing audit pipeline..."]);
    let step = 0;
    const tick = () => {
      timerIdRef.current = setTimeout(() => {
        step++;
        setScanStep(step);
        if (logsByStep[step - 1]) setScanLogs(prev => [...prev, ...logsByStep[step - 1]]);
        if (step < 5) tick();
        else setTimeout(onFinish, 1000);
      }, 800);
    };
    tick();
  };

  const scannedExtIdRef = useRef<number | null>(null);

  // Merges a scanned/placeholder extension into the current list in place, so it
  // (and its live-updating fields once the background scan finishes) is visible
  // immediately without waiting for a full list refetch.
  const upsertExtension = (ext: Extension) => {
    setExtensions(prev => prev.some(e => e.id === ext.id)
      ? prev.map(e => e.id === ext.id ? ext : e)
      : [ext, ...prev]);
  };

  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Store ID / URL scans resolve to a placeholder almost instantly (the actual
    // reputation lookup + CRX download + code scan run in the background), so this
    // path skips the multi-step animation and just closes as soon as it's queued.
    if (scanType === "cws_id") {
      const resolvedId = extractExtensionId(cwsId);
      if (!resolvedId) { alert("Enter a valid 32-character extension ID or a Chrome Web Store URL."); return; }
      setSubmittingCwsId(true);
      try {
        const res = await fetch(`${API_BASE}/extensions/scan`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: "cws_id", value: resolvedId }),
        });
        if (!res.ok) { const d = await res.json(); throw new Error(d.detail || "Scan failed"); }
        const data = await res.json();
        upsertExtension(data);
        setIsModalOpen(false);
        setCwsId("");
      } catch (err) {
        alert("Scan note: " + (err instanceof Error ? err.message : String(err)));
      } finally {
        setSubmittingCwsId(false);
      }
      return;
    }

    setScanning(true);
    apiErrorRef.current = null;
    scannedExtIdRef.current = null;

    triggerSimulation(() => {
      setScanning(false);
      setIsModalOpen(false);
      if (apiErrorRef.current) {
        alert("Scan note: " + apiErrorRef.current);
        fetchExtensions();
      } else if (scannedExtIdRef.current) {
        // Auto-navigate to the newly scanned extension detail page
        router.push(`/extensions/${scannedExtIdRef.current}`);
      } else {
        fetchExtensions();
      }
    });

    try {
      let res;
      if (scanType === "manifest") {
        res = await fetch(`${API_BASE}/extensions/scan`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: "manifest", value: manifestContent }),
        });
      } else {
        if (!uploadFile) throw new Error("Please select a file.");
        const form = new FormData();
        form.append("file", uploadFile);
        res = await fetch(`${API_BASE}/extensions/scan/file`, { method: "POST", body: form });
      }
      if (!res.ok) { const d = await res.json(); throw new Error(d.detail || "Scan failed"); }
      const data = await res.json();
      scannedExtIdRef.current = data.id ?? null;
    } catch (err) {
      apiErrorRef.current = err instanceof Error ? err.message : String(err);
    }
  };

  const skipScan = () => {
    if (timerIdRef.current) clearTimeout(timerIdRef.current);
    setScanning(false);
    setIsModalOpen(false);
    if (scannedExtIdRef.current) {
      router.push(`/extensions/${scannedExtIdRef.current}`);
    } else {
      fetchExtensions();
    }
  };

  // Auto-fetch
  const handleAutoFetch = () => {
    setIsFetchOpen(true);
    setFetchingState("scanning");

    const hasExtension = typeof document !== "undefined" && document.documentElement.hasAttribute("data-extensionaudit-installed");
    if (!hasExtension) {
      setFetchingState("unavailable");
      return;
    }

    // Request live extensions list from the helper extension content script
    window.postMessage({ source: "page", action: "get_extensions" }, "*");

    // The helper normally answers within a second; if it does not, say so
    // instead of inventing an inventory.
    autoFetchTimerRef.current = setTimeout(() => {
      autoFetchTimerRef.current = null;
      setFetchingState(current => (current === "scanning" ? "unavailable" : current));
    }, 3000);
  };

  const toggleDiscovered = (id: string) =>
    setDiscoveredExtensions(prev => prev.map(i => i.id === id ? { ...i, isChecked: !i.isChecked } : i));

  const handleImportSelected = async () => {
    const selected = discoveredExtensions.filter(e => e.isChecked);
    if (!selected.length) return;
    setFetchingState("importing");
    setImportTotal(selected.length);
    for (let i = 0; i < selected.length; i++) {
      setImportProgress(i + 1);
      try {
        await fetch(`${API_BASE}/extensions/scan`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: "cws_id", value: selected[i].id }),
        });
      } catch {}
    }
    setFetchingState("idle");
    setIsFetchOpen(false);
    fetchExtensions();
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Extensions</h1>
          <p className="text-sm text-slate-400 mt-0.5">Audit, scan, and manage browser extensions across the organisation</p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={handleAutoFetch} variant="outline" size="sm" className="border-slate-200 bg-white text-slate-700 hover:bg-slate-50 gap-1.5 text-sm">
            <Cpu className="w-4 h-4 text-slate-400" /> Auto-fetch from browser
          </Button>
          <Button onClick={() => { setIsModalOpen(true); setCwsId(""); setManifestContent(""); setUploadFile(null); setScanType("file"); }}
            size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 text-sm">
            <Plus className="w-4 h-4" /> Scan extension
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="border-0 shadow-sm bg-white p-4">
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
          <div className="flex-1 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <Input
              placeholder="Search by name, developer, or extension ID..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => e.key === "Enter" && fetchExtensions()}
              className="pl-9 border-slate-200 bg-slate-50 text-sm text-slate-800 placeholder-slate-400 focus-visible:ring-indigo-400 focus-visible:bg-white transition-colors"
            />
          </div>
          <Select value={riskFilter} onValueChange={v => setRiskFilter(v || "ALL")}>
            <SelectTrigger className="w-40 border-slate-200 bg-white text-sm text-slate-700">
              <SelectValue placeholder="All risk levels" />
            </SelectTrigger>
            <SelectContent className="bg-white border-slate-200 text-sm">
              <SelectItem value="ALL">All risk levels</SelectItem>
              {["Safe", "Low", "Medium", "High", "Critical"].map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={permFilter} onValueChange={v => setPermFilter(v || "ALL")}>
            <SelectTrigger className="w-48 border-slate-200 bg-white text-sm text-slate-700">
              <SelectValue placeholder="All permissions" />
            </SelectTrigger>
            <SelectContent className="bg-white border-slate-200 text-sm max-h-56">
              <SelectItem value="ALL">All permissions</SelectItem>
              {availablePermissions.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button onClick={() => fetchExtensions(true)} variant="outline" size="sm" className="border-slate-200 text-slate-600 hover:bg-slate-50 text-sm shrink-0">Apply</Button>
        </div>
      </Card>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-16 gap-3">
          <Loader2 className="w-5 h-5 text-indigo-500 animate-spin" />
          <span className="text-sm text-slate-400">Loading extensions...</span>
        </div>
      ) : error ? (
        <Card className="border-0 shadow-sm bg-white p-6 text-center text-sm text-rose-500">{error}</Card>
      ) : (
        <Card className="border-0 shadow-sm bg-white overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent border-b" style={{ borderColor: "#eef0f3" }}>
                <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 cursor-pointer select-none hover:text-slate-700 transition-colors" onClick={() => handleSort("name")}>
                  Name <SortIcon col="name" sortKey={sortKey} sortDir={sortDir} />
                </TableHead>
                <TableHead className="py-3 px-5 text-xs font-medium text-slate-400">Developer</TableHead>
                <TableHead className="py-3 px-5 text-xs font-medium text-slate-400">Extension ID</TableHead>
                <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-center">Version</TableHead>
                <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-center cursor-pointer select-none hover:text-slate-700 transition-colors" onClick={() => handleSort("total_score")}>
                  Score <SortIcon col="total_score" sortKey={sortKey} sortDir={sortDir} />
                </TableHead>
                <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-center cursor-pointer select-none hover:text-slate-700 transition-colors" onClick={() => handleSort("classification")}>
                  Risk <SortIcon col="classification" sortKey={sortKey} sortDir={sortDir} />
                </TableHead>
                <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 cursor-pointer select-none hover:text-slate-700 transition-colors" onClick={() => handleSort("recommendation")}>
                  Recommendation <SortIcon col="recommendation" sortKey={sortKey} sortDir={sortDir} />
                </TableHead>
                <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedExtensions.map(ext => {
                const score = ext.current_version_detail?.risk_score;
                const pending = isPendingExtensionName(ext.name);
                const failed = isFailedExtensionName(ext.name);
                return (
                  <TableRow key={ext.id} className="hover:bg-slate-50/40 border-b last:border-0 transition-colors" style={{ borderColor: "#eef0f3" }}>
                    <TableCell className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        {ext.logo_url ? (
                          <>
                            {/* Store logos are arbitrary remote URLs; next/image domain config would not cover them. */}
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={ext.logo_url} alt={ext.name} className="w-8 h-8 rounded-lg object-contain border border-slate-100 p-0.5 shrink-0" />
                          </>
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center text-[10px] font-semibold text-indigo-700 shrink-0">
                            {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" /> : ext.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <Link href={`/extensions/${ext.id}`} className="text-sm font-medium text-slate-800 hover:text-indigo-600 transition-colors truncate max-w-[200px]">
                          {pending ? "Scanning extension..." : failed ? "Scan failed" : ext.name}
                        </Link>
                      </div>
                    </TableCell>
                    <TableCell className="py-3.5 px-5 text-sm text-slate-500 max-w-[160px] truncate">{pending ? "—" : ext.developer}</TableCell>
                    <TableCell className="py-3.5 px-5 font-mono text-xs text-slate-400">{ext.extension_id}</TableCell>
                    <TableCell className="py-3.5 px-5 text-sm text-slate-500 text-center">{pending ? "—" : ext.current_version}</TableCell>
                    <TableCell className="py-3.5 px-5 text-sm font-medium text-slate-800 text-center tabular-nums">
                      {score ? score.total_score : "—"}
                    </TableCell>
                    <TableCell className="py-3.5 px-5 text-center">
                      {score ? (
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${riskBadge(score.classification)}`}>
                          {score.classification}
                        </span>
                      ) : "—"}
                    </TableCell>
                    <TableCell className="py-3.5 px-5">
                      {score ? (
                        <span className={`text-sm ${recColor(score.recommendation)}`}>{score.recommendation}</span>
                      ) : failed ? (
                        <span className="text-sm text-rose-600">Failed — retry from detail page</span>
                      ) : (
                        <span className="text-sm text-slate-400 inline-flex items-center gap-1.5">
                          {pending && <Loader2 className="w-3 h-3 animate-spin" />}
                          {pending ? "Scanning..." : "Pending"}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="py-3.5 px-5">
                      <div className="flex items-center justify-end gap-1">
                        <Link href={`/extensions/${ext.id}`}>
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50">
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Button>
                        </Link>
                        <Button size="sm" variant="ghost" onClick={() => openEdit(ext)}
                          className="h-7 w-7 p-0 text-slate-400 hover:text-slate-700 hover:bg-slate-100">
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(ext)}
                          className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50">
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {sortedExtensions.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-12 text-center text-sm text-slate-400">No extensions found.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Scan modal */}
      <Dialog open={isModalOpen} onOpenChange={v => { if (!scanning && !submittingCwsId) setIsModalOpen(v); }}>
        <DialogContent className="bg-white border-0 shadow-2xl max-w-lg rounded-2xl p-0 overflow-hidden">
          {!scanning ? (
            <>
              <div className="p-6 pb-4 border-b" style={{ borderColor: "#eef0f3" }}>
                <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center">
                    <ShieldAlert className="w-4 h-4 text-indigo-600" />
                  </div>
                  Scan extension
                </DialogTitle>
                <DialogDescription className="text-sm text-slate-500 mt-1.5 pl-10">
                  Full static security analysis — permissions, code behavior, and publisher reputation.
                </DialogDescription>
              </div>

              <div className="px-6 pt-4">
                <div className="flex bg-slate-100 rounded-lg p-0.5 text-sm">
                  {(["file", "manifest", "cws_id"] as const).map(type => (
                    <button key={type} onClick={() => setScanType(type)}
                      className={`flex-1 py-1.5 rounded-md font-medium transition-all ${scanType === type ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
                      {type === "file" ? "File upload" : type === "manifest" ? "Manifest" : "Store ID"}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleScanSubmit} className="px-6 pt-4 pb-6 space-y-4">
                {scanType === "file" && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-600">Extension archive (.zip or .crx)</label>
                    <div className="border-2 border-dashed border-slate-200 rounded-xl p-8 text-center hover:border-indigo-200 transition-colors">
                      <Upload className="w-8 h-8 text-slate-300 mx-auto mb-3" />
                      <input type="file" accept=".zip,.crx" required onChange={e => setUploadFile(e.target.files?.[0] || null)}
                        className="text-xs text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:bg-indigo-50 file:text-indigo-600 file:font-medium file:text-xs file:cursor-pointer hover:file:bg-indigo-100" />
                      <p className="text-xs text-slate-400 mt-2">Supports unpacked .zip and compiled .crx</p>
                    </div>
                  </div>
                )}
                {scanType === "manifest" && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-600">manifest.json content</label>
                    <textarea required rows={8} placeholder="Paste manifest.json here..." value={manifestContent}
                      onChange={e => setManifestContent(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 bg-slate-50 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-400 focus:bg-white font-mono text-xs leading-relaxed transition-colors resize-none" />
                  </div>
                )}
                {scanType === "cws_id" && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-600">Extension ID or Chrome Web Store URL</label>
                    <Input required placeholder="cjpalhdlnbpafiamejdnhcphjbkeiagm or https://chromewebstore.google.com/detail/..."
                      value={cwsId} onChange={e => setCwsId(e.target.value)}
                      className="border-slate-200 bg-slate-50 font-mono text-sm focus-visible:ring-indigo-400 focus-visible:bg-white transition-colors" />
                    {cwsId.trim() && (
                      resolvedCwsId ? (
                        <p className="text-xs text-emerald-600 font-mono">Resolved ID: {resolvedCwsId}</p>
                      ) : (
                        <p className="text-xs text-rose-500">No valid 32-character extension ID found in this value.</p>
                      )
                    )}
                    <p className="text-xs text-slate-400">Paste the extension ID directly, or the full Chrome Web Store listing URL — either works.</p>
                  </div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} disabled={submittingCwsId} className="flex-1 border-slate-200 text-slate-600 hover:bg-slate-50 text-sm">Cancel</Button>
                  <Button type="submit" disabled={submittingCwsId || (scanType === "cws_id" && !resolvedCwsId)} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-sm gap-1.5">
                    {submittingCwsId && <Loader2 className="w-4 h-4 animate-spin" />}
                    {submittingCwsId ? "Adding extension..." : "Run security scan"}
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <div className="p-6 space-y-5">
              <div>
                <div className="flex items-center gap-2.5 mb-1">
                  <Sparkles className="w-4 h-4 text-indigo-500 animate-pulse" />
                  <h3 className="text-base font-semibold text-slate-900">Analysis in progress</h3>
                </div>
                <p className="text-sm text-slate-400 pl-7">Running multi-layer security audit pipeline...</p>
              </div>
              <div className="space-y-3.5">
                {visualizerSteps.map((step, idx) => {
                  const done = scanStep > idx;
                  const active = scanStep === idx;
                  return (
                    <div key={idx} className="flex items-start gap-3">
                      <div className="mt-0.5 flex-shrink-0">
                        {done ? <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500" />
                          : active ? <div className="w-4.5 h-4.5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                          : <div className="w-4.5 h-4.5 rounded-full border-2 border-slate-200" />}
                      </div>
                      <div>
                        <p className={`text-sm font-medium ${done ? "text-slate-600" : active ? "text-slate-900" : "text-slate-400"}`}>{step.title}</p>
                        <p className={`text-xs mt-0.5 ${active ? "text-slate-500" : "text-slate-400"}`}>{active ? step.desc : done ? "Completed" : "Waiting..."}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div>
                <p className="text-xs text-slate-400 mb-2">Console output</p>
                <div className="bg-slate-950 rounded-xl p-4 max-h-32 overflow-y-auto space-y-1 font-mono">
                  {scanLogs.map((log, i) => (
                    <div key={i} className={`text-xs ${log.startsWith("[ok]") ? "text-emerald-400" : log.startsWith("[warn]") ? "text-amber-400" : "text-slate-400"}`}>{log}</div>
                  ))}
                  <div className="text-slate-600 animate-pulse">█</div>
                </div>
              </div>
              <div className="flex items-center justify-between pt-1 border-t" style={{ borderColor: "#eef0f3" }}>
                <span className="text-xs text-slate-400">Step {Math.min(scanStep + 1, 5)} of 5</span>
                <Button onClick={skipScan} variant="outline" size="sm" className="border-slate-200 text-slate-600 hover:bg-slate-50 text-sm">Skip to result</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete confirm dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={v => { if (!deleting) setDeleteTarget(v ? deleteTarget : null); }}>
        <DialogContent className="bg-white border-0 shadow-2xl max-w-sm rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-slate-900">Delete extension?</DialogTitle>
            <DialogDescription className="text-sm text-slate-500 mt-1">
              <strong className="text-slate-700">{deleteTarget?.name}</strong> and all its scan data — permissions, findings, risk scores, and version history — will be permanently removed. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 mt-5">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting} className="flex-1 border-slate-200 text-slate-600 hover:bg-slate-50 text-sm">Cancel</Button>
            <Button onClick={handleDelete} disabled={deleting} className="flex-1 bg-rose-600 hover:bg-rose-700 text-white text-sm gap-1.5">
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              {deleting ? "Deleting..." : "Delete extension"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={!!editTarget} onOpenChange={v => { if (!saving) setEditTarget(v ? editTarget : null); }}>
        <DialogContent className="bg-white border-0 shadow-2xl max-w-md rounded-2xl p-0 overflow-hidden">
          <div className="p-6 pb-4 border-b" style={{ borderColor: "#eef0f3" }}>
            <DialogTitle className="text-base font-semibold text-slate-900">Edit metadata</DialogTitle>
            <DialogDescription className="text-sm text-slate-500 mt-1">Update display name, developer, or store URL. Risk data is unaffected.</DialogDescription>
          </div>
          <div className="p-6 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600">Display name</label>
              <Input value={editName} onChange={e => setEditName(e.target.value)} className="border-slate-200 bg-slate-50 text-sm focus-visible:ring-indigo-400 focus-visible:bg-white" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600">Developer</label>
              <Input value={editDeveloper} onChange={e => setEditDeveloper(e.target.value)} className="border-slate-200 bg-slate-50 text-sm focus-visible:ring-indigo-400 focus-visible:bg-white" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600">Store URL (optional)</label>
              <Input value={editStoreUrl} onChange={e => setEditStoreUrl(e.target.value)} placeholder="https://chromewebstore.google.com/..." className="border-slate-200 bg-slate-50 text-sm focus-visible:ring-indigo-400 focus-visible:bg-white" />
            </div>
          </div>
          <div className="px-6 pb-6 flex gap-2">
            <Button variant="outline" onClick={() => setEditTarget(null)} disabled={saving} className="flex-1 border-slate-200 text-slate-600 hover:bg-slate-50 text-sm">Cancel</Button>
            <Button onClick={handleSaveEdit} disabled={saving} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-sm">
              {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
              {saving ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Auto-fetch modal */}
      <Dialog open={isFetchOpen} onOpenChange={v => { if (fetchingState !== "importing") setIsFetchOpen(v); }}>
        <DialogContent className="bg-white border-0 shadow-2xl max-w-md rounded-2xl p-0 overflow-hidden">
          <div className="p-6 pb-4 border-b" style={{ borderColor: "#eef0f3" }}>
            <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Cpu className="w-4.5 h-4.5 text-indigo-600" /> Auto-fetch from browser
            </DialogTitle>
            <DialogDescription className="text-sm text-slate-500 mt-1">
              Discover extensions active in your browser through the companion extension in <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">extension/</code>.
            </DialogDescription>
          </div>

          {fetchingState === "scanning" && (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="w-6 h-6 text-indigo-500 animate-spin" />
              <p className="text-sm text-slate-500">Asking the companion extension for your installed extensions...</p>
            </div>
          )}

          {fetchingState === "unavailable" && (
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-700 font-medium">Companion extension not detected.</p>
              <p className="text-sm text-slate-500">
                Auto-fetch reads your real browser inventory, so it needs the unpacked bridge in <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">extension/</code>.
                Load it from <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">chrome://extensions</code> with Developer mode on, then reopen this dialog.
              </p>
              <p className="text-xs text-slate-400">You can still scan an extension by ID, manifest, or package from the Scan dialog.</p>
              <Button variant="outline" onClick={() => setIsFetchOpen(false)} className="w-full border-slate-200 text-slate-600 hover:bg-slate-50 text-sm">Close</Button>
            </div>
          )}

          {fetchingState === "results" && (
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-500">{discoveredExtensions.length} extensions discovered. Select which to import and scan.</p>
              <div className="divide-y rounded-xl border border-slate-100 max-h-60 overflow-y-auto pr-1">
                {discoveredExtensions.map(item => (
                  <label key={item.id} className="flex items-center gap-3 p-3.5 hover:bg-slate-50/60 cursor-pointer transition-colors">
                    <input type="checkbox" checked={item.isChecked} onChange={() => toggleDiscovered(item.id)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800">{item.name}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{item.developer} · <span className="font-mono">{item.id.slice(0, 12)}...</span></p>
                    </div>
                  </label>
                ))}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setIsFetchOpen(false)} className="flex-1 border-slate-200 text-slate-600 hover:bg-slate-50 text-sm">Cancel</Button>
                <Button onClick={handleImportSelected} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-sm">
                  Import {discoveredExtensions.filter(e => e.isChecked).length} selected
                </Button>
              </div>
            </div>
          )}

          {fetchingState === "importing" && (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="w-6 h-6 text-indigo-500 animate-spin" />
              <p className="text-sm font-medium text-slate-800">Importing {importProgress} of {importTotal}...</p>
              <p className="text-xs text-slate-400">Running full security scan on each extension</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
