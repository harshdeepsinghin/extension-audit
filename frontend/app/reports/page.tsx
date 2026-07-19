"use client";

import React, { useState } from "react";
import { FileText, Download, ShieldCheck, CheckCircle2, FileSpreadsheet } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/lib/config";

export default function ReportsExport() {
  const [downloading, setDownloading] = useState(false);

  const handleDownload = () => {
    setDownloading(true);
    window.location.href = `${API_BASE}/reports/export`;
    setTimeout(() => setDownloading(false), 2500);
  };

  const useCases = [
    "CISO security briefings",
    "SIEM log ingestion",
    "Enterprise risk audits",
    "Compliance documentation",
  ];

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-lg font-semibold text-slate-900">Reports</h1>
        <p className="text-sm text-slate-400 mt-0.5">Export audit findings and compliance data for external review</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
        {/* Main export card */}
        <Card className="md:col-span-2 border-0 shadow-sm bg-white p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center flex-shrink-0">
              <FileText className="w-5 h-5 text-indigo-500" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-800">Security audit report</h2>
              <p className="text-sm text-slate-500 mt-1 leading-relaxed">
                Downloads a full CSV log of all scanned extensions including permission counts, static scanner detections,
                risk scoring indices, final classifications, and remediation recommendations.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t flex items-center justify-between gap-4" style={{ borderColor: "#eef0f3" }}>
            <p className="text-xs text-slate-400">
              Format: <span className="font-mono font-medium text-slate-600">CSV</span>
              <span className="mx-2 text-slate-300">·</span>
              Generated on-demand from live data
            </p>
            <Button
              onClick={handleDownload}
              disabled={downloading}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm gap-1.5 shrink-0"
            >
              <Download className={`w-4 h-4 ${downloading ? "animate-bounce" : ""}`} />
              {downloading ? "Preparing..." : "Download report"}
            </Button>
          </div>
        </Card>

        {/* Use cases sidebar */}
        <Card className="border-0 shadow-sm bg-white p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <p className="text-sm font-medium text-slate-700">Common uses</p>
          </div>
          <ul className="space-y-2.5">
            {useCases.map((use) => (
              <li key={use} className="flex items-center gap-2.5 text-sm text-slate-500">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                {use}
              </li>
            ))}
          </ul>
          <div className="pt-3 border-t text-xs text-slate-400 leading-relaxed" style={{ borderColor: "#eef0f3" }}>
            Report data updates as extensions are scanned or new rosters are imported.
          </div>
        </Card>
      </div>
    </div>
  );
}
