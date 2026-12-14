"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Search, ChevronDown, ChevronUp, ArrowRight, FileSpreadsheet, Loader2, UserPlus, Pencil, Trash2, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { API_BASE } from "@/lib/config";
import { isPendingExtensionName } from "@/lib/utils";

interface Extension { id: number; extension_id: string; name: string; developer: string; current_version: string; }
interface Employee { id: number; name: string; email: string; department: string; extensions: Extension[]; max_risk_score: number; risk_classification: string; }

const riskBadge = (cls: string) => {
  const m: Record<string, string> = { safe: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100", low: "bg-blue-50 text-blue-700 ring-1 ring-blue-100", medium: "bg-amber-50 text-amber-700 ring-1 ring-amber-100", high: "bg-orange-50 text-orange-700 ring-1 ring-orange-100", critical: "bg-rose-50 text-rose-700 ring-1 ring-rose-100" };
  return m[cls?.toLowerCase()] ?? "bg-slate-100 text-slate-500";
};

export default function EmployeesRoster() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  // Add employee
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [addName, setAddName] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const [addDept, setAddDept] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Edit employee
  const [editTarget, setEditTarget] = useState<Employee | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editDept, setEditDept] = useState("");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete employee (single)
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Clear all employees
  const [isClearAllOpen, setIsClearAllOpen] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const fetchEmployees = async (showLoading = false) => {
    try {
      if (showLoading) setLoading(true);
      const res = await fetch(`${API_BASE}/employees`);
      if (!res.ok) throw new Error("Failed to fetch employees");
      setEmployees(await res.json());
      setError(null);
    } catch {
      setError("Failed to load employees roster.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchEmployees(false);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Newly imported/added extensions scan in the background (name, developer, risk score,
  // etc. fill in over a few seconds). Keep refreshing quietly while any are still pending
  // so the roster updates live instead of getting stuck on "Fetching details...".
  useEffect(() => {
    const hasPending = employees.some(emp => emp.extensions.some(ext => isPendingExtensionName(ext.name)));
    if (!hasPending) return;
    const interval = setInterval(() => { fetchEmployees(false); }, 2500);
    return () => clearInterval(interval);
  }, [employees]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;
    setUploading(true);
    setUploadStatus(null);
    const form = new FormData();
    form.append("file", uploadFile);
    try {
      const res = await fetch(`${API_BASE}/employees/import`, { method: "POST", body: form });
      if (!res.ok) { const d = await res.json(); throw new Error(d.detail || "Upload failed"); }
      const result = await res.json();
      setUploadStatus(`Imported ${result.imported_rows} records successfully`);
      setUploadFile(null);
      fetchEmployees(true);
      setTimeout(() => setUploadStatus(null), 2500);
    } catch (err) {
      setUploadStatus("Error: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setUploading(false);
    }
  };

  // Add handlers
  const openAdd = () => {
    setAddName(""); setAddEmail(""); setAddDept(""); setAddError(null);
    setIsAddOpen(true);
  };

  const handleAdd = async () => {
    if (!addName.trim() || !addEmail.trim()) { setAddError("Name and email are required."); return; }
    setAdding(true);
    setAddError(null);
    try {
      const res = await fetch(`${API_BASE}/employees`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: addName.trim(), email: addEmail.trim(), department: addDept.trim() || null }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.detail || "Failed to add employee"); }
      setIsAddOpen(false);
      fetchEmployees(true);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : String(err));
    } finally {
      setAdding(false);
    }
  };

  // Edit handlers
  const openEdit = (emp: Employee) => {
    setEditTarget(emp);
    setEditName(emp.name);
    setEditEmail(emp.email);
    setEditDept(emp.department || "");
    setEditError(null);
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    if (!editName.trim() || !editEmail.trim()) { setEditError("Name and email are required."); return; }
    setSaving(true);
    setEditError(null);
    try {
      const res = await fetch(`${API_BASE}/employees/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editName.trim(), email: editEmail.trim(), department: editDept.trim() || null }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.detail || "Update failed"); }
      setEditTarget(null);
      fetchEmployees(true);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  // Delete (single) handler
  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_BASE}/employees/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) throw new Error("Delete failed");
      setDeleteTarget(null);
      fetchEmployees(true);
    } catch (err) {
      alert("Failed to delete: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setDeleting(false);
    }
  };

  // Clear all handler
  const handleClearAll = async () => {
    setClearingAll(true);
    try {
      const res = await fetch(`${API_BASE}/employees`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) throw new Error("Failed to clear roster");
      setIsClearAllOpen(false);
      fetchEmployees(true);
    } catch (err) {
      alert("Failed to clear roster: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setClearingAll(false);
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
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Employees</h1>
          <p className="text-sm text-slate-400 mt-0.5">Audit employee installation profiles and manage device rosters</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button onClick={openAdd} size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm gap-1.5">
            <UserPlus className="w-3.5 h-3.5" />
            Add employee
          </Button>
          {employees.length > 0 && (
            <Button onClick={() => setIsClearAllOpen(true)} size="sm" variant="outline" className="border-slate-200 text-slate-500 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-100 text-sm gap-1.5">
              <XCircle className="w-3.5 h-3.5" />
              Clear all
            </Button>
          )}
        </div>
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
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              Re-importing a roster? Use <strong className="text-slate-500 font-medium">Clear all</strong> above to wipe existing records first, so re-imported rows don&apos;t merge with stale ones.
            </p>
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
                    <TableHead className="py-3 px-5 w-24" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((emp) => {
                    const isExpanded = expandedId === emp.id;
                    return (
                      <React.Fragment key={emp.id}>
                        <TableRow
                          className="hover:bg-slate-50/40 border-b last:border-0 transition-colors cursor-pointer"
                          style={{ borderColor: "#eef0f3" }}
                        >
                          <TableCell className="py-3.5 px-5" onClick={() => setExpandedId(isExpanded ? null : emp.id)}>
                            <p className="text-sm font-medium text-slate-800">{emp.name}</p>
                            <p className="text-xs text-slate-400 font-mono mt-0.5">{emp.email}</p>
                          </TableCell>
                          <TableCell className="py-3.5 px-5 text-sm text-slate-500" onClick={() => setExpandedId(isExpanded ? null : emp.id)}>{emp.department}</TableCell>
                          <TableCell className="py-3.5 px-5 text-sm text-slate-600 text-center tabular-nums" onClick={() => setExpandedId(isExpanded ? null : emp.id)}>{emp.extensions.length}</TableCell>
                          <TableCell className="py-3.5 px-5 text-sm font-medium text-slate-800 text-center tabular-nums" onClick={() => setExpandedId(isExpanded ? null : emp.id)}>{emp.max_risk_score}</TableCell>
                          <TableCell className="py-3.5 px-5 text-center" onClick={() => setExpandedId(isExpanded ? null : emp.id)}>
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${riskBadge(emp.risk_classification)}`}>
                              {emp.risk_classification}
                            </span>
                          </TableCell>
                          <TableCell className="py-3.5 px-5">
                            <div className="flex items-center justify-end gap-1">
                              <Button size="sm" variant="ghost" onClick={() => openEdit(emp)}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-slate-700 hover:bg-slate-100">
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(emp)}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50">
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setExpandedId(isExpanded ? null : emp.id)}
                                className="h-7 w-7 p-0 text-slate-400">
                                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                        {isExpanded && (
                          <TableRow className="hover:bg-transparent border-b" style={{ backgroundColor: "#fbfcfd", borderColor: "#eef0f3" }}>
                            <TableCell colSpan={6} className="px-5 py-4">
                              <p className="text-xs font-medium text-slate-400 mb-3">Installed extensions</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {emp.extensions.map((ext) => {
                                  const pending = isPendingExtensionName(ext.name);
                                  return (
                                    <div key={ext.id} className="flex items-center justify-between p-3 bg-white rounded-lg border border-slate-100 hover:border-slate-200 transition-colors">
                                      <div className="min-w-0 flex items-center gap-2">
                                        {pending && <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin flex-shrink-0" />}
                                        <div className="min-w-0">
                                          <p className={`text-sm font-medium truncate ${pending ? "text-slate-400 italic" : "text-slate-800"}`}>
                                            {pending ? "Scanning extension..." : ext.name}
                                          </p>
                                          <p className="text-xs text-slate-400 font-mono mt-0.5 truncate">{ext.extension_id}</p>
                                        </div>
                                      </div>
                                      <Link href={`/extensions/${ext.id}`}>
                                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0 hover:bg-indigo-50 hover:text-indigo-600 text-slate-400 ml-2 flex-shrink-0">
                                          <ArrowRight className="w-3.5 h-3.5" />
                                        </Button>
                                      </Link>
                                    </div>
                                  );
                                })}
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

      {/* Add employee dialog */}
      <Dialog open={isAddOpen} onOpenChange={v => { if (!adding) setIsAddOpen(v); }}>
        <DialogContent className="bg-white border-0 shadow-2xl max-w-md rounded-2xl p-0 overflow-hidden">
          <div className="p-6 pb-4 border-b" style={{ borderColor: "#eef0f3" }}>
            <DialogTitle className="text-base font-semibold text-slate-900">Add employee</DialogTitle>
            <DialogDescription className="text-sm text-slate-500 mt-1">Create a single employee record. Assign extensions via CSV import.</DialogDescription>
          </div>
          <div className="p-6 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600">Full name</label>
              <Input value={addName} onChange={e => setAddName(e.target.value)} className="border-slate-200 bg-slate-50 text-sm focus-visible:ring-indigo-400 focus-visible:bg-white" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600">Email</label>
              <Input value={addEmail} onChange={e => setAddEmail(e.target.value)} type="email" className="border-slate-200 bg-slate-50 text-sm focus-visible:ring-indigo-400 focus-visible:bg-white" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600">Department (optional)</label>
              <Input value={addDept} onChange={e => setAddDept(e.target.value)} className="border-slate-200 bg-slate-50 text-sm focus-visible:ring-indigo-400 focus-visible:bg-white" />
            </div>
            {addError && <p className="text-xs text-rose-600">{addError}</p>}
          </div>
          <div className="px-6 pb-6 flex gap-2">
            <Button variant="outline" onClick={() => setIsAddOpen(false)} disabled={adding} className="flex-1 border-slate-200 text-slate-600 hover:bg-slate-50 text-sm">Cancel</Button>
            <Button onClick={handleAdd} disabled={adding} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-sm">
              {adding ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
              {adding ? "Adding..." : "Add employee"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit employee dialog */}
      <Dialog open={!!editTarget} onOpenChange={v => { if (!saving) setEditTarget(v ? editTarget : null); }}>
        <DialogContent className="bg-white border-0 shadow-2xl max-w-md rounded-2xl p-0 overflow-hidden">
          <div className="p-6 pb-4 border-b" style={{ borderColor: "#eef0f3" }}>
            <DialogTitle className="text-base font-semibold text-slate-900">Edit employee</DialogTitle>
            <DialogDescription className="text-sm text-slate-500 mt-1">Update name, email, or department.</DialogDescription>
          </div>
          <div className="p-6 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600">Full name</label>
              <Input value={editName} onChange={e => setEditName(e.target.value)} className="border-slate-200 bg-slate-50 text-sm focus-visible:ring-indigo-400 focus-visible:bg-white" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600">Email</label>
              <Input value={editEmail} onChange={e => setEditEmail(e.target.value)} type="email" className="border-slate-200 bg-slate-50 text-sm focus-visible:ring-indigo-400 focus-visible:bg-white" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600">Department</label>
              <Input value={editDept} onChange={e => setEditDept(e.target.value)} className="border-slate-200 bg-slate-50 text-sm focus-visible:ring-indigo-400 focus-visible:bg-white" />
            </div>
            {editError && <p className="text-xs text-rose-600">{editError}</p>}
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

      {/* Delete single employee dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={v => { if (!deleting) setDeleteTarget(v ? deleteTarget : null); }}>
        <DialogContent className="bg-white border-0 shadow-2xl max-w-sm rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-slate-900">Delete employee?</DialogTitle>
            <DialogDescription className="text-sm text-slate-500 mt-1">
              <strong className="text-slate-700">{deleteTarget?.name}</strong> and their extension assignments will be permanently removed. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 mt-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting} className="flex-1 border-slate-200 text-slate-600 hover:bg-slate-50 text-sm">Cancel</Button>
            <Button onClick={handleDelete} disabled={deleting} className="flex-1 bg-rose-600 hover:bg-rose-700 text-white text-sm gap-1.5">
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              {deleting ? "Deleting..." : "Delete employee"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Clear all employees dialog */}
      <Dialog open={isClearAllOpen} onOpenChange={v => { if (!clearingAll) setIsClearAllOpen(v); }}>
        <DialogContent className="bg-white border-0 shadow-2xl max-w-sm rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-slate-900">Clear entire roster?</DialogTitle>
            <DialogDescription className="text-sm text-slate-500 mt-1">
              All <strong className="text-slate-700">{employees.length}</strong> employees and their extension assignments will be permanently removed. Use this before re-importing a roster CSV. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 mt-2">
            <Button variant="outline" onClick={() => setIsClearAllOpen(false)} disabled={clearingAll} className="flex-1 border-slate-200 text-slate-600 hover:bg-slate-50 text-sm">Cancel</Button>
            <Button onClick={handleClearAll} disabled={clearingAll} className="flex-1 bg-rose-600 hover:bg-rose-700 text-white text-sm gap-1.5">
              {clearingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
              {clearingAll ? "Clearing..." : "Clear all"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
