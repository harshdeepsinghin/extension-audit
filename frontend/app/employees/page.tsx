"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Users, Upload, Search, ChevronDown, ChevronUp, ArrowRight, FileSpreadsheet, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/lib/config";

import {
  getAllEmployees, saveEmployee, getAllExtensions, saveExtension, ExtensionDetail
} from "@/lib/db";

interface Extension { id: number; extension_id: string; name: string; developer: string; current_version: string; }
interface EmployeeView { id: number; name: string; email: string; department: string; extensions: ExtensionDetail[]; max_risk_score: number; risk_classification: string; }

const riskBadge = (cls: string) => {
  const m: Record<string, string> = { safe: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100", low: "bg-blue-50 text-blue-700 ring-1 ring-blue-100", medium: "bg-amber-50 text-amber-700 ring-1 ring-amber-100", high: "bg-orange-50 text-orange-700 ring-1 ring-orange-100", critical: "bg-rose-50 text-rose-700 ring-1 ring-rose-100" };
  return m[cls?.toLowerCase()] ?? "bg-slate-100 text-slate-500";
};

export default function EmployeesRoster() {
  const [employees, setEmployees] = useState<EmployeeView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const fetchEmployees = async (showLoading = false) => {
    try {
      if (showLoading) setLoading(true);
      const [rawEmployees, allExts] = await Promise.all([
        getAllEmployees(),
        getAllExtensions(),
      ]);

      const extMapByCwsId: Record<string, ExtensionDetail> = {};
      allExts.forEach(e => {
        if (e.extension_id) extMapByCwsId[e.extension_id] = e;
      });

      const processed: EmployeeView[] = rawEmployees.map(emp => {
        const empExts: ExtensionDetail[] = [];
        let maxScore = 0;

        (emp.extension_ids || []).forEach(extId => {
          const found = extMapByCwsId[extId];
          if (found) {
            empExts.push(found);
            const score = found.current_version_detail?.risk_score?.total_score || 0;
            if (score > maxScore) maxScore = score;
          }
        });

        let cls = "Safe";
        if (maxScore > 80) cls = "Critical";
        else if (maxScore > 60) cls = "High";
        else if (maxScore > 40) cls = "Medium";
        else if (maxScore > 20) cls = "Low";

        return {
          id: emp.id,
          name: emp.name,
          email: emp.email,
          department: emp.department,
          extensions: empExts,
          max_risk_score: maxScore,
          risk_classification: cls,
        };
      });

      processed.sort((a, b) => b.max_risk_score - a.max_risk_score);
      setEmployees(processed);
      setError(null);
    } catch (err) {
      setError("Failed to load employees roster from local browser storage.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { 
    const timer = setTimeout(() => {
      fetchEmployees(false); 
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;
    setUploading(true);
    setUploadStatus(null);

    try {
      const text = await uploadFile.text();
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (lines.length < 1) throw new Error("CSV file is empty.");

      let importedCount = 0;
      for (let i = 0; i < lines.length; i++) {
        const row = lines[i].split(",").map(c => c.trim());
        if (i === 0 && row[0].toLowerCase().includes("name")) continue; // Skip header
        if (row.length < 2) continue;

        const name = row[0];
        const email = row[1];
        const dept = row[2] || "General";
        const extId = row[3] || null;

        if (!email || !email.includes("@")) continue;

        const existingEmps = await getAllEmployees();
        let emp = existingEmps.find(e => e.email === email);
        if (!emp) {
          emp = {
            id: 0,
            name,
            email,
            department: dept,
            extension_ids: extId && extId.length === 32 ? [extId] : [],
          };
        } else {
          if (extId && extId.length === 32 && !emp.extension_ids.includes(extId)) {
            emp.extension_ids.push(extId);
          }
        }
        await saveEmployee(emp);

        // Statelessly scan new extension if CWS ID is provided
        if (extId && extId.length === 32) {
          try {
            const res = await fetch(`${API_BASE}/extensions/scan`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ source: "cws_id", value: extId }),
            });
            if (res.ok) {
              const extData = await res.json();
              await saveExtension(extData);
            }
          } catch {}
        }
        importedCount++;
      }

      setUploadStatus(`Imported ${importedCount} records successfully.`);
      setUploadFile(null);
      setTimeout(() => { setUploadStatus(null); fetchEmployees(true); }, 1500);
    } catch (err) {
      setUploadStatus("Error: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setUploading(false);
    }
  };

  const filtered = employees.filter(e =>
    e.name.toLowerCase().includes(search.toLowerCase()) ||
    e.email.toLowerCase().includes(search.toLowerCase()) ||
    e.department.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-lg font-semibold text-slate-900">Employees</h1>
        <p className="text-sm text-slate-400 mt-0.5">Audit employee installation profiles and manage device rosters</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Upload card */}
        <Card className="border-0 shadow-sm bg-white p-5 space-y-4">
          <div>
            <p className="text-sm font-medium text-slate-700">Upload roster</p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Import a CSV file with employee and extension data.
            </p>
            <div className="mt-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100">
              <code className="text-xs font-mono text-slate-500">employee_name, email, department, extension_id</code>
            </div>
          </div>

          <form onSubmit={handleUpload} className="space-y-3">
            <div className="border-2 border-dashed border-slate-200 rounded-xl p-6 text-center hover:border-indigo-200 transition-colors">
              <FileSpreadsheet className="w-7 h-7 text-slate-300 mx-auto mb-2.5" />
              <input
                type="file" accept=".csv" required
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                className="text-xs text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:bg-indigo-50 file:text-indigo-600 file:font-medium file:text-xs file:cursor-pointer hover:file:bg-indigo-100"
              />
            </div>
            {uploadStatus && (
              <div className={`px-3 py-2 rounded-lg text-xs font-medium border ${
                uploadStatus.startsWith("Error") ? "bg-rose-50 border-rose-100 text-rose-700" : "bg-emerald-50 border-emerald-100 text-emerald-700"
              }`}>
                {uploadStatus}
              </div>
            )}
            <Button type="submit" disabled={uploading || !uploadFile} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white text-sm">
              {uploading ? "Uploading..." : "Import roster"}
            </Button>
          </form>
        </Card>

        {/* Employees list */}
        <div className="lg:col-span-2 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <Input
              placeholder="Search by name, email, or department..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 border-slate-200 bg-white text-sm text-slate-800 placeholder-slate-400 focus-visible:ring-indigo-400"
            />
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12 gap-2">
              <Loader2 className="w-5 h-5 text-indigo-500 animate-spin" />
              <span className="text-sm text-slate-400">Loading roster...</span>
            </div>
          ) : error ? (
            <Card className="border-0 shadow-sm bg-white p-6 text-center text-sm text-rose-500">{error}</Card>
          ) : (
            <Card className="border-0 shadow-sm bg-white overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent border-b" style={{ borderColor: "#eef0f3" }}>
                    <TableHead className="py-3 px-5 text-xs font-medium text-slate-400">Employee</TableHead>
                    <TableHead className="py-3 px-5 text-xs font-medium text-slate-400">Department</TableHead>
                    <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-center">Extensions</TableHead>
                    <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-center">Risk score</TableHead>
                    <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-center">Status</TableHead>
                    <TableHead className="py-3 px-5 w-8" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((emp) => {
                    const isExpanded = expandedId === emp.id;
                    return (
                      <React.Fragment key={emp.id}>
                        <TableRow
                          onClick={() => setExpandedId(isExpanded ? null : emp.id)}
                          className="hover:bg-slate-50/40 border-b last:border-0 transition-colors cursor-pointer"
                          style={{ borderColor: "#eef0f3" }}
                        >
                          <TableCell className="py-3.5 px-5">
                            <p className="text-sm font-medium text-slate-800">{emp.name}</p>
                            <p className="text-xs text-slate-400 font-mono mt-0.5">{emp.email}</p>
                          </TableCell>
                          <TableCell className="py-3.5 px-5 text-sm text-slate-500">{emp.department}</TableCell>
                          <TableCell className="py-3.5 px-5 text-sm text-slate-600 text-center tabular-nums">{emp.extensions.length}</TableCell>
                          <TableCell className="py-3.5 px-5 text-sm font-medium text-slate-800 text-center tabular-nums">{emp.max_risk_score}</TableCell>
                          <TableCell className="py-3.5 px-5 text-center">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${riskBadge(emp.risk_classification)}`}>
                              {emp.risk_classification}
                            </span>
                          </TableCell>
                          <TableCell className="py-3.5 px-5 text-slate-400">
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </TableCell>
                        </TableRow>
                        {isExpanded && (
                          <TableRow className="hover:bg-transparent border-b" style={{ backgroundColor: "#fbfcfd", borderColor: "#eef0f3" }}>
                            <TableCell colSpan={6} className="px-5 py-4">
                              <p className="text-xs font-medium text-slate-400 mb-3">Installed extensions</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {emp.extensions.map((ext) => (
                                  <div key={ext.id} className="flex items-center justify-between p-3 bg-white rounded-lg border border-slate-100 hover:border-slate-200 transition-colors">
                                    <div className="min-w-0">
                                      <p className="text-sm font-medium text-slate-800 truncate">{ext.name}</p>
                                      <p className="text-xs text-slate-400 font-mono mt-0.5 truncate">{ext.extension_id}</p>
                                    </div>
                                    <Link href={`/extensions/${ext.id}`}>
                                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0 hover:bg-indigo-50 hover:text-indigo-600 text-slate-400 ml-2 flex-shrink-0">
                                        <ArrowRight className="w-3.5 h-3.5" />
                                      </Button>
                                    </Link>
                                  </div>
                                ))}
                                {emp.extensions.length === 0 && (
                                  <p className="text-xs text-slate-400 py-2">No extensions assigned</p>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </React.Fragment>
                    );
                  })}
                  {filtered.length === 0 && (
                    <TableRow><TableCell colSpan={6} className="py-10 text-center text-sm text-slate-400">No employees found</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
