"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PhaseOneIcon, type PhaseOneIconName } from "@/design/PhaseOneIcon";
import { phaseOneFont } from "@/design/phaseOneFont";
import { BrandLogo } from "@/design/BrandLogo";
import { usePathname } from "next/navigation";

const navigation: Array<{ heading: string; links: Array<{ label: string; href: string; icon: PhaseOneIconName }> }> = [
  { heading: "Operations", links: [
    { label: "Dashboard", href: "/admin", icon: "dashboard" },
    { label: "Locations", href: "/admin/locations", icon: "locations" },
    { label: "Routes / Assignments", href: "/admin/routes", icon: "routes" },
    { label: "Pending Warehouse Counts", href: "/admin/warehouse-pending", icon: "warehouse" },
    { label: "Load History", href: "/admin/load-history", icon: "history" },
  ] },
  { heading: "Administration", links: [
    { label: "Users", href: "/admin/users", icon: "users" },
    { label: "Load Reports", href: "/admin/reports", icon: "reports" },
    { label: "Transaction Reports", href: "/admin/transaction-reports", icon: "transactions" },
  ] },
];

export function AdminDashboardShell({ children, userName, loggingOut, error, onLogout }: {
  children: React.ReactNode;
  userName: string;
  loggingOut: boolean;
  error: string;
  onLogout: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const pageTitle = pathname.startsWith("/admin/locations") ? "Locations" : pathname === "/admin/routes" ? "Routes / Assignments" : pathname === "/admin/warehouse-pending" ? "Pending Warehouse Counts" : pathname === "/admin/load-history" ? "Load History" : pathname === "/admin/reports" ? "Reports" : pathname === "/admin/users" ? "Users" : pathname.startsWith("/admin/transaction-reports") ? "Transaction Reports" : "Dashboard";
  const initials = userName.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase() || "SB";

  useEffect(() => {
    if (!mobileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setMobileOpen(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileOpen]);

  return (
    <div className={`min-h-screen bg-[#F5F7F5] text-[#202923] lg:flex ${phaseOneFont.className}`}>
      {mobileOpen && <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-30 bg-[#192D25]/50 lg:hidden" />}
      <aside id="admin-navigation" className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-[#192D25] text-white transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${collapsed ? "lg:w-20" : "lg:w-72"} ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className={`flex min-h-20 items-center gap-3 border-b border-white/10 px-5 ${collapsed ? "lg:justify-center lg:px-3" : ""}`}>
          <BrandLogo compact />
          <div className={`min-w-0 ${collapsed ? "lg:hidden" : ""}`}>
            <p className="text-sm font-semibold leading-tight">Spring Back</p>
            <p className="mt-0.5 text-[11px] tracking-wide text-[#AEC6B4]">LOGISTICS HUB</p>
          </div>
          <button type="button" aria-label="Close menu" onClick={() => setMobileOpen(false)} className="ml-auto rounded-lg p-1 text-[#C6D9CA] hover:bg-white/10 lg:hidden"><PhaseOneIcon name="close" className="size-5" /></button>
        </div>

        <nav aria-label="Owner administration" className="flex-1 space-y-6 overflow-y-auto px-3 py-6">
          {navigation.map(({ heading, links }) => <div key={heading}>
            <p className={`mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8FB29B] ${collapsed ? "lg:sr-only" : ""}`}>{heading}</p>
            <div className="space-y-1">{links.map(({ label, href, icon }) => (
              <Link key={href} href={href} title={collapsed ? label : undefined} aria-current={(href === "/admin" ? pathname === href : pathname.startsWith(href)) ? "page" : undefined} onClick={() => setMobileOpen(false)}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${(href === "/admin" ? pathname === href : pathname.startsWith(href)) ? "bg-[#356B45] text-white shadow-sm" : "text-[#C5D5C9] hover:bg-white/10 hover:text-white"} ${collapsed ? "lg:justify-center" : ""}`}>
                <PhaseOneIcon name={icon} className="size-[19px] shrink-0" />
                <span className={collapsed ? "lg:sr-only" : ""}>{label}</span>
              </Link>
            ))}</div>
          </div>)}
        </nav>

        <div className="border-t border-white/10 p-3">
          <div className={`flex items-center gap-3 rounded-xl bg-white/[0.06] p-3 ${collapsed ? "lg:justify-center" : ""}`}>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#356B45] text-xs font-semibold">{initials}</span>
            <div className={`min-w-0 ${collapsed ? "lg:sr-only" : ""}`}><p className="truncate text-sm font-semibold">{userName}</p><p className="text-xs text-[#AEC6B4]">Owner / Admin</p></div>
          </div>
          {error && <p role="alert" className="mt-2 px-2 text-xs text-red-200">{error}</p>}
          <button type="button" onClick={onLogout} disabled={loggingOut} title={collapsed ? "Log out" : undefined}
            className={`mt-2 flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-[#C5D5C9] transition hover:bg-white/10 hover:text-white disabled:opacity-60 ${collapsed ? "lg:justify-center" : ""}`}>
            <PhaseOneIcon name="logout" className="size-[19px] shrink-0" /><span className={collapsed ? "lg:sr-only" : ""}>{loggingOut ? "Signing out…" : "Log out"}</span>
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex min-h-20 items-center gap-4 border-b border-[#DDE5DF] bg-white/90 px-5 backdrop-blur-md sm:px-8 lg:px-10">
          <div className="flex min-w-0 items-center gap-4">
            <button type="button" aria-label={mobileOpen ? "Close navigation" : "Open navigation"} aria-controls="admin-navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen((value) => !value)} className="rounded-lg border border-[#DDE5DF] p-2.5 text-[#356B45] transition hover:bg-[#E8F0E9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#356B45] lg:hidden"><PhaseOneIcon name="menu" className="size-5" /></button>
            <button type="button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-controls="admin-navigation" aria-expanded={!collapsed} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed((value) => !value)} className="hidden rounded-lg border border-[#DDE5DF] p-2.5 text-[#356B45] transition hover:bg-[#E8F0E9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#356B45] lg:inline-flex"><PhaseOneIcon name={collapsed ? "menu" : "collapse"} className="size-5" /></button>
            <div className="min-w-0"><p className="text-xs font-medium uppercase tracking-[0.15em] text-[#6B756F]">Operations</p><p className="truncate text-base font-semibold tracking-tight sm:text-lg" title={pageTitle}>{pageTitle}</p></div>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}
