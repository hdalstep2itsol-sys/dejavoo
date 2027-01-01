"use client";

import Link from "next/link";
import { ArrowRight, Route, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getAdminRoutes } from "@/dashboards/api";
import { displayUnits, formatDateTime, titleCase } from "@/dashboards/format";
import { displayLoadUnits, ForecastAwareBadge, ForecastAwareProgress, ForecastLoadSummary } from "@/dashboards/ForecastLoadSummary";
import { formatForecastCount } from "@/dashboards/forecastPresentation";
import { trailerStatusForUnits } from "@/dashboards/trailerStatus";
import { listDrivers } from "@/locations/api";
import { requestErrorMessage } from "@/locations/errors";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import type { DriverOption } from "@/locations/types";
import { assignTrailerLoadDriver, removeTrailerLoadDriver } from "@/trailer-loads/api";
import type { TrailerLoad } from "@/trailer-loads/types";
import "@/design/operations-theme.css";

export default function AdminRoutesPage() {
  const [loads, setLoads] = useState<TrailerLoad[]>([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [statusFilter, setStatusFilter] = useState("");
  const [assignmentFilter, setAssignmentFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    const [routeData, driverData] = await Promise.all([getAdminRoutes(), listDrivers()]);
    setLoads(routeData);
    setDrivers(driverData);
    setSelected(Object.fromEntries(routeData.map((load) => [load.id, load.committed_driver ? String(load.committed_driver.id) : ""])));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getAdminRoutes(), listDrivers()])
      .then(([routeData, driverData]) => {
        if (cancelled) return;
        setLoads(routeData);
        setDrivers(driverData);
        setSelected(Object.fromEntries(routeData.map((load) => [load.id, load.committed_driver ? String(load.committed_driver.id) : ""])));
        const params = new URLSearchParams(window.location.search);
        setStatusFilter(params.get("status") ?? "");
        setAssignmentFilter(params.get("assignment") ?? "");
      })
      .catch((caught) => { if (!cancelled) setError(requestErrorMessage(caught)); })
      .finally(() => { if (!cancelled) setLoading(false); });

    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void getAdminRoutes()
        .then((routeData) => { if (!cancelled) setLoads(routeData); })
        .catch((caught) => { if (!cancelled) setError(requestErrorMessage(caught)); });
    }, 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [loadData]);

  const visibleLoads = useMemo(() => loads.filter((load) => {
    const units = displayLoadUnits(load);
    const status = units === null ? null : trailerStatusForUnits(units);
    if (statusFilter === "active" && status !== "filling" && status !== "almost_ready") return false;
    if (statusFilter === "ready" && status !== "ready" && status !== "over") return false;
    if (statusFilter === "ready_only" && status !== "ready") return false;
    if (statusFilter && !["active", "ready", "ready_only"].includes(statusFilter) && status !== statusFilter) return false;
    if (assignmentFilter === "unclaimed" && load.committed_driver !== null) return false;
    return true;
  }), [assignmentFilter, loads, statusFilter]);

  async function saveAssignment(load: TrailerLoad) {
    setSavingId(load.id);
    setError("");
    try {
      const driverId = selected[load.id];
      if (driverId) await assignTrailerLoadDriver(load.location_id, load.id, Number(driverId));
      else await removeTrailerLoadDriver(load.location_id, load.id);
      await loadData();
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <main className="operations-theme min-h-screen px-5 py-8 sm:px-8 lg:px-10"><div className="mx-auto max-w-[1500px]">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="eyebrow">Operations / dispatch</p><h1 className="page-title">Routes / Assignments</h1><p className="page-description">See trailer readiness and manage current driver commitments.</p></div><Route className="hidden size-8 text-[#356B45] sm:block" aria-hidden="true" /></div>
      <div className="mt-7 grid gap-3 sm:grid-cols-2"><div className="metric-card"><span className="metric-icon"><Route className="size-5" /></span><div><p className="metric-label">Active routes</p><p className="metric-value">{loading ? "—" : loads.length}</p></div></div><div className="metric-card"><span className="metric-icon"><Users className="size-5" /></span><div><p className="metric-label">Unclaimed routes</p><p className="metric-value">{loading ? "—" : loads.filter((load) => !load.committed_driver).length}</p></div></div></div>
      <div className="panel mt-6 p-4 sm:p-5"><div className="flex flex-wrap items-center gap-3"><label className="filter-label">Readiness<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="field"><option value="">All statuses</option><option value="filling">Filling</option><option value="almost_ready">Almost Ready</option><option value="ready_only">Ready (70–74)</option><option value="over">Over</option><option value="ready">Ready or Over (70+)</option><option value="active">Below Ready</option></select></label><label className="filter-label">Assignment<select value={assignmentFilter} onChange={(event) => setAssignmentFilter(event.target.value)} className="field"><option value="">All assignments</option><option value="unclaimed">Open / unclaimed</option></select></label><p className="ml-auto text-sm text-[#6B756F]">{visibleLoads.length} shown</p></div></div>
      {error && <p role="alert" className="error-banner">{error}</p>}
      <section className="mt-6 grid gap-4" aria-label="Current routes">
        {loading ? <LoadingSpinner label="Loading routes" className="empty-panel" /> : visibleLoads.length === 0 ? <p className="empty-panel">No active routes match these filters.</p> : visibleLoads.map((load) => (
          <article key={load.id} className="panel p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow">{titleCase(load.location?.route_type ?? "open")} route · Load #{load.id} · {load.tracking_mode === "forecast" ? "Forecast" : "Live"}</p><h2 className="mt-1 text-xl font-semibold">{load.location?.name}</h2><p className="mt-1 text-sm text-[#6B756F]">Started {formatDateTime(load.started_at)}</p></div><ForecastAwareBadge load={load} /></div>
            <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4"><Detail label={`${load.tracking_mode === "forecast" ? "Forecast" : "Actual"} mattresses / threshold`} value={`${displayLoadUnits(load) === null ? "Unavailable" : load.tracking_mode === "forecast" ? formatForecastCount(displayLoadUnits(load)) : displayUnits(displayLoadUnits(load)!)} / ${displayUnits(load.location?.haul_threshold ?? "0")}`} /><div><dt className="detail-label">Progress to 70</dt><dd className="mt-1"><ForecastAwareProgress load={load} /></dd></div><Detail label="Committed driver" value={load.committed_driver ? `${load.committed_driver.name}${load.committed_driver.is_active ? "" : " (Inactive)"}` : "Unclaimed"} /><Detail label="Commitment" value={load.commitment_source ? titleCase(load.commitment_source) : "Available"} /></dl>
            <div className="mt-3"><ForecastLoadSummary load={load} /></div>
            <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-[#DDE5DF] pt-5"><label className="filter-label flex-1 sm:flex-none">Assign driver<select value={selected[load.id] ?? ""} onChange={(event) => setSelected((current) => ({ ...current, [load.id]: event.target.value }))} className="field min-w-56"><option value="">No committed driver</option>{drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.name}</option>)}</select></label><button type="button" disabled={savingId !== null} onClick={() => saveAssignment(load)} className="primary-button">{savingId === load.id ? "Saving…" : "Save assignment"}</button><Link href={`/admin/locations/${load.location_id}`} className="secondary-button">Location detail <ArrowRight className="size-4" /></Link></div>
          </article>
        ))}
      </section>
    </div></main>
  );
}

function Detail({ label, value }: { label: string; value: string }) { return <div><dt className="detail-label">{label}</dt><dd className="mt-1 font-semibold">{value}</dd></div>; }
