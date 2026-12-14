"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid
} from "recharts";
import { Shield, AlertTriangle, CheckCircle2, Database, ArrowRight, TrendingUp, Activity } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/lib/config";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";

interface Extension {
  id: number;
  extension_id: string;
  name: string;
  developer: string;
  current_version: string;
  logo_url?: string | null;
  first_seen: string;
  last_scanned: string;
  store_url: string;
}

interface SummaryData {
  total_extensions: number;
  safe_count: number;
  low_count: number;
  medium_count: number;
  high_count: number;
  critical_count: number;
  avg_risk_score: number;
  most_requested_risky_permission: string | null;
  top_risky_extensions: Extension[];
}

interface HeatmapItem {
  permission_name: string;
  count: number;
  risk_weight: number;
  type: string;
}

export default function Dashboard() {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Import prompt states
  const [showImportPrompt, setShowImportPrompt] = useState(false);
  const [importState, setImportState] = useState<"idle" | "requesting" | "results" | "importing" | "success">("idle");
  const [discoveredExtensions, setDiscoveredExtensions] = useState<{ id: string; name: string; isChecked: boolean }[]>([]);
  const [importTotal, setImportTotal] = useState(0);
  const [importProgress, setImportProgress] = useState(0);
  const [importingExtName, setImportingExtName] = useState("");

  const fetchDashboardData = async (showLoading = false) => {
    try {
      if (showLoading) setLoading(true);
      const resSum = await fetch(`${API_BASE}/dashboard/summary`);
      if (!resSum.ok) throw new Error("Failed to fetch dashboard summary.");
      const sumData = await resSum.json();
      setSummary(sumData);

      const resHeat = await fetch(`${API_BASE}/dashboard/heatmap`);
      if (resHeat.ok) {
        const heatData = await resHeat.json();
        setHeatmap(heatData.slice(0, 8));
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect to the backend API. Please ensure the service is running.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { 
    const timer = setTimeout(() => {
      fetchDashboardData(false); 
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const startImportFlow = () => {
    setImportState("requesting");
    window.postMessage({ source: "page", action: "get_extensions" }, "*");
    
    // Connection timeout fallback
    setTimeout(() => {
      setImportState(current => {
        if (current === "requesting") {
          alert("ExtensionAudit Live extension not detected. Please make sure the browser extension is installed and active.");
          setShowImportPrompt(false);
          return "idle";
        }
        return current;
      });
    }, 2500);
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("import_from_ext") === "true") {
        const timer = setTimeout(() => {
          setShowImportPrompt(true);
          startImportFlow();
        }, 0);
        return () => clearTimeout(timer);
      }
    }
  }, []);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.source !== window) return;
      if (event.data && event.data.source === "extension" && event.data.action === "get_extensions_response") {
        const exts = event.data.extensions as { id: string; name: string }[];
        if (!exts || exts.length === 0) {
          alert("No extensions found in the helper extension. Please make sure extensions are active.");
          setImportState("idle");
          setShowImportPrompt(false);
          return;
        }

        // Populates discoveredExtensions for selection UI
        setDiscoveredExtensions(exts.map(e => ({ id: e.id, name: e.name, isChecked: true })));
        setImportState("results");
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const toggleDiscovered = (id: string) => {
    setDiscoveredExtensions(prev => prev.map(i => i.id === id ? { ...i, isChecked: !i.isChecked } : i));
  };

  const handleImportChecked = async () => {
    const selected = discoveredExtensions.filter(e => e.isChecked);
    if (!selected.length) return;
    setImportState("importing");
    setImportTotal(selected.length);
    
    for (let i = 0; i < selected.length; i++) {
      setImportProgress(i + 1);
      setImportingExtName(selected[i].name);
      try {
        await fetch(`${API_BASE}/extensions/scan`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: "cws_id", value: selected[i].id }),
        });
      } catch (err) {
        console.error("Failed to import extension:", selected[i].name, err);
      }
    }
    
    setImportState("success");
    setTimeout(() => {
      setImportState("idle");
      setShowImportPrompt(false);
      if (typeof window !== "undefined" && window.history.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      fetchDashboardData(true);
    }, 1500);
  };

  const handleSeed = async () => {
    try {
      setSeeding(true);
      const res = await fetch(`${API_BASE}/dashboard/seed`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to seed data");
      await fetchDashboardData(true);
    } catch (err) {
      alert("Error seeding data: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-3">
        <Activity className="w-6 h-6 text-indigo-500 animate-spin" />
        <p className="text-sm text-slate-400">Loading dashboard...</p>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="max-w-lg mx-auto mt-16 border-0 shadow-sm bg-white p-8 text-center">
        <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto mb-4" />
        <h2 className="text-base font-semibold text-slate-800 mb-2">Backend Offline</h2>
        <p className="text-sm text-slate-500 mb-6">{error}</p>
        <Button onClick={() => fetchDashboardData(true)} size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white">
          Retry connection
        </Button>
      </Card>
    );
  }

  if (!summary || summary.total_extensions === 0) {
    return (
      <Card className="max-w-2xl mx-auto mt-12 border-0 shadow-sm bg-white p-10 text-center">
        <div className="w-14 h-14 rounded-2xl bg-indigo-50 flex items-center justify-center mx-auto mb-5">
          <Shield className="w-7 h-7 text-indigo-500" />
        </div>
        <h2 className="text-xl font-semibold text-slate-800 mb-2">Welcome to ExtensionAudit</h2>
        <p className="text-sm text-slate-500 max-w-md mx-auto mb-7 leading-relaxed">
          Initialize with a demonstration dataset to see risk scores, extension profiles, and employee audit profiles.
        </p>
        <div className="flex justify-center gap-3">
          <Button onClick={handleSeed} disabled={seeding} className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm">
            <Database className="w-4 h-4 mr-2" />
            {seeding ? "Importing..." : "Load demo data"}
          </Button>
          <Link href="/extensions">
            <Button variant="outline" className="text-sm border-slate-200 text-slate-600 hover:bg-slate-50">
              Browse extensions
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          </Link>
        </div>
      </Card>
    );
  }

  const pieData = [
    { name: "Safe", value: summary.safe_count, color: "#10b981" },
    { name: "Low", value: summary.low_count, color: "#3b82f6" },
    { name: "Medium", value: summary.medium_count, color: "#f59e0b" },
    { name: "High", value: summary.high_count, color: "#f97316" },
    { name: "Critical", value: summary.critical_count, color: "#f43f5e" },
  ].filter(d => d.value > 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page header */}
      <div>
        <h1 className="text-lg font-semibold text-slate-900">Dashboard</h1>
        <p className="text-sm text-slate-400 mt-0.5">Risk telemetry and scanner posture overview</p>
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="border-0 shadow-sm bg-white p-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-slate-500">Total extensions</p>
              <p className="text-2xl font-semibold text-slate-900 mt-1">{summary.total_extensions}</p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center">
              <Shield className="w-4.5 h-4.5 text-indigo-500" />
            </div>
          </div>
        </Card>

        <Card className="border-0 shadow-sm bg-white p-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-slate-500">Average risk score</p>
              <p className="text-2xl font-semibold text-slate-900 mt-1">{summary.avg_risk_score}<span className="text-base font-normal text-slate-400 ml-1">/ 100</span></p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-amber-50 flex items-center justify-center">
              <TrendingUp className="w-4.5 h-4.5 text-amber-500" />
            </div>
          </div>
        </Card>

        <Card className="border-0 shadow-sm bg-white p-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-slate-500">Top risky permission</p>
              <p className="text-sm font-semibold text-rose-600 mt-2 truncate max-w-[180px]">
                {summary.most_requested_risky_permission || "None identified"}
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-rose-50 flex items-center justify-center">
              <AlertTriangle className="w-4.5 h-4.5 text-rose-400" />
            </div>
          </div>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-0 shadow-sm bg-white p-5">
          <p className="text-sm font-medium text-slate-700 mb-4">Risk distribution</p>
          <div className="h-56">
            {pieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={58} outerRadius={78} paddingAngle={3} dataKey="value" isAnimationActive={false}>
                    {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip contentStyle={{ background: "#fff", border: "1px solid #eef0f3", borderRadius: 8, fontSize: 12, boxShadow: "0 4px 12px rgba(0,0,0,0.06)" }} />
                  <Legend height={32} iconType="circle" formatter={(value) => <span className="text-xs text-slate-500">{value}</span>} />
                </PieChart>
              </ResponsiveContainer>
            ) : <div className="flex items-center justify-center h-full text-sm text-slate-400">No data</div>}
          </div>
        </Card>

        <Card className="border-0 shadow-sm bg-white p-5">
          <p className="text-sm font-medium text-slate-700 mb-4">Permission risk heatmap</p>
          <div className="h-56">
            {heatmap.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={heatmap} margin={{ left: -20, right: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="permission_name" stroke="#94a3b8" tick={{ fontSize: 9 }} />
                  <YAxis stroke="#94a3b8" tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={{ background: "#fff", border: "1px solid #eef0f3", borderRadius: 8, fontSize: 12, boxShadow: "0 4px 12px rgba(0,0,0,0.06)" }} />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    {heatmap.map((entry, i) => {
                      const color = entry.risk_weight >= 50 ? "#f43f5e" : entry.risk_weight >= 30 ? "#f97316" : entry.risk_weight >= 15 ? "#eab308" : "#4f46e5";
                      return <Cell key={i} fill={color} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : <div className="flex items-center justify-center h-full text-sm text-slate-400">No data</div>}
          </div>
        </Card>
      </div>

      {/* Priority table */}
      <Card className="border-0 shadow-sm bg-white">
        <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: "#eef0f3" }}>
          <p className="text-sm font-medium text-slate-700">Highest risk extensions</p>
          <Link href="/extensions">
            <Button variant="ghost" size="sm" className="text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 gap-1.5 text-sm">
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </Link>
        </div>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent border-b" style={{ borderColor: "#eef0f3" }}>
              <TableHead className="py-3 px-5 text-xs font-medium text-slate-400">Name</TableHead>
              <TableHead className="py-3 px-5 text-xs font-medium text-slate-400">Developer</TableHead>
              <TableHead className="py-3 px-5 text-xs font-medium text-slate-400">Extension ID</TableHead>
              <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-right">Version</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.top_risky_extensions.map((ext) => (
              <TableRow key={ext.id} className="hover:bg-slate-50/50 border-b last:border-0 transition-colors" style={{ borderColor: "#eef0f3" }}>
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
                        {ext.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <Link href={`/extensions/${ext.id}`} className="text-sm font-medium text-slate-800 hover:text-indigo-600 transition-colors truncate max-w-[180px]">
                      {ext.name}
                    </Link>
                  </div>
                </TableCell>
                <TableCell className="py-3.5 px-5 text-sm text-slate-500">{ext.developer}</TableCell>
                <TableCell className="py-3.5 px-5 font-mono text-xs text-slate-400">{ext.extension_id}</TableCell>
                <TableCell className="py-3.5 px-5 text-sm text-slate-500 text-right">{ext.current_version}</TableCell>
              </TableRow>
            ))}
            {summary.top_risky_extensions.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-sm text-slate-400">No high-risk extensions found.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Auto-import Modal */}
      <Dialog open={showImportPrompt} onOpenChange={(open) => { if (!open && (importState === "idle" || importState === "results")) setShowImportPrompt(false); }}>
        <DialogContent className="sm:max-w-md bg-white border-0 shadow-xl rounded-xl p-6">
          <DialogHeader>
            <DialogTitle className="text-slate-900 font-semibold text-lg flex items-center gap-2">
              <Database className="w-5 h-5 text-indigo-500" />
              Import Browser Extensions
            </DialogTitle>
            <DialogDescription className="text-slate-500 text-sm mt-2">
              {importState === "requesting" && "Connecting to the ExtensionAudit Live browser extension to fetch the active extensions list..."}
              {importState === "results" && "Select the browser extensions you want to import into ExtensionAudit for security posture analysis."}
              {importState === "importing" && `Importing extensions into local database: ${importProgress} of ${importTotal}...`}
              {importState === "success" && "Successfully imported extensions! Preparing your security posture metrics..."}
            </DialogDescription>
          </DialogHeader>

          {importState === "results" && (
            <div className="space-y-4 mt-2">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium pb-2 border-b">
                <span>Discovered Extensions ({discoveredExtensions.length})</span>
                <button 
                  onClick={() => {
                    const allChecked = discoveredExtensions.every(e => e.isChecked);
                    setDiscoveredExtensions(prev => prev.map(e => ({ ...e, isChecked: !allChecked })));
                  }}
                  className="text-indigo-600 hover:text-indigo-700 transition-colors"
                >
                  {discoveredExtensions.every(e => e.isChecked) ? "Deselect All" : "Select All"}
                </button>
              </div>

              {/* Scroll-limited list container */}
              <div className="max-h-60 overflow-y-auto pr-1 space-y-2">
                {discoveredExtensions.map((ext) => (
                  <label key={ext.id} className="flex items-start gap-3 p-2.5 rounded-lg border border-slate-100 hover:bg-slate-50 transition-colors cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={ext.isChecked} 
                      onChange={() => toggleDiscovered(ext.id)}
                      className="mt-1 h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">{ext.name}</p>
                      <p className="font-mono text-[9px] text-slate-400 truncate">{ext.id}</p>
                    </div>
                  </label>
                ))}
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t">
                <Button variant="outline" onClick={() => setShowImportPrompt(false)} className="border-slate-200 text-slate-600 hover:bg-slate-50">
                  Cancel
                </Button>
                <Button 
                  onClick={handleImportChecked} 
                  disabled={!discoveredExtensions.some(e => e.isChecked)}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium disabled:opacity-50"
                >
                  Import Selected ({discoveredExtensions.filter(e => e.isChecked).length})
                </Button>
              </div>
            </div>
          )}

          {(importState === "requesting" || importState === "importing") && (
            <div className="space-y-4 mt-4">
              <div className="flex items-center gap-3">
                <Loader2 className="w-5 h-5 text-indigo-500 animate-spin" />
                <span className="text-sm font-medium text-slate-600">
                  {importState === "requesting" ? "Querying sandbox..." : `Scanning: ${importingExtName}`}
                </span>
              </div>
              {importState === "importing" && (
                <div className="w-full bg-slate-100 rounded-full h-2">
                  <div 
                    className="bg-indigo-600 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${(importProgress / importTotal) * 100}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {importState === "success" && (
            <div className="flex items-center gap-2 mt-4 text-emerald-600 font-medium text-sm">
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              All extensions audited successfully!
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
