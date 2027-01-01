"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ClipboardCheck, History, LogOut, Truck } from "lucide-react";
import { ProtectedRoute } from "@/auth/ProtectedRoute";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import { useAuth } from "@/auth/AuthProvider";
import { requestErrorMessage, requestFieldErrors } from "@/locations/errors";
import { FeedbackToast, FieldError } from "@/design/FeedbackToast";
import type { TrailerLoad } from "@/trailer-loads/types";
import { confirmWarehouseLoad, getWarehouseDashboard } from "./api";
import { BrandLogo } from "@/design/BrandLogo";
import { phaseOneFont } from "@/design/phaseOneFont";
import { trailerProgressColors, trailerStatusForUnits } from "@/dashboards/trailerStatus";
import { displayLoadUnits, ForecastAwareBadge, ForecastLoadSummary } from "@/dashboards/ForecastLoadSummary";
import { formatForecastCount, formatForecastPercent } from "@/dashboards/forecastPresentation";
import "@/design/operations-theme.css";

function formatDateTime(value: string | null): string {
  if (!value) {
    return "Not recorded";
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function displayUnits(value: string): string {
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
}

export function WarehouseLoadsPage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [loads, setLoads] = useState<TrailerLoad[]>([]);
  const [recentConfirmed, setRecentConfirmed] = useState<TrailerLoad[]>([]);
  const [activeLoads, setActiveLoads] = useState<TrailerLoad[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [selectedLoadId, setSelectedLoadId] = useState<number | null>(null);
  const [actualCount, setActualCount] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const loadPending = useCallback(async () => {
    try {
      const dashboard = await getWarehouseDashboard();
      setLoads(dashboard.pending);
      setRecentConfirmed(dashboard.recent_confirmed);
      setActiveLoads(dashboard.active_loads);
      setPendingCount(dashboard.summary.awaiting_warehouse_count);
      setError("");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    void getWarehouseDashboard()
      .then((dashboard) => {
        if (!cancelled) {
          setLoads(dashboard.pending);
          setRecentConfirmed(dashboard.recent_confirmed);
          setActiveLoads(dashboard.active_loads);
          setPendingCount(dashboard.summary.awaiting_warehouse_count);
          setError("");
        }
      })
      .catch((caught) => {
        if (!cancelled) {
          setError(requestErrorMessage(caught));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadPending();
    }, 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [loadPending]);

  function openConfirmation(loadId: number) {
    setSelectedLoadId(loadId);
    setActualCount("");
    setNotes("");
    setError("");
    setSuccess("");
    setFieldErrors({});
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (selectedLoadId === null || actualCount === "") {
      return;
    }

    setConfirming(true);
    setError("");
    setSuccess("");
    setFieldErrors({});

    try {
      await confirmWarehouseLoad(selectedLoadId, Number(actualCount), notes);
      setSelectedLoadId(null);
      setActualCount("");
      setNotes("");
      await loadPending();
      setSuccess("Warehouse count confirmed. The load is now completed.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
      setFieldErrors(requestFieldErrors(caught));
    } finally {
      setConfirming(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    setError("");
    setSuccess("");

    try {
      await logout();
      router.replace("/login");
      router.refresh();
    } catch (caught) {
      setError(requestErrorMessage(caught));
      setLoggingOut(false);
    }
  }

  return (
    <ProtectedRoute allowedRole="warehouse_staff">
      <main className={`operations-theme portal-theme min-h-screen px-4 pb-14 text-[#202923] sm:px-6 lg:px-8 ${phaseOneFont.className}`}>
        <div className="mx-auto max-w-5xl">
          <header className="-mx-4 flex items-center justify-between gap-3 border-b border-[#DDE5DF] bg-white px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"><div className="flex min-w-0 items-center gap-3"><BrandLogo compact /><div className="min-w-0"><p className="truncate text-sm font-bold">Spring Back Logistics Hub</p><p className="text-xs text-[#6B756F]">Warehouse portal</p></div></div><button type="button" disabled={loggingOut} onClick={handleLogout} className="secondary-button shrink-0" aria-label="Sign out"><LogOut className="size-4" /><span className="hidden sm:inline">{loggingOut ? "Signing out…" : "Sign out"}</span></button></header>
          <nav aria-label="Warehouse sections" className="-mx-4 flex gap-2 overflow-x-auto border-b border-[#DDE5DF] bg-white px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"><a href="#readiness" className="secondary-button shrink-0"><Truck className="size-4" />Trailer readiness</a><a href="#pending-counts" className="secondary-button shrink-0"><ClipboardCheck className="size-4" />Pending counts</a><a href="#recent-history" className="secondary-button shrink-0"><History className="size-4" />Recent history</a></nav>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="eyebrow mt-8">Unloading workflow</p>
              <h1 className="page-title">Awaiting Warehouse Count</h1>
              <p className="page-description">Signed in as {user?.name}. Review each swapped load and record its actual count.</p>
            </div>
          </div>

          <FeedbackToast message={error} />
          <FeedbackToast message={success} tone="success" />

          <section className="panel mt-7 max-w-sm p-5">
            <p className="text-sm text-[#6B756F]">Awaiting Warehouse Count</p>
            <p className="mt-2 text-3xl font-semibold">{loading ? "—" : pendingCount}</p>
          </section>

          <section id="readiness" className="mt-10 scroll-mt-6" aria-label="Location trailer readiness">
            <h2 className="text-2xl font-semibold">Location Trailer Readiness</h2>
            <p className="mt-1 text-sm text-[#6B756F]">Read-only active trailer progress. Refreshes automatically.</p>
            {loading ? (
              <LoadingSpinner label="Loading trailer readiness" className="empty-panel mt-4" />
            ) : activeLoads.length === 0 ? (
              <p className="empty-panel mt-4">No active trailers are available.</p>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {activeLoads.map((load) => {
                  const units = displayLoadUnits(load);
                  const fillPercent = units === null ? 0 : Math.min(100, Math.max(0, Number(load.tracking_mode === "forecast" ? load.forecast?.fill_percentage : load.progress_percentage)));

                  return <article key={load.id} className="panel p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div><p className="eyebrow">Active trailer · Load #{load.id}</p><h3 className="mt-1 text-lg font-semibold">{load.location?.name}</h3></div>
                      <ForecastAwareBadge load={load} />
                    </div>
                    <p className="mt-4 text-2xl font-semibold">{units === null ? "Unavailable" : load.tracking_mode === "forecast" ? formatForecastCount(units) : displayUnits(units)} <span className="text-sm font-normal text-[#6B756F]">/ {displayUnits(load.location?.haul_threshold ?? "0")} {load.tracking_mode === "forecast" ? "estimated" : "actual"} mattresses</span></p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#E8F0E9]" role="progressbar" aria-valuenow={fillPercent} aria-valuemin={0} aria-valuemax={100} aria-label={`${load.location?.name} trailer fill percentage`}>
                      <div className={`h-full rounded-full ${trailerProgressColors[trailerStatusForUnits(units ?? "0")]}`} style={{ width: `${fillPercent}%` }} />
                    </div>
                    <p className="mt-2 text-sm text-[#6B756F]">{units === null ? "Insufficient history" : `${load.tracking_mode === "forecast" ? `Estimated ${formatForecastPercent(load.forecast?.fill_percentage)}` : `${displayUnits(load.progress_percentage)}%`} of threshold`} · {load.location?.route_type === "dedicated" ? "Dedicated route" : "Open route"}</p>
                    <div className="mt-2"><ForecastLoadSummary load={load} /></div>
                  </article>;
                })}
              </div>
            )}
          </section>

          <section id="pending-counts" className="mt-10 grid scroll-mt-6 gap-4" aria-label="Pending counts">
            {loading ? (
              <LoadingSpinner label="Loading pending loads" className="empty-panel" />
            ) : loads.length === 0 ? (
              <p className="empty-panel">
                No loads are awaiting warehouse count.
              </p>
            ) : (
              loads.map((load) => (
                <article key={load.id} className="panel p-5 sm:p-6">
                  <p className="eyebrow">Pending confirmation · Load #{load.id}</p><h2 className="mt-1 text-xl font-semibold">{load.location?.name}</h2>
                  <div className="mt-4 rounded-xl bg-[#E8F0E9] p-4"><p className="text-xs font-semibold text-[#356B45]">{load.tracking_mode === "forecast" ? "Forecast estimate at swap" : "Estimated operational units"}</p><p className="mt-1 text-3xl font-semibold text-[#202923]">{load.tracking_mode === "forecast" ? formatForecastCount(load.forecast?.estimated_units) : displayUnits(load.operational_units)}</p><p className="mt-1 text-xs text-[#6B756F]">{load.tracking_mode === "forecast" ? "Not a confirmed count. " : ""}Enter the actual unloaded count separately.</p></div>
                  <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    <LoadDetail
                      label="Driver who swapped"
                      value={load.swapped_by
                        ? `${load.swapped_by.name}${load.swapped_by.is_active ? "" : " (Inactive)"}`
                        : "Not recorded"}
                    />
                    <LoadDetail label="Swapped" value={formatDateTime(load.swapped_at)} />
                    <LoadDetail label="Trailer ID" value={load.trailer_id ?? "Not recorded"} />
                    <LoadDetail label="Load started" value={formatDateTime(load.started_at)} />
                    <LoadDetail label="Status" value="Pending warehouse count" />
                    <LoadDetail label="Calculated units" value={displayUnits(load.calculated_units)} />
                    <LoadDetail
                      label="Manual adjustments"
                      value={displayUnits(load.manual_adjustment_units)}
                    />
                    <LoadDetail
                      label="Operational units"
                      value={load.tracking_mode === "forecast" ? formatForecastCount(load.forecast?.estimated_units) : displayUnits(load.operational_units)}
                    />
                  </dl>

                  {selectedLoadId === load.id ? (
                    <form onSubmit={confirm} className="mt-5 max-w-xl rounded-xl border border-[#DDE5DF] bg-[#F8FAF8] p-4 sm:p-5">
                      <label className="grid gap-2 text-sm font-medium">
                        Actual unloaded mattress count
                        <input
                          required
                          type="number"
                          min="0"
                          step="1"
                          value={actualCount}
                          onChange={(event) => { setActualCount(event.target.value); setFieldErrors({}); }}
                          aria-invalid={Boolean(fieldErrors.actual_count?.length)}
                          className="field w-full"
                        />
                        <FieldError message={fieldErrors.actual_count?.[0]} />
                      </label>
                      <label className="mt-4 grid gap-2 text-sm font-medium">
                        Warehouse notes (optional)
                        <textarea
                          maxLength={5000}
                          rows={4}
                          value={notes}
                          onChange={(event) => { setNotes(event.target.value); setFieldErrors({}); }}
                          aria-invalid={Boolean(fieldErrors.notes?.length)}
                          className="field w-full"
                        />
                        <FieldError message={fieldErrors.notes?.[0]} />
                      </label>
                      <div className="mt-4 flex flex-wrap gap-3">
                        <button
                          type="submit"
                          disabled={confirming || actualCount === ""}
                          className="primary-button min-h-12 w-full sm:w-auto"
                        >
                          {confirming ? "Confirming..." : "Confirm warehouse count"}
                        </button>
                        <button
                          type="button"
                          disabled={confirming}
                          onClick={() => setSelectedLoadId(null)}
                          className="secondary-button min-h-12 w-full sm:w-auto"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openConfirmation(load.id)}
                      className="primary-button mt-5 min-h-12 w-full sm:w-auto"
                    >
                      Enter actual count
                    </button>
                  )}
                </article>
              ))
            )}
          </section>

          <section id="recent-history" className="mt-10 scroll-mt-6">
            <h2 className="text-2xl font-semibold">Recently Confirmed by Me</h2>
            {loading ? (
              <LoadingSpinner label="Loading recent confirmations" className="empty-panel mt-4" />
            ) : recentConfirmed.length === 0 ? (
              <p className="empty-panel mt-4">No recent confirmations.</p>
            ) : (
              <div className="mt-4">
                <div className="grid gap-3 md:hidden">{recentConfirmed.map((load) => <article key={load.id} className="panel p-4"><h3 className="font-semibold">{load.location?.name}{load.tracking_mode === "forecast" ? " (Forecast)" : ""}</h3><p className="mt-1 text-xs text-[#6B756F]">Trailer ID: {load.trailer_id ?? "Not recorded"} · Confirmed {formatDateTime(load.warehouse_confirmed_at)}</p><dl className="mt-3 grid grid-cols-3 gap-3 text-sm"><LoadDetail label={load.tracking_mode === "forecast" ? "Forecast at swap" : "Calculated"} value={load.tracking_mode === "forecast" ? formatForecastCount(load.forecast?.estimated_units) : displayUnits(load.calculated_units)} /><LoadDetail label="Actual confirmed" value={String(load.warehouse_actual_count ?? "—")} /><LoadDetail label={load.tracking_mode === "forecast" ? "Vs forecast" : "Variance"} value={load.tracking_mode === "forecast" ? load.forecast_variance ?? "—" : load.warehouse_variance === null ? "—" : displayUnits(load.warehouse_variance)} /></dl>{load.warehouse_notes && <p className="mt-3 border-t border-[#DDE5DF] pt-3 text-sm text-[#53635A]">{load.warehouse_notes}</p>}</article>)}</div>
                <div className="panel hidden overflow-x-auto md:block">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-[#F8FAF8] text-[#6B756F]"><tr><th className="px-4 py-3 font-medium">Location</th><th className="px-4 py-3 font-medium">Trailer ID</th><th className="px-4 py-3 font-medium">Calculated units</th><th className="px-4 py-3 font-medium">Actual count</th><th className="px-4 py-3 font-medium">Variance</th><th className="px-4 py-3 font-medium">Notes</th><th className="px-4 py-3 font-medium">Confirmed at</th></tr></thead>
                  <tbody className="divide-y divide-[#DDE5DF]">{recentConfirmed.map((load) => <tr key={load.id}><td className="px-4 py-4 font-semibold">{load.location?.name}{load.tracking_mode === "forecast" ? " (Forecast)" : ""}</td><td className="px-4 py-4">{load.trailer_id ?? "Not recorded"}</td><td className="px-4 py-4">{load.tracking_mode === "forecast" ? `Forecast ${formatForecastCount(load.forecast?.estimated_units)}` : displayUnits(load.calculated_units)}</td><td className="px-4 py-4">{load.warehouse_actual_count}</td><td className="px-4 py-4">{load.tracking_mode === "forecast" ? load.forecast_variance ?? "—" : load.warehouse_variance === null ? "—" : displayUnits(load.warehouse_variance)}</td><td className="max-w-xs whitespace-normal px-4 py-4">{load.warehouse_notes ?? "—"}</td><td className="px-4 py-4">{formatDateTime(load.warehouse_confirmed_at)}</td></tr>)}</tbody>
                </table>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </ProtectedRoute>
  );
}

function LoadDetail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="detail-label">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}
