"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ShieldAlert, RefreshCw, AlertTriangle, CheckCircle2, ExternalLink,
  User, ShieldCheck, AlertCircle, ArrowLeft, Trash2, Loader2,
  ChevronDown, ChevronUp, Info, Eye, Lock, Zap, Globe, Database,
  MousePointer, Clipboard, History, Wifi, Code2, Terminal,
  Copy, Download
} from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from "recharts";
import { Card } from "@/components/ui/card";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { API_BASE } from "@/lib/config";

// ─── Permission knowledge base ─────────────────────────────────────────────
const PERMISSION_INFO: Record<string, {
  icon: React.ReactNode;
  what: string;
  why: string;
  risk: string;
  example?: string;
}> = {
  tabs: {
    icon: <Eye className="w-3.5 h-3.5 text-amber-500" />,
    what: "Lets the extension read the URL, title, and favicon of every tab you have open — even in different windows.",
    why: "Used legitimately for tab managers, link savers, and session restorers. Misused to profile your browsing history in real time.",
    risk: "Medium — your open tabs reveal which websites you use, when, and how often.",
    example: "A coupon extension using this to log every site you visit and sell that data to advertisers.",
  },
  activeTab: {
    icon: <MousePointer className="w-3.5 h-3.5 text-blue-500" />,
    what: "Grants access to the currently active tab only when you click the extension's button — not all tabs passively.",
    why: "The safer alternative to 'tabs'. Considered low-risk because it requires your explicit gesture.",
    risk: "Low — it can only inspect the one page you are actively clicking on.",
  },
  storage: {
    icon: <Database className="w-3.5 h-3.5 text-blue-400" />,
    what: "Allows the extension to save and retrieve data using Chrome's built-in key/value storage — similar to localStorage but tied to the extension.",
    why: "Almost every extension uses this to save settings, user preferences, or cached data.",
    risk: "Low — it can only read its own storage, not yours. Harmless in isolation.",
  },
  cookies: {
    icon: <Lock className="w-3.5 h-3.5 text-rose-500" />,
    what: "Grants read/write access to cookies for any website that matches the extension's host permissions.",
    why: "Used by password managers and session sync tools. Also used by malware to steal authentication tokens.",
    risk: "High — session cookies contain your login tokens. Stealing them can grant full account access without your password.",
    example: "An extension reads your Google session cookie and sends it to an attacker who then logs into your Gmail.",
  },
  history: {
    icon: <History className="w-3.5 h-3.5 text-rose-400" />,
    what: "Provides full access to your browser history — every URL you have ever visited, with timestamps.",
    why: "Used by history exporters, backup tools, and analytics dashboards. Rarely needed by legitimate extensions.",
    risk: "High — your full browsing history is highly sensitive personal data. Covered under most privacy laws.",
    example: "An extension silently uploads your complete browsing history to a third-party analytics server.",
  },
  clipboardRead: {
    icon: <Clipboard className="w-3.5 h-3.5 text-orange-500" />,
    what: "Lets the extension read whatever is currently in your clipboard — text, images, files.",
    why: "Used by clipboard managers and password tools. Rarely needed elsewhere.",
    risk: "High — your clipboard often contains passwords, API keys, bank account numbers, or confidential text.",
    example: "You copy a Bitcoin address. A malicious extension reads it and replaces it with the attacker's address.",
  },
  scripting: {
    icon: <Code2 className="w-3.5 h-3.5 text-orange-500" />,
    what: "Allows the extension to inject and execute arbitrary JavaScript into web pages you visit.",
    why: "Core to all content-script-based extensions: ad blockers, dark-mode tools, grammar checkers.",
    risk: "High — injected scripts run with the same trust as the page. They can read form inputs, steal data, or modify page content.",
    example: "An extension injects a script into your banking page that captures your password as you type.",
  },
  webRequest: {
    icon: <Wifi className="w-3.5 h-3.5 text-rose-600" />,
    what: "Intercepts every network request your browser makes before it leaves your computer — across all tabs and all sites.",
    why: "Legitimate uses: ad blocking, parental controls. But this is the most powerful permission in Chrome.",
    risk: "Critical — the extension can read or modify any HTTP request or response, including login credentials and banking data.",
    example: "An extension sits between you and your bank, reads your password, and logs it to a remote server.",
  },
  webRequestBlocking: {
    icon: <Wifi className="w-3.5 h-3.5 text-rose-700" />,
    what: "Like webRequest, but also allows the extension to block or modify requests before they are sent.",
    why: "Used by advanced ad blockers and content filters.",
    risk: "Critical — can silently redirect your login forms, strip security headers, or block your antivirus update checks.",
  },
  debugger: {
    icon: <Terminal className="w-3.5 h-3.5 text-rose-700" />,
    what: "Attaches Chrome's DevTools debugger API to any open tab — the same protocol used by developers for debugging.",
    why: "Almost no legitimate consumer extension needs this. Used by developer tool extensions.",
    risk: "Critical — grants full code execution, memory inspection, and network interception for any tab. Equivalent to a keylogger in the wrong hands.",
  },
  proxy: {
    icon: <Globe className="w-3.5 h-3.5 text-rose-600" />,
    what: "Allows the extension to control which proxy server all your browser traffic routes through.",
    why: "Used by VPN extensions and corporate network tools.",
    risk: "Critical — an attacker-controlled proxy sees all your unencrypted traffic and can perform MITM attacks on HTTPS.",
  },
  management: {
    icon: <Zap className="w-3.5 h-3.5 text-orange-600" />,
    what: "Allows the extension to list, enable, disable, or uninstall other extensions installed in your browser.",
    why: "Used by extension managers. Almost never legitimately needed.",
    risk: "High — can disable your security extensions (ad blockers, password managers) or install malware extensions.",
    example: "A malicious extension silently disables uBlock Origin so ads and trackers can load freely.",
  },
  nativeMessaging: {
    icon: <Terminal className="w-3.5 h-3.5 text-rose-700" />,
    what: "Allows the extension to communicate with a native application installed on your operating system.",
    why: "Used by password managers that need to read from a local keychain, or developer tools needing OS access.",
    risk: "Critical — breaks the browser sandbox entirely. The native app can read files, run shell commands, and access any OS resource.",
  },
  notifications: {
    icon: <Info className="w-3.5 h-3.5 text-blue-400" />,
    what: "Lets the extension show desktop notifications in your operating system notification center.",
    why: "Used for alerts, reminders, and messaging apps.",
    risk: "Low — mostly a UX permission. Can be used annoyingly for spam, but cannot access sensitive data.",
  },
  alarms: {
    icon: <Info className="w-3.5 h-3.5 text-blue-400" />,
    what: "Allows the extension to schedule code to run at a specific time or on a repeating interval — even when you are not actively using it.",
    why: "Used for syncing data in the background, checking for updates, or triggering periodic tasks.",
    risk: "Low — harmless alone. Combined with other permissions, it can enable persistent background surveillance.",
  },
  "<all_urls>": {
    icon: <Globe className="w-3.5 h-3.5 text-rose-500" />,
    what: "Grants the extension access to every website you visit — no exceptions.",
    why: "Used by broad content scripts (ad blockers, grammar checkers). Massively over-broad for most use cases.",
    risk: "High — the extension can read and modify any page content, form data, or visible information on any website you visit.",
    example: "An extension reads your email on Gmail, your messages on Slack, and your passwords on banking sites.",
  },
  "https://*/*": {
    icon: <Globe className="w-3.5 h-3.5 text-orange-500" />,
    what: "Grants access to every HTTPS website — effectively every secure site you visit.",
    why: "Similar to <all_urls> but restricted to HTTPS. Still extremely broad.",
    risk: "High — access to all your banking, social media, email, and personal data on every secure site.",
  },
  "http://*/*": {
    icon: <Globe className="w-3.5 h-3.5 text-amber-500" />,
    what: "Grants access to every HTTP (non-secure) website you visit.",
    why: "Less sensitive than HTTPS but still very broad.",
    risk: "Medium — HTTP sites may still carry session data, form inputs, and personal content.",
  },
};

const getPermissionInfo = (name: string) => {
  if (PERMISSION_INFO[name]) return PERMISSION_INFO[name];
  // Fuzzy match for host patterns
  if (name.startsWith("http")) {
    return {
      icon: <Globe className="w-3.5 h-3.5 text-amber-500" />,
      what: `Grants the extension access to all pages matching the pattern: ${name}`,
      why: "Host permissions let the extension read and modify page content, intercept form inputs, and execute scripts on matching URLs.",
      risk: "Medium-High depending on how specific the pattern is.",
      example: undefined as string | undefined,
    };
  }
  return null;
};

// ─── Risk weight scale explanation ────────────────────────────────────────
const riskWeightLabel = (w: number) => {
  if (w >= 50) return { label: "Critical risk", color: "text-rose-600" };
  if (w >= 30) return { label: "High risk", color: "text-orange-600" };
  if (w >= 15) return { label: "Medium risk", color: "text-amber-600" };
  return { label: "Low risk", color: "text-emerald-600" };
};

// ─── Type helpers & Badge utilities ──────────────────────────────────────────

const severityStyle = (sev: string) => {
  const m: Record<string, string> = {
    Critical: "bg-rose-50 text-rose-700 ring-1 ring-rose-100",
    High: "bg-orange-50 text-orange-700 ring-1 ring-orange-100",
    Medium: "bg-amber-50 text-amber-700 ring-1 ring-amber-100",
    Low: "bg-blue-50 text-blue-700 ring-1 ring-blue-100"
  };
  return m[sev] ?? "bg-slate-100 text-slate-500";
};

const verdictStyle = (rec: string) => {
  if (rec === "Allow") return "bg-emerald-50 border-emerald-100 text-emerald-800";
  if (rec === "Monitor") return "bg-amber-50 border-amber-100 text-amber-800";
  if (rec === "Restrict / Ask User") return "bg-orange-50 border-orange-100 text-orange-800";
  return "bg-rose-50 border-rose-100 text-rose-800";
};

// ─── Expandable Permission Row ─────────────────────────────────────────────
function PermissionRow({ p }: { p: Permission }) {
  const [expanded, setExpanded] = useState(false);
  const info = getPermissionInfo(p.permission_name);
  const { label, color } = riskWeightLabel(p.risk_weight);

  return (
    <>
      <TableRow
        onClick={() => setExpanded(e => !e)}
        className="hover:bg-slate-50/60 border-b transition-colors cursor-pointer select-none"
        style={{ borderColor: "#eef0f3" }}
      >
        <TableCell className="py-3.5 px-5">
          <div className="flex items-center gap-2.5">
            {info?.icon ?? <Info className="w-3.5 h-3.5 text-slate-300" />}
            <span className="font-mono text-sm text-slate-700">{p.permission_name}</span>
            {info && (
              <span className="text-[10px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded font-medium">
                {expanded ? "hide info" : "what is this?"}
              </span>
            )}
          </div>
        </TableCell>
        <TableCell className="py-3.5 px-5 text-center">
          <span className={`inline-flex px-2 py-0.5 rounded-md text-xs font-medium ${
            p.type === "host"
              ? "bg-violet-50 text-violet-700 ring-1 ring-violet-100"
              : "bg-blue-50 text-blue-700 ring-1 ring-blue-100"
          }`}>
            {p.type === "host" ? "Host access" : "API"}
          </span>
        </TableCell>
        <TableCell className="py-3.5 px-5 text-center">
          <div className="flex flex-col items-center gap-0.5">
            <span className={`font-mono text-sm font-semibold ${
              p.risk_weight >= 50 ? "text-rose-600" :
              p.risk_weight >= 30 ? "text-orange-600" :
              p.risk_weight >= 15 ? "text-amber-600" : "text-emerald-600"
            }`}>{p.risk_weight}</span>
            <span className={`text-[10px] font-medium ${color}`}>{label}</span>
          </div>
        </TableCell>
        <TableCell className="py-3.5 px-3 text-slate-300 text-right">
          {expanded ? <ChevronUp className="w-3.5 h-3.5 inline" /> : <ChevronDown className="w-3.5 h-3.5 inline" />}
        </TableCell>
      </TableRow>

      {expanded && info && (
        <TableRow className="border-b" style={{ borderColor: "#eef0f3", backgroundColor: "#f8f9fc" }}>
          <TableCell colSpan={4} className="px-5 py-4">
            <div className="space-y-3 max-w-2xl">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-slate-500">What it does</p>
                <p className="text-sm text-slate-700 leading-relaxed">{info.what}</p>
              </div>
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-slate-500">Why extensions request it</p>
                <p className="text-sm text-slate-600 leading-relaxed">{info.why}</p>
              </div>
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-slate-500">Security concern</p>
                <p className="text-sm text-slate-600 leading-relaxed">{info.risk}</p>
              </div>
              {info.example && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-100">
                  <p className="text-xs font-semibold text-rose-700 mb-1">Real-world attack scenario</p>
                  <p className="text-xs text-rose-600 leading-relaxed">{info.example}</p>
                </div>
              )}
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

import {
  getExtensionById, saveExtension, deleteExtension as removeExtensionFromDB, ExtensionDetail, Permission, Finding
} from "@/lib/db";

// ─── Main component ────────────────────────────────────────────────────────
export default function ExtensionDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [ext, setExt] = useState<ExtensionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rescanning, setRescanning] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchDetail = async (showLoading = false) => {
    try {
      if (showLoading) setLoading(true);
      const targetId = Number(id);
      if (isNaN(targetId)) throw new Error("Invalid extension ID.");

      const data = await getExtensionById(targetId);
      if (!data) throw new Error("Extension profile not found in local storage.");
      setExt(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Extension not found.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { 
    const timer = setTimeout(() => {
      if (id) fetchDetail(false); 
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleDelete = async () => {
    if (!ext) return;
    setDeleting(true);
    try {
      await removeExtensionFromDB(ext.id);
      router.push("/extensions");
    } catch (err) {
      alert("Failed to delete: " + (err instanceof Error ? err.message : String(err)));
      setDeleting(false);
    }
  };

  const handleRescan = async () => {
    if (!ext) return;
    try {
      setRescanning(true);
      const res = await fetch(`${API_BASE}/extensions/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: "cws_id", value: ext.extension_id }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.detail || "Rescan failed"); }
      const freshData = await res.json();
      freshData.id = ext.id; // Preserve local ID
      await saveExtension(freshData);
      await fetchDetail(true);
    } catch (err) {
      alert("Rescan failed: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setRescanning(false);
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center h-[50vh] gap-3">
      <RefreshCw className="w-5 h-5 text-indigo-500 animate-spin" />
      <span className="text-sm text-slate-400">Loading extension profile...</span>
    </div>
  );

  if (error || !ext) return (
    <Card className="max-w-lg mx-auto mt-12 border-0 shadow-sm bg-white p-8 text-center">
      <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto mb-4" />
      <p className="text-sm font-medium text-slate-800 mb-4">{error || "Extension not found."}</p>
      <Link href="/extensions"><Button variant="outline" size="sm" className="border-slate-200 text-slate-600">Back to extensions</Button></Link>
    </Card>
  );

  const currentVer = ext.current_version_detail;
  const score = currentVer?.risk_score;
  const permissions = currentVer?.permissions || [];
  const findings = currentVer?.findings || [];
  const reputation = ext.reputation;

  const generateMarkdownReport = () => {
    if (!ext) return "";
    let md = `# Security Audit Report: ${ext.name}\n\n`;
    md += `## Metadata\n`;
    md += `- **Extension ID**: ${ext.extension_id}\n`;
    md += `- **Developer**: ${ext.developer}\n`;
    md += `- **Current Version**: ${ext.current_version}\n`;
    if (ext.store_url) {
      md += `- **Chrome Web Store URL**: [Link](${ext.store_url})\n`;
    }
    md += `\n## Security Verdict\n`;
    if (score) {
      md += `- **Recommendation**: ${score.recommendation}\n`;
      md += `- **Classification**: ${score.classification}\n`;
      md += `- **Total Score**: ${score.total_score}/100\n`;
      md += `  - *Permission Score*: ${score.permission_score}\n`;
      md += `  - *Code Score*: ${score.code_score}\n`;
      md += `  - *Privacy Score*: ${score.privacy_score}\n`;
      md += `  - *Reputation Score*: ${score.reputation_score}\n`;
      md += `  - *Maintenance Score*: ${score.maintenance_score}\n`;
    } else {
      md += `*Security scores pending.*\n`;
    }
    
    md += `\n## Permissions Requested (${permissions.length})\n`;
    if (permissions.length > 0) {
      md += `| Permission | Type | Risk Weight |\n`;
      md += `| :--- | :--- | :--- |\n`;
      permissions.forEach(p => {
        md += `| \`${p.permission_name}\` | ${p.type} | ${p.risk_weight} |\n`;
      });
    } else {
      md += `No permissions requested.\n`;
    }
    
    md += `\n## Code Analysis Findings (${findings.length})\n`;
    if (findings.length > 0) {
      findings.forEach((f, idx) => {
        md += `### ${idx + 1}. [${f.severity.toUpperCase()}] ${f.rule_id}\n`;
        md += `- **Category**: ${f.category}\n`;
        md += `- **File**: \`${f.file_path}\`${f.line_number ? ` (Line ${f.line_number})` : ""}\n`;
        md += `- **Description**: ${f.description}\n`;
        if (f.snippet) {
          md += `\n\`\`\`javascript\n${f.snippet.replace(/`/g, "\\`").substring(0, 1000)}\n\`\`\`\n`;
        }
        md += `\n`;
      });
    } else {
      md += `No suspicious code patterns detected.\n`;
    }
    
    md += `\n---\n*Report generated by ExtensionAudit on ${new Date().toLocaleString()}*`;
    return md;
  };

  const handleCopyReport = () => {
    const md = generateMarkdownReport();
    if (!md) return;
    navigator.clipboard.writeText(md);
    alert("Analysis report copied to clipboard in Markdown format!");
  };

  const handleExportMarkdown = () => {
    const md = generateMarkdownReport();
    if (!md) return;
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `extension_audit_${ext.extension_id}.md`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const scoreChartData = score ? [
    { name: "Permissions", value: score.permission_score, color: "#4f46e5" },
    { name: "Code", value: score.code_score, color: "#3b82f6" },
    { name: "Privacy", value: score.privacy_score, color: "#10b981" },
    { name: "Reputation", value: score.reputation_score, color: "#eab308" },
    { name: "Maintenance", value: score.maintenance_score, color: "#8b5cf6" },
  ] : [];

  // Sort permissions: highest risk first
  const sortedPermissions = [...permissions].sort((a, b) => b.risk_weight - a.risk_weight);
  const highRiskCount = permissions.filter(p => p.risk_weight >= 30).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top bar */}
      <div className="flex items-center justify-between">
        <Link href="/extensions" className="inline-flex items-center text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors gap-1.5">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to extensions
        </Link>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={handleExportMarkdown} className="border-slate-200 text-slate-600 hover:bg-slate-50 gap-1.5 text-xs font-medium">
            <Download className="w-3.5 h-3.5" /> Export Markdown
          </Button>
          <Button size="sm" variant="outline" onClick={handleRescan} disabled={rescanning} className="border-slate-200 text-slate-600 hover:bg-slate-50 gap-1.5 text-xs font-medium">
            <RefreshCw className={`w-3.5 h-3.5 ${rescanning ? "animate-spin" : ""}`} />
            {rescanning ? "Rescanning..." : "Re-audit"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShowDeleteConfirm(true)} className="border-rose-200 text-rose-600 hover:bg-rose-50 gap-1.5 text-xs font-medium">
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </Button>
        </div>
      </div>

      {/* Hero header card */}
      <Card className="border-0 shadow-sm bg-white p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          {/* Ext info */}
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-50 to-slate-100 border border-slate-100 flex items-center justify-center flex-shrink-0 text-indigo-600 font-bold text-lg shadow-sm">
              {ext.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ext.logo_url} alt={ext.name} className="w-8 h-8 object-contain rounded-lg" />
              ) : (
                ext.name.charAt(0).toUpperCase()
              )}
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl font-bold text-slate-900">{ext.name}</h1>
                {score && (
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${severityStyle(score.classification)}`}>
                    {score.classification}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 flex items-center gap-3">
                <span className="flex items-center gap-1"><User className="w-3 h-3 text-slate-300" /> {ext.developer}</span>
                <span className="font-mono text-slate-300">•</span>
                <span className="font-mono">{ext.extension_id}</span>
                {ext.store_url && (
                  <>
                    <span className="font-mono text-slate-300">•</span>
                    <a href={ext.store_url} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline flex items-center gap-0.5 font-medium">
                      Web Store <ExternalLink className="w-3 h-3" />
                    </a>
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Verdict highlight */}
          {score && (
            <div className={`p-4 rounded-xl border flex items-center gap-3 ${verdictStyle(score.recommendation)}`}>
              {score.recommendation === "Allow" ? <CheckCircle2 className="w-6 h-6 text-emerald-600 flex-shrink-0" /> :
               score.recommendation === "Monitor" ? <ShieldCheck className="w-6 h-6 text-amber-600 flex-shrink-0" /> :
               score.recommendation === "Restrict / Ask User" ? <AlertCircle className="w-6 h-6 text-orange-600 flex-shrink-0" /> :
               <ShieldAlert className="w-6 h-6 text-rose-600 flex-shrink-0" />}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider opacity-75">Recommendation</p>
                <p className="text-sm font-bold mt-0.5">{score.recommendation}</p>
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Tabs */}
      <Tabs defaultValue="overview">
        <TabsList className="bg-white border shadow-sm rounded-xl p-1 h-auto gap-0.5" style={{ borderColor: "#eef0f3" }}>
          {[
            { value: "overview", label: "Overview" },
            { value: "permissions", label: `Permissions (${permissions.length})` },
            { value: "findings", label: `Code findings (${findings.length})` },
            { value: "history", label: `Version history (${(ext?.versions || []).length})` },
          ].map(tab => (
            <TabsTrigger key={tab.value} value={tab.value}
              className="px-4 py-2 text-sm rounded-lg data-[state=active]:bg-indigo-50 data-[state=active]:text-indigo-700 data-[state=active]:shadow-none text-slate-500 hover:text-slate-700">
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* Overview tab */}
        <TabsContent value="overview" className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="border-0 shadow-sm bg-white p-5">
            <p className="text-sm font-medium text-slate-700 mb-1">Risk vector breakdown</p>
            <p className="text-xs text-slate-400 mb-4">How each factor contributes to the total risk score (0–100 per vector)</p>
            <div className="h-56">
              {scoreChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={scoreChartData} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <XAxis type="number" domain={[0, 100]} stroke="#94a3b8" tick={{ fontSize: 10 }} />
                    <YAxis dataKey="name" type="category" stroke="#94a3b8" tick={{ fontSize: 10 }} width={85} />
                    <Tooltip contentStyle={{ background: "#fff", border: "1px solid #eef0f3", borderRadius: 8, fontSize: 12, boxShadow: "0 4px 12px rgba(0,0,0,0.06)" }}
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      formatter={(v: any) => [`${v}/100`, "Score"]} />
                    <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                      {scoreChartData.map((e, i) => <Cell key={i} fill={e.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : <div className="flex items-center justify-center h-full text-sm text-slate-400">No score breakdown</div>}
            </div>
          </Card>

          <Card className="border-0 shadow-sm bg-white p-5 space-y-4">
            <p className="text-sm font-medium text-slate-700">Audit metadata &amp; reputation</p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <p className="text-slate-400 font-medium">Store rating</p>
                <p className="text-base font-semibold text-slate-800 mt-1">
                  {ext.reputation ? `${ext.reputation.store_rating} ★` : "Unlisted / Local"}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <p className="text-slate-400 font-medium">Active installs</p>
                <p className="text-base font-semibold text-slate-800 mt-1">
                  {ext.reputation ? ext.reputation.install_count : "Local"}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <p className="text-slate-400 font-medium">Publisher status</p>
                <p className="text-sm font-semibold text-slate-800 mt-1">
                  {ext.reputation?.developer_verified ? "Verified Publisher" : "Unverified"}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <p className="text-slate-400 font-medium">High risk permissions</p>
                <p className="text-base font-semibold text-slate-800 mt-1">{highRiskCount}</p>
              </div>
            </div>
          </Card>
        </TabsContent>

        {/* Permissions tab */}
        <TabsContent value="permissions" className="mt-4">
          <Card className="border-0 shadow-sm bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent border-b" style={{ borderColor: "#eef0f3" }}>
                  <TableHead className="py-3 px-5 text-xs font-medium text-slate-400">Permission</TableHead>
                  <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-center">Type</TableHead>
                  <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-center">Risk weight</TableHead>
                  <TableHead className="py-3 px-3 w-8" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {permissions.map((p) => <PermissionRow key={p.id || p.permission_name} p={p} />)}
                {permissions.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-10 text-center text-sm text-slate-400">No special permissions requested.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {/* Findings tab */}
        <TabsContent value="findings" className="mt-4">
          {findings.length > 0 ? (
            <div className="space-y-3">
              {findings.map((f) => (
                <Card key={f.id || f.rule_id} className="border-0 shadow-sm bg-white p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-xs font-semibold ${severityStyle(f.severity)}`}>{f.severity}</span>
                      <span className="font-mono text-xs text-slate-500 font-medium">{f.rule_id}</span>
                    </div>
                    <span className="text-xs text-slate-400 font-mono">{f.file_path}{f.line_number ? `:${f.line_number}` : ""}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-800">{f.description}</p>
                  {f.snippet && (
                    <div className="p-3 rounded-lg bg-slate-900 font-mono text-xs text-slate-200 overflow-x-auto">
                      <code>{f.snippet}</code>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          ) : (
            <Card className="border-0 shadow-sm bg-white p-10 text-center text-sm text-slate-400">
              No code vulnerabilities or suspicious patterns detected in static analysis.
            </Card>
          )}
        </TabsContent>

        {/* History tab */}
        <TabsContent value="history" className="mt-4">
          <Card className="border-0 shadow-sm bg-white p-6">
            <div className="relative border-l-2 border-slate-100 ml-2 space-y-7 py-1">
              {(ext?.versions || []).map(ver => {
                let diff: { added?: string[]; removed?: string[] } | null = null;
                if (ver.permission_diff) {
                  try { diff = JSON.parse(ver.permission_diff); } catch {}
                }
                return (
                  <div key={ver.id} className="relative pl-7">
                    <div className={`absolute left-[-7px] top-1 w-3.5 h-3.5 rounded-full border-2 ${ver.is_current ? "bg-indigo-600 border-white shadow-md shadow-indigo-200" : "bg-white border-slate-300"}`} />
                    <div>
                      <div className="flex items-center gap-2.5 mb-1.5">
                        <span className="text-sm font-semibold text-slate-800">Version {ver.version}</span>
                        {ver.is_current && <span className="px-1.5 py-0.5 rounded text-xs font-medium bg-indigo-50 text-indigo-700">Current scan</span>}
                        <span className="text-xs text-slate-400">{new Date(ver.scanned_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
                      </div>
                      {diff ? (
                        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-100 max-w-md">
                          <p className="text-xs font-semibold text-rose-700 flex items-center gap-1.5 mb-2">
                            <ShieldAlert className="w-3.5 h-3.5" /> Permission creep detected
                          </p>
                          <p className="text-xs text-rose-600 mb-2">This version requested new permissions that were not present before. This is a high-severity signal regardless of what the new permissions are.</p>
                          {Array.isArray(diff.added) && diff.added.length > 0 && <p className="text-xs text-rose-700">Added: {diff.added.map((p: string) => <code key={p} className="font-mono bg-white px-1.5 py-0.5 rounded mr-1">{p}</code>)}</p>}
                          {Array.isArray(diff.removed) && diff.removed.length > 0 && <p className="text-xs text-rose-700 mt-1">Removed: {diff.removed.map((p: string) => <code key={p} className="font-mono bg-white px-1.5 py-0.5 rounded mr-1">{p}</code>)}</p>}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">No permission changes detected from the prior version snapshot</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Delete confirm dialog */}
      <Dialog open={showDeleteConfirm} onOpenChange={v => { if (!deleting) setShowDeleteConfirm(v); }}>
        <DialogContent className="bg-white border-0 shadow-2xl max-w-sm rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-slate-900">Delete extension?</DialogTitle>
            <DialogDescription className="text-sm text-slate-500 mt-1">
              <strong className="text-slate-700">{ext?.name}</strong> and all associated scan history, permissions data, code findings, and risk scores will be permanently removed.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 mt-5">
            <Button variant="outline" onClick={() => setShowDeleteConfirm(false)} disabled={deleting} className="flex-1 border-slate-200 text-slate-600 text-sm">Cancel</Button>
            <Button onClick={handleDelete} disabled={deleting} className="flex-1 bg-rose-600 hover:bg-rose-700 text-white text-sm gap-1.5">
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              {deleting ? "Deleting..." : "Delete permanently"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
