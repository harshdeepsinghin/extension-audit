"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Users, FileSpreadsheet, ShieldCheck,
  Activity, ChevronLeft, ChevronRight
} from "lucide-react";
import { cn } from "@/lib/utils";

export default function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("sidebar_collapsed") === "true";
    }
    return false;
  });

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem("sidebar_collapsed", String(next));
  };

  const navItems = [
    { name: "Dashboard", href: "/", icon: LayoutDashboard },
    { name: "Extensions", href: "/extensions", icon: ShieldCheck },
    { name: "Employees", href: "/employees", icon: Users },
    { name: "Reports", href: "/reports", icon: FileSpreadsheet },
  ];

  return (
    <aside
      className="border-r bg-white flex flex-col shrink-0 transition-all duration-200 ease-in-out relative"
      style={{ width: collapsed ? 52 : 240, borderColor: "#eef0f3", minHeight: "100vh" }}
    >
      {/* Floating Toggle button */}
      <button
        onClick={toggleCollapsed}
        className="absolute top-4 right-[-12px] h-6 w-6 rounded-full border bg-white shadow-sm flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors z-50 cursor-pointer"
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        style={{ borderColor: "#eef0f3" }}
      >
        {collapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
      </button>

      {/* Brand */}
      <div
        className="h-14 flex items-center border-b gap-3 overflow-hidden"
        style={{ borderColor: "#eef0f3", padding: collapsed ? "0 12px" : "0 20px" }}
      >
        <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center shadow-sm shadow-indigo-200 shrink-0">
          <Activity className="w-4 h-4 text-white" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <span className="font-semibold text-sm text-slate-900 tracking-tight block truncate">ExtensionAudit</span>
            <span className="block text-[11px] text-slate-400 leading-none mt-0.5">Security Console</span>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-3 space-y-0.5" style={{ padding: collapsed ? "12px 6px" : "12px" }}>
        {navItems.map(item => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.name : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg text-sm transition-all duration-150 group overflow-hidden",
                collapsed ? "justify-center p-2.5" : "px-3 py-2.5",
                isActive
                  ? "bg-indigo-50 text-indigo-700 font-medium"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              )}
            >
              <Icon className={cn(
                "w-4 h-4 flex-shrink-0 transition-colors",
                isActive ? "text-indigo-600" : "text-slate-400 group-hover:text-slate-600"
              )} />
              {!collapsed && <span className="truncate">{item.name}</span>}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
