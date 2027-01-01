"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Truck, Route, History, LogOut, ArrowRight } from "lucide-react";
import { ProtectedRoute } from "@/auth/ProtectedRoute";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import { FeedbackToast } from "@/design/FeedbackToast";
import { useAuth } from "@/auth/AuthProvider";
import { requestErrorMessage } from "@/locations/errors";
import { displayUnits, formatDateTime, titleCase } from "@/dashboards/format";
import { trailerStatusForUnits, trailerStatusLabel } from "@/dashboards/trailerStatus";
import { displayLoadUnits, ForecastAwareBadge, ForecastAwareProgress, ForecastLoadSummary } from "@/dashboards/ForecastLoadSummary";
import { formatForecastCount } from "@/dashboards/forecastPresentation";
import type { TrailerLoad } from "@/trailer-loads/types";
import { claimDriverRoute, listDriverRoutes, swapDriverTrailer, unclaimDriverRoute } from "./api";
import { BrandLogo } from "@/design/BrandLogo";
import { phaseOneFont } from "@/design/phaseOneFont";
import "@/design/operations-theme.css";

function formattedLoadUnits(load: TrailerLoad): string {
  const units = displayLoadUnits(load);
  return units === null ? "Unavailable" : load.tracking_mode === "forecast" ? formatForecastCount(units) : displayUnits(units);
}

export function DriverRoutesPage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [myRoutes, setMyRoutes] = useState<TrailerLoad[]>([]);
  const [openRoutes, setOpenRoutes] = useState<TrailerLoad[]>([]);
  const [history, setHistory] = useState<TrailerLoad[]>([]);
  const [summary, setSummary] = useState({ my_active_routes: 0, open_routes: 0, ready_loads: 0 });
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<number | null>(null);
  const [swappingId, setSwappingId] = useState<number | null>(null);
  const [swapLoadId, setSwapLoadId] = useState<number | null>(null);
  const [trailerId, setTrailerId] = useState("");
  const [unclaimingId, setUnclaimingId] = useState<number | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadRoutes = useCallback(async () => {
    try {
      const routes = await listDriverRoutes();
      setMyRoutes(routes.my_routes);
      setOpenRoutes(routes.open_routes);
      setHistory(routes.history);
      setSummary(routes.summary);
      setError("");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    void listDriverRoutes()
      .then((routes) => {
        if (!cancelled) {
          setMyRoutes(routes.my_routes);
          setOpenRoutes(routes.open_routes);
          setHistory(routes.history);
          setSummary(routes.summary);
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
      if (document.visibilityState === "visible") void loadRoutes();
    }, 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [loadRoutes]);

  async function claim(loadId: number) {
    setClaimingId(loadId);
    setError("");
    setSuccess("");

    try {
      await claimDriverRoute(loadId);
      await loadRoutes();
      setSuccess("Route claimed. It is now in My Routes.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setClaimingId(null);
    }
  }

  async function swap(load: TrailerLoad) {
    const physicalTrailerId = trailerId.trim();
    if (!physicalTrailerId) {
      setError("Enter the physical Trailer ID before confirming the swap.");
      return;
    }
    const confirmed = window.confirm(
      `Confirm trailer ${physicalTrailerId} at ${load.location?.name ?? "this location"} was swapped? This closes the current load and immediately starts a new trailer cycle.`,
    );

    if (!confirmed) {
      return;
    }

    setSwappingId(load.id);
    setError("");
    setSuccess("");

    try {
      await swapDriverTrailer(load.id, physicalTrailerId);
      await loadRoutes();
      setSwapLoadId(null);
      setTrailerId("");
      setSuccess("Trailer swap recorded. A new active load has been created for the location.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setSwappingId(null);
    }
  }

  async function unclaim(load: TrailerLoad) {
    if (!window.confirm(`Unclaim your route at ${load.location?.name ?? "this location"}? Other eligible drivers will be able to claim it immediately.`)) {
      return;
    }
    setUnclaimingId(load.id);
    setError("");
    setSuccess("");
    try {
      await unclaimDriverRoute(load.id);
      await loadRoutes();
      setSuccess("Route unclaimed and available to other drivers.");
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      setUnclaimingId(null);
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
    <ProtectedRoute allowedRole="driver">
      <main className={`operations-theme portal-theme min-h-screen px-4 pb-14 text-[#202923] sm:px-6 lg:px-8 ${phaseOneFont.className}`}>
        <div className="mx-auto max-w-6xl">
          <header className="-mx-4 flex items-center justify-between gap-3 border-b border-[#DDE5DF] bg-white px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"><div className="flex min-w-0 items-center gap-3"><BrandLogo compact /><div className="min-w-0"><p className="truncate text-sm font-bold">Spring Back Logistics Hub</p><p className="text-xs text-[#6B756F]">Driver portal</p></div></div><button type="button" disabled={loggingOut} onClick={handleLogout} className="secondary-button shrink-0" aria-label="Sign out"><LogOut className="size-4" /><span className="hidden sm:inline">{loggingOut ? "Signing out…" : "Sign out"}</span></button></header>
          <nav aria-label="Driver sections" className="-mx-4 flex gap-2 overflow-x-auto border-b border-[#DDE5DF] bg-white px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"><a href="#my-routes" className="secondary-button shrink-0"><Truck className="size-4" />My routes</a><a href="#open-routes" className="secondary-button shrink-0"><Route className="size-4" />Open routes</a><a href="#haul-history" className="secondary-button shrink-0"><History className="size-4" />History</a></nav>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="eyebrow mt-8">Today&apos;s routes</p>
              <h1 className="page-title">Welcome, {user?.name}</h1><p className="page-description">Review your trailers, claim open routes and record completed swaps.</p>
            </div>
          </div>

          <FeedbackToast message={error} />
          <FeedbackToast message={success} tone="success" />

          <section className="mt-7 grid gap-4 sm:grid-cols-3">
            <SummaryCard label="My Active Routes" count={summary.my_active_routes} loading={loading} />
            <SummaryCard label="Open Routes" count={summary.open_routes} loading={loading} />
            <SummaryCard label="Ready / Over Loads (including forecasts)" count={myRoutes.filter((load) => { const units = displayLoadUnits(load); return units !== null && ["ready", "over"].includes(trailerStatusForUnits(units)); }).length} loading={loading} />
          </section>

          <RouteSection id="my-routes" title="My Routes" loading={loading} empty="No routes are committed to you.">
            {myRoutes.map((load) => (
              <RouteCard key={load.id} load={load}>
                {swapLoadId === load.id ? (
                  <div className="mt-5 rounded-xl border border-[#DDE5DF] bg-[#F8FAF8] p-4">
                    <label className="grid gap-2 text-sm font-semibold" htmlFor={`trailer-id-${load.id}`}>
                      Physical Trailer ID
                      <input id={`trailer-id-${load.id}`} className="field w-full" required maxLength={64} value={trailerId} onChange={(event) => setTrailerId(event.target.value)} placeholder="Enter the ID shown on the trailer" />
                    </label>
                    <p className="mt-2 text-xs text-[#6B756F]">This ID will be saved with the outgoing load.</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button type="button" disabled={swappingId !== null || !trailerId.trim()} onClick={() => swap(load)} className="primary-button min-h-12">{swappingId === load.id ? "Recording swap..." : "Confirm swap"}</button>
                      <button type="button" disabled={swappingId !== null} onClick={() => { setSwapLoadId(null); setTrailerId(""); }} className="secondary-button min-h-12">Cancel</button>
                    </div>
                  </div>
                ) : <button
                  type="button"
                  disabled={swappingId !== null}
                  onClick={() => { setSwapLoadId(load.id); setTrailerId(""); }}
                  className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#356B45] px-4 py-3 font-semibold text-white disabled:opacity-60 sm:w-auto"
                >
                  {swappingId === load.id ? "Recording swap..." : "Mark Trailer Swapped"}<ArrowRight className="size-4" />
                </button>}
                {load.location?.route_type === "open" && load.commitment_source === "open_claim" && load.committed_by?.id === user?.id && (
                  <button type="button" disabled={unclaimingId !== null || swappingId !== null} onClick={() => unclaim(load)} className="secondary-button mt-3 min-h-12 w-full sm:w-auto">
                    {unclaimingId === load.id ? "Unclaiming..." : "Unclaim route"}
                  </button>
                )}
              </RouteCard>
            ))}
          </RouteSection>

          <RouteSection id="open-routes" title="Open Routes" loading={loading} empty="No open routes are available.">
            {openRoutes.map((load) => (
              <RouteCard key={load.id} load={load}>
                <button
                  type="button"
                  disabled={claimingId !== null}
                  onClick={() => claim(load.id)}
                  className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#356B45] px-4 py-3 font-semibold text-white disabled:opacity-60 sm:w-auto"
                >
                  {claimingId === load.id ? "Claiming..." : "Claim Route"}
                </button>
              </RouteCard>
            ))}
          </RouteSection>

          <section id="haul-history" className="mt-10 scroll-mt-6">
            <h2 className="text-2xl font-semibold">My Haul History</h2>
            {loading ? (
              <LoadingSpinner label="Loading haul history" className="empty-panel mt-4" />
            ) : history.length === 0 ? (
              <p className="empty-panel mt-4">No completed trailer swaps yet.</p>
            ) : (
              <div className="mt-4">
                <div className="grid gap-3 md:hidden">{history.map((load) => <article key={load.id} className="panel p-4"><h3 className="font-semibold">{load.location?.name}</h3><p className="mt-1 text-xs text-[#6B756F]">Swapped {formatDateTime(load.swapped_at)}</p><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><RouteDetail label={load.tracking_mode === "forecast" ? "Forecast at swap" : "Mattresses"} value={formattedLoadUnits(load)} /><RouteDetail label="Warehouse" value={titleCase(load.status)} /><RouteDetail label="Actual count" value={String(load.warehouse_actual_count ?? "Pending")} /></dl></article>)}</div>
                <div className="panel hidden overflow-x-auto md:block">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="bg-[#F8FAF8] text-[#6B756F]"><tr>{["Location", "Swapped", "Operational units", "Warehouse status", "Actual count"].map((heading) => <th key={heading} className="px-4 py-3 font-medium">{heading}</th>)}</tr></thead>
                  <tbody className="divide-y divide-[#DDE5DF]">{history.map((load) => <tr key={load.id}><td className="px-4 py-4 font-semibold">{load.location?.name}{load.tracking_mode === "forecast" ? " (Forecast)" : ""}</td><td className="px-4 py-4">{formatDateTime(load.swapped_at)}</td><td className="px-4 py-4">{formattedLoadUnits(load)}</td><td className="px-4 py-4">{titleCase(load.status)}</td><td className="px-4 py-4">{load.warehouse_actual_count ?? "Pending"}</td></tr>)}</tbody>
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

function RouteSection({
  id,
  title,
  loading,
  empty,
  children,
}: {
  id: string;
  title: string;
  loading: boolean;
  empty: string;
  children: React.ReactNode;
}) {
  const hasChildren = Array.isArray(children) ? children.length > 0 : Boolean(children);

  return (
    <section id={id} className="mt-10 scroll-mt-6">
      <h2 className="text-2xl font-semibold">{title}</h2>
      {loading ? (
        <LoadingSpinner label="Loading routes" className="empty-panel mt-4" />
      ) : !hasChildren ? (
        <p className="empty-panel mt-4">
          {empty}
        </p>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2">{children}</div>
      )}
    </section>
  );
}

function RouteCard({
  load,
  children,
}: {
  load: TrailerLoad;
  children?: React.ReactNode;
}) {
  return (
    <article className="panel p-5 sm:p-6">
      <p className="eyebrow">{load.location?.route_type === "dedicated" ? "Dedicated route" : "Open route"} · Load #{load.id}</p>
      <h3 className="mt-1 text-xl font-semibold">{load.location?.name}</h3>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <ForecastAwareBadge load={load} />
        <ForecastAwareProgress load={load} />
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-[#DDE5DF] pt-4 text-sm">
        <RouteDetail label="Route type" value={load.location?.route_type === "dedicated" ? "Dedicated" : "Open"} />
        <RouteDetail label="Load status" value={displayLoadUnits(load) === null ? "Forecast unavailable" : `${load.tracking_mode === "forecast" ? "Forecast " : ""}${trailerStatusLabel(trailerStatusForUnits(displayLoadUnits(load)!))}`} />
        <RouteDetail label="Started" value={formatDateTime(load.started_at)} />
        <RouteDetail label={load.tracking_mode === "forecast" ? "Forecast units" : "Operational units"} value={displayLoadUnits(load) === null ? "Insufficient history" : formattedLoadUnits(load)} />
        {load.tracking_mode === "live" && <RouteDetail label="Calculated units" value={displayUnits(load.calculated_units)} />}
        <RouteDetail label="Threshold" value={load.location?.haul_threshold ?? "Not available"} />
        <RouteDetail label="Committed driver" value={load.committed_driver?.name ?? "Unclaimed"} />
      </dl>
      <div className="mt-3"><ForecastLoadSummary load={load} /></div>
      {children}
    </article>
  );
}

function SummaryCard({ label, count, loading }: { label: string; count: number; loading: boolean }) {
  return <article className="panel p-5"><p className="text-sm text-[#6B756F]">{label}</p><p className="mt-2 text-3xl font-semibold">{loading ? "—" : count}</p></article>;
}

function RouteDetail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="detail-label">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}
