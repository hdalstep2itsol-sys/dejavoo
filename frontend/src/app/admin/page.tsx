"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getAdminDashboard } from "@/dashboards/api";
import { displayUnits, titleCase } from "@/dashboards/format";
import { trailerStatusForUnits, trailerStatusLabel, trailerVisualProgress } from "@/dashboards/trailerStatus";
import type { AdminDashboardData } from "@/dashboards/types";
import { PhaseOneIcon, type PhaseOneIconName } from "@/design/PhaseOneIcon";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import { requestErrorMessage } from "@/locations/errors";
import { displayLoadUnits, ForecastLoadSummary } from "@/dashboards/ForecastLoadSummary";
import { formatForecastCount } from "@/dashboards/forecastPresentation";

const emptyDashboard: AdminDashboardData = {
  summary: { active_locations: 0, ready_loads: 0, awaiting_warehouse_count: 0, open_unclaimed_active_loads: 0 },
  locations: [],
};

const readinessColors = {
  filling: { badge: "bg-[#EEF2EF] text-[#53635A]", bar: "bg-[#82958A]" },
  almost_ready: { badge: "bg-[#FFF4DC] text-[#9A5D09]", bar: "bg-[#D97706]" },
  ready: { badge: "bg-[#E8F0E9] text-[#356B45]", bar: "bg-[#356B45]" },
  over: { badge: "bg-[#FDEAEA] text-[#A63F3F]", bar: "bg-[#B94949]" },
} as const;

export default function AdminPage() {
  const [dashboard, setDashboard] = useState(emptyDashboard);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      setDashboard(await getAdminDashboard());
      setLastRefreshedAt(new Date());
      setError("");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  async function handleRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  useEffect(() => {
    let cancelled = false;
    void getAdminDashboard()
      .then((data) => {
        if (!cancelled) { setDashboard(data); setLastRefreshedAt(new Date()); setError(""); }
      })
      .catch((caught) => { if (!cancelled) setError(requestErrorMessage(caught)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [refresh]);

  const cards: Array<{ label: string; count: number; href: string; icon: PhaseOneIconName; tone: string }> = [
    { label: "Active Locations", count: dashboard.summary.active_locations, href: "#active-locations", icon: "locations", tone: "bg-[#E8F0E9] text-[#356B45]" },
    { label: "Ready Loads (includes forecasts)", count: dashboard.locations.filter((location) => {
      const units = location.active_load ? displayLoadUnits(location.active_load) : null;
      return units !== null && ["ready", "over"].includes(trailerStatusForUnits(units));
    }).length, href: "/admin/routes?status=ready", icon: "truck", tone: "bg-[#E8F0E9] text-[#356B45]" },
    { label: "Awaiting Warehouse Count", count: dashboard.summary.awaiting_warehouse_count, href: "/admin/warehouse-pending", icon: "warehouse", tone: "bg-[#FFF4DC] text-[#D97706]" },
    { label: "Open / Unclaimed Active Loads", count: dashboard.summary.open_unclaimed_active_loads, href: "/admin/routes?assignment=unclaimed", icon: "routes", tone: "bg-[#EDF1F5] text-[#557089]" },
  ];

  return (
    <main className="px-5 pb-12 pt-8 sm:px-8 lg:px-10 lg:pt-10">
      <div className="mx-auto max-w-[1500px]">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.17em] text-[#356B45]">Live operations overview</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#202923] sm:text-4xl">A clear view of your day.</h1>
            <p className="mt-3 text-sm text-[#6B756F]">Monitor trailer readiness and act on the loads that need attention.</p>
          </div>
          <div className="flex flex-col items-start sm:items-end">
            <button type="button" onClick={() => void handleRefresh()} disabled={loading || refreshing}
              className="inline-flex items-center gap-2 rounded-xl border border-[#DDE5DF] bg-white px-4 py-2.5 text-sm font-semibold text-[#356B45] shadow-sm transition hover:border-[#A8C4AE] hover:bg-[#F9FBF9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#356B45] disabled:opacity-50">
              <PhaseOneIcon name="refresh" className={`size-4 ${refreshing ? "animate-spin" : ""}`} />{refreshing ? "Refreshing…" : "Refresh data"}
            </button>
            <p className="mt-2 text-xs text-[#6B756F]">{lastRefreshedAt ? `Updated ${lastRefreshedAt.toLocaleTimeString()}` : "Not refreshed yet"} · Refreshes every minute</p>
          </div>
        </div>

        {error && <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        <section aria-label="Operational summary" className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {cards.map((card, index) => (
            <Link key={card.label} href={card.href} className={`group flex min-h-40 flex-col justify-between rounded-2xl border border-[#DDE5DF] p-5 shadow-[0_4px_20px_rgba(25,45,37,0.035)] transition hover:-translate-y-0.5 hover:border-[#B7CEBC] hover:shadow-md ${index === 0 ? "bg-[#E8F0E9] xl:col-span-2" : "bg-white"}`}>
              <div className="flex items-start justify-between gap-3"><span className={`flex size-11 items-center justify-center rounded-xl ${card.tone}`}><PhaseOneIcon name={card.icon} className="size-5" /></span><PhaseOneIcon name="arrow" className="size-4 text-[#9CAC9F] transition group-hover:translate-x-1 group-hover:text-[#356B45]" /></div>
              <div className="mt-6"><p className="text-3xl font-semibold leading-none tracking-tight text-[#202923]">{loading ? "—" : card.count}</p><p className="mt-2 text-sm font-medium text-[#6B756F]">{card.label}</p></div>
            </Link>
          ))}
        </section>

        <section id="active-locations" className="mt-10 scroll-mt-24">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#356B45]">Location readiness</p><h2 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">Active trailers &amp; loads</h2><p className="mt-1 text-sm text-[#6B756F]">Live counts are actual; Forecast counts are estimates based on history.</p></div>
            <Link href="/admin/locations" className="inline-flex items-center gap-2 text-sm font-semibold text-[#356B45] hover:underline">View all locations <PhaseOneIcon name="arrow" className="size-4" /></Link>
          </div>

          {loading ? (
            <LoadingSpinner label="Loading operations" className="rounded-2xl border border-[#DDE5DF] bg-white px-6 py-12" />
          ) : dashboard.locations.length === 0 ? (
            <div className="rounded-2xl border border-[#DDE5DF] bg-white px-6 py-12 text-center text-sm text-[#6B756F]">No active locations.</div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {dashboard.locations.map((location) => {
                const load = location.active_load;
                const driver = load?.committed_driver ?? location.dedicated_driver;
                const units = load ? displayLoadUnits(load) : null;
                const status = units !== null ? trailerStatusForUnits(units) : null;
                const colors = status ? readinessColors[status] : null;
                return (
                  <article key={location.id} className="flex min-w-0 flex-col rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-[0_4px_20px_rgba(25,45,37,0.035)] sm:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0"><p className="text-xs font-medium uppercase tracking-[0.13em] text-[#6B756F]">{titleCase(location.route_type)} route · {location.tracking_mode === "forecast" ? "Forecast" : "Live"}</p><h3 className="mt-1 truncate text-lg font-semibold text-[#202923]" title={location.name}>{location.name}</h3></div>
                      <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${colors?.badge ?? "bg-[#EEF2EF] text-[#53635A]"}`}>{status ? `${location.tracking_mode === "forecast" ? "Forecast " : ""}${trailerStatusLabel(status)}` : load ? "Forecast unavailable" : "No active load"}</span>
                    </div>
                    <div className="mt-7 flex items-end gap-2"><p className="text-4xl font-semibold leading-none tracking-tight">{units !== null ? location.tracking_mode === "forecast" ? formatForecastCount(units) : displayUnits(units) : "—"}</p><p className="pb-1 text-sm text-[#6B756F]">/ {displayUnits(location.haul_threshold)} {location.tracking_mode === "forecast" ? "estimated" : "actual"} mattresses</p></div>
                    <div className="mt-5" aria-label={units !== null ? `${location.tracking_mode === "forecast" ? "Forecast" : "Actual"} progress: ${Math.round(trailerVisualProgress(units))}%` : "No available load progress"}>
                      <div className="h-2.5 overflow-hidden rounded-full bg-[#E8F0E9]"><div className={`h-full rounded-full transition-[width] duration-500 ${colors?.bar ?? "bg-[#82958A]"}`} style={{ width: `${units !== null ? trailerVisualProgress(units) : 0}%` }} /></div>
                      <div className="mt-2 flex justify-between text-xs text-[#6B756F]"><span>Filling</span><span>70 ready</span></div>
                    </div>
                    {load && <div className="mt-3"><ForecastLoadSummary load={load} /></div>}
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#DDE5DF] pt-4 text-sm"><span className="min-w-0 truncate text-[#6B756F]">Driver: <span className="font-medium text-[#202923]">{driver ? `${driver.name}${driver.is_active ? "" : " (Inactive)"}` : "Unclaimed"}</span></span><Link href={`/admin/locations/${location.id}`} className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-[#356B45] hover:underline">View details <PhaseOneIcon name="arrow" className="size-4" /></Link></div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
