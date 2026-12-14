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
import { isFailedExtensionName, isPendingExtensionName } from "@/lib/utils";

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

// ─── Type helpers ──────────────────────────────────────────────────────────
interface Permission { id: number; permission_name: string; type: string; risk_weight: number; }
interface Finding { id: number; category: string; rule_id: string; severity: string; file_path: string; line_number: number; snippet: string; description: string; }
interface VersionSchema { id: number; version: string; scanned_at: string; is_current: boolean; permission_diff?: string; }
interface ExtensionDetail {
  id: number; extension_id: string; name: string; developer: string;
  current_version: string; first_seen: string; last_scanned: string; store_url: string | null;
  logo_url?: string | null;
  reputation?: { store_rating: number; install_count: string; last_store_update: string | null; developer_verified: boolean; privacy_policy_url: string | null; fetched_at: string; };
  current_version_detail?: {
    id: number; version: string; scanned_at: string; manifest_json: string;
    permissions: Permission[]; findings: Finding[];
    risk_score?: { permission_score: number; code_score: number; privacy_score: number; reputation_score: number; maintenance_score: number; total_score: number; classification: string; recommendation: string; computed_at: string; };
  };
  versions: VersionSchema[];
}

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

// ─── Main component ────────────────────────────────────────────────────────
export default function ExtensionDetail() {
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
      const res = await fetch(`${API_BASE}/extensions/${id}`);
      if (!res.ok) throw new Error("Extension not found.");
      setExt(await res.json());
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

  const pendingScan = !!ext && isPendingExtensionName(ext.name);

  // A scan queued from the list returns a placeholder row. Poll it so this page
  // fills in when the background analysis finishes, instead of going stale.
  useEffect(() => {
    if (!pendingScan) return;
    const timer = setInterval(() => fetchDetail(false), 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingScan, id]);

  const handleDelete = async () => {
    if (!ext) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_BASE}/extensions/${ext.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) throw new Error("Delete failed");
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
      const res = await fetch(`${API_BASE}/extensions/${ext.id}/rescan`, { method: "POST" });
      if (!res.ok) { const d = await res.json(); throw new Error(d.detail || "Rescan failed"); }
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

  if (pendingScan) return (
    <Card className="max-w-lg mx-auto mt-12 border-0 shadow-sm bg-white p-8 text-center">
      <RefreshCw className="w-8 h-8 text-indigo-500 animate-spin mx-auto mb-4" />
      <p className="text-sm font-semibold text-slate-800">Scan in progress</p>
      <p className="text-sm text-slate-500 mt-2">
        Fetching the package and analyzing <span className="font-mono text-xs">{ext.extension_id}</span>.
        This page updates automatically when the scan finishes.
      </p>
      <Link href="/extensions" className="inline-block mt-5">
        <Button variant="outline" size="sm" className="border-slate-200 text-slate-600">Back to extensions</Button>
      </Link>
    </Card>
  );

  const currentVer = ext.current_version_detail;
  const failedScan = isFailedExtensionName(ext.name);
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
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Back */}
      <Link href="/extensions" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-700 transition-colors">
        <ArrowLeft className="w-3.5 h-3.5" /> Back to extensions
      </Link>

      {/* Header card */}
      <Card className="border-0 shadow-sm bg-white p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {ext.logo_url ? (
              <>
                {/* Store logos are arbitrary remote URLs; next/image domain config would not cover them. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ext.logo_url} alt={ext.name} className="w-12 h-12 rounded-xl object-contain shrink-0 border border-slate-100 p-0.5" />
              </>
            ) : (
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-100 to-violet-100 flex items-center justify-center text-sm font-semibold text-indigo-700 shrink-0">
                {ext.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-semibold text-slate-900">{ext.name}</h1>
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-xs text-slate-500 font-medium">v{ext.current_version}</span>
                {reputation?.developer_verified && (
                  <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-600 text-xs font-medium ring-1 ring-blue-100">Verified publisher</span>
                )}
              </div>
              <p className="text-sm text-slate-400 mt-0.5 flex items-center gap-3 flex-wrap">
                <span className="flex items-center gap-1"><User className="w-3.5 h-3.5" />{ext.developer}</span>
                <span className="text-slate-300">·</span>
                <span className="font-mono text-xs">{ext.extension_id}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {ext.store_url && (
              <a href={ext.store_url} target="_blank" rel="noopener noreferrer">
                <Button variant="outline" size="sm" className="border-slate-200 text-slate-600 hover:bg-slate-50 text-sm gap-1.5">
                  Chrome Web Store <ExternalLink className="w-3.5 h-3.5" />
                </Button>
              </a>
            )}
            <Button onClick={handleCopyReport} size="sm" variant="outline" className="border-slate-200 text-slate-600 hover:bg-slate-50 text-sm gap-1.5">
              <Copy className="w-3.5 h-3.5" /> Copy Report
            </Button>
            <Button onClick={handleExportMarkdown} size="sm" variant="outline" className="border-slate-200 text-slate-600 hover:bg-slate-50 text-sm gap-1.5">
              <Download className="w-3.5 h-3.5" /> Export MD
            </Button>
            {!ext.extension_id.startsWith("local_") && (
              <Button onClick={handleRescan} disabled={rescanning} size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm gap-1.5">
                <RefreshCw className={`w-3.5 h-3.5 ${rescanning ? "animate-spin" : ""}`} />
                {rescanning ? "Rescanning..." : "Re-audit"}
              </Button>
            )}
            <Button onClick={() => setShowDeleteConfirm(true)} size="sm" variant="ghost"
              className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-100 gap-1.5 text-sm">
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </Button>
          </div>
        </div>
      </Card>

      {/* Verdict banner */}
      {failedScan && !score && (
        <div className="rounded-xl border px-5 py-4 flex items-start gap-3.5 bg-rose-50 border-rose-100 text-rose-700">
          <AlertTriangle className="w-5 h-5 mt-0.5 flex-shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-semibold">The last scan failed</p>
            <p className="text-sm mt-0.5 text-rose-600/90">
              The package could not be downloaded or analyzed. Check the extension ID, then retry the scan.
            </p>
          </div>
        </div>
      )}

      {score && (
        <div className={`rounded-xl border px-5 py-4 flex items-start gap-3.5 ${verdictStyle(score.recommendation)}`}>
          {["Safe", "Low"].includes(score.classification)
            ? <ShieldCheck className="w-5 h-5 mt-0.5 flex-shrink-0" />
            : <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
          }
          <div>
            <p className="text-sm font-semibold">Security verdict: {score.recommendation}</p>
            <p className="text-xs mt-0.5 opacity-80">
              Classification: <strong>{score.classification}</strong> — Total risk score: <strong>{score.total_score}/100</strong>
              {highRiskCount > 0 && <span className="ml-2">— {highRiskCount} high-risk permission{highRiskCount > 1 ? "s" : ""} detected</span>}
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <Tabs defaultValue="overview">
        <TabsList className="bg-white border shadow-sm rounded-xl p-1 h-auto gap-0.5" style={{ borderColor: "#eef0f3" }}>
          {[
            { value: "overview", label: "Overview" },
            { value: "permissions", label: `Permissions (${permissions.length})` },
            { value: "findings", label: `Code findings (${findings.length})` },
            { value: "history", label: `Version history (${ext.versions.length})` },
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
                    <Bar dataKey="value" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                      {scoreChartData.map((e, i) => <Cell key={i} fill={e.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : <div className="flex items-center justify-center h-full text-sm text-slate-400">No score data available</div>}
            </div>
          </Card>

          <Card className="border-0 shadow-sm bg-white p-5">
            <p className="text-sm font-medium text-slate-700 mb-1">Publisher reputation</p>
            <p className="text-xs text-slate-400 mb-4">Data pulled from the Chrome Web Store listing</p>
            {reputation ? (
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "Store rating", value: reputation.store_rating ? `${reputation.store_rating} ★` : "N/A", tip: "Average user rating out of 5 on the Chrome Web Store" },
                  { label: "Install count", value: reputation.install_count || "N/A", tip: "Approximate number of active installs" },
                  { label: "Last updated", value: reputation.last_store_update || "N/A", tip: "When the developer last published an update — long gaps can mean abandonment" },
                  { label: "Privacy policy", value: reputation.privacy_policy_url ? "Provided" : "Not listed", tip: "Whether the developer has disclosed a privacy policy" },
                ].map(({ label, value, tip }) => (
                  <div key={label} className="rounded-lg p-3 space-y-1" style={{ backgroundColor: "#f8f9fb" }}>
                    <p className="text-[11px] font-medium text-slate-400">{label}</p>
                    <p className="text-sm font-semibold text-slate-800 truncate">{value}</p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{tip}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-36 gap-2">
                <Info className="w-6 h-6 text-slate-300" />
                <p className="text-sm text-slate-400">Store data unavailable for this extension</p>
                <p className="text-xs text-slate-400">This may be a locally uploaded or delisted extension</p>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* Permissions tab */}
        <TabsContent value="permissions" className="mt-4">
          <div className="mb-3 flex items-start gap-2.5 p-4 rounded-xl border" style={{ backgroundColor: "#f8f9fc", borderColor: "#eef0f3" }}>
            <Info className="w-4 h-4 text-indigo-400 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-sm font-medium text-slate-700">Click any permission to see what it does</p>
              <p className="text-sm text-slate-500 mt-0.5">
                Permissions are listed highest risk first. Risk weight (0–100) reflects how much data the permission can expose.
                <strong className="text-slate-600"> Higher weight = more dangerous.</strong>
              </p>
            </div>
          </div>
          <Card className="border-0 shadow-sm bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent border-b" style={{ borderColor: "#eef0f3" }}>
                  <TableHead className="py-3 px-5 text-xs font-medium text-slate-400">Permission name</TableHead>
                  <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-center">Type</TableHead>
                  <TableHead className="py-3 px-5 text-xs font-medium text-slate-400 text-center">Risk weight</TableHead>
                  <TableHead className="py-3 px-3 w-8" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedPermissions.map(p => <PermissionRow key={p.id} p={p} />)}
                {permissions.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-10 text-center text-sm text-slate-400">No permissions found for this version</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {/* Findings tab */}
        <TabsContent value="findings" className="mt-4">
          {findings.length > 0 ? (
            <>
              <div className="mb-3 flex items-start gap-2.5 p-4 rounded-xl border" style={{ backgroundColor: "#f8f9fc", borderColor: "#eef0f3" }}>
                <Info className="w-4 h-4 text-indigo-400 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-700">Static code analysis results</p>
                  <p className="text-sm text-slate-500 mt-0.5">
                    These findings come from scanning the extension&apos;s JavaScript source files for suspicious patterns — dynamic code execution, data exfiltration, tracking scripts, and known attack signatures.
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                {findings.map(f => (
                  <Card key={f.id} className="border-0 shadow-sm bg-white p-5 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${severityStyle(f.severity)}`}>{f.severity}</span>
                        <span className="font-mono text-sm text-slate-700 font-medium">{f.rule_id}</span>
                      </div>
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-500">{f.category}</span>
                    </div>
                    <p className="text-sm text-slate-700 font-medium leading-relaxed">{f.description}</p>
                    <p className="text-xs text-slate-400 font-mono">{f.file_path}{f.line_number ? ` · line ${f.line_number}` : ""}</p>
                    {f.snippet && (
                      <div>
                        <p className="text-[11px] text-slate-400 mb-1.5">Offending code snippet</p>
                        <pre className="bg-slate-950 rounded-xl p-4 text-xs font-mono text-emerald-400 leading-relaxed overflow-x-auto">
                          {f.snippet}
                        </pre>
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            </>
          ) : (
            <Card className="border-0 shadow-sm bg-white py-14 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-700">No code issues detected</p>
              <p className="text-sm text-slate-400 mt-1.5 max-w-xs mx-auto leading-relaxed">
                The static analyzer found no suspicious code patterns, data exfiltration hooks, or known malicious signatures in this extension&apos;s JavaScript files.
              </p>
            </Card>
          )}
        </TabsContent>

        {/* History tab */}
        <TabsContent value="history" className="mt-4">
          <div className="mb-3 flex items-start gap-2.5 p-4 rounded-xl border" style={{ backgroundColor: "#f8f9fc", borderColor: "#eef0f3" }}>
            <Info className="w-4 h-4 text-indigo-400 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-sm font-medium text-slate-700">Version audit trail</p>
              <p className="text-sm text-slate-500 mt-0.5">
                Each time an extension is scanned or re-audited, a version snapshot is saved. If the extension requested new permissions in an update, that&apos;s flagged as <strong className="text-rose-600">permission creep</strong> — a major warning sign.
              </p>
            </div>
          </div>
          <Card className="border-0 shadow-sm bg-white p-6">
            <div className="relative border-l-2 border-slate-100 ml-2 space-y-7 py-1">
              {ext.versions.map(ver => {
                const diff = ver.permission_diff ? JSON.parse(ver.permission_diff) : null;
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
                          {diff.added?.length > 0 && <p className="text-xs text-rose-700">Added: {diff.added.map((p: string) => <code key={p} className="font-mono bg-white px-1.5 py-0.5 rounded mr-1">{p}</code>)}</p>}
                          {diff.removed?.length > 0 && <p className="text-xs text-rose-700 mt-1">Removed: {diff.removed.map((p: string) => <code key={p} className="font-mono bg-white px-1.5 py-0.5 rounded mr-1">{p}</code>)}</p>}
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
