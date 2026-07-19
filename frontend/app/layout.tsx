import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Sidebar from "@/components/sidebar";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "ExtensionAudit — Extension Security Analysis",
  description: "Enterprise platform for static analysis, permissions auditing, and risk assessment of browser extensions.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} h-full`}>
      <body className="bg-[#f8f9fb] text-slate-900 min-h-full font-sans antialiased">
        <div className="flex min-h-screen">
          <Sidebar />
          <div className="flex-1 flex flex-col min-w-0">
            <header className="h-14 border-b bg-white flex items-center px-6 shrink-0" style={{ borderColor: "#eef0f3" }}>
              <span className="text-xs font-semibold text-slate-400 tracking-wider uppercase">Security Command Center</span>
            </header>
            
            <main className="flex-1 p-6 overflow-y-auto">
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
