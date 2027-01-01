"use client";

import Link from "next/link";
import { History, ArrowRight, FileSpreadsheet } from "lucide-react";
import { useEffect, useState } from "react";
import { getAdminLoadHistory } from "@/dashboards/api";
import { displayUnits, formatDateTime, titleCase } from "@/dashboards/format";
import { displayLoadUnits } from "@/dashboards/ForecastLoadSummary";
import { formatForecastCount } from "@/dashboards/forecastPresentation";
import type { LoadHistoryData } from "@/dashboards/types";
import { requestErrorMessage } from "@/locations/errors";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import { downloadTrailerLoadReport } from "@/reports/api";
import type { TrailerLoad, TrailerLoadStatus } from "@/trailer-loads/types";
import "@/design/operations-theme.css";

const empty: LoadHistoryData = { loads: [], locations: [] };

function formattedLoadCount(load: TrailerLoad): string {
  const units = displayLoadUnits(load);
  return units === null ? "Unavailable" : load.tracking_mode === "forecast" ? formatForecastCount(units) : displayUnits(units);
}

export default function AdminLoadHistoryPage() {
  const [data, setData] = useState(empty);
  const [locationId, setLocationId] = useState("");
  const [status, setStatus] = useState<Exclude<TrailerLoadStatus, "active"> | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  async function exportExcel() {
    setExporting(true); setError("");
    try { await downloadTrailerLoadReport("xlsx", { locationId, status, startDate: "", endDate: "", driverId: "" }, true); }
    catch (caught) { setError(requestErrorMessage(caught)); }
    finally { setExporting(false); }
  }
  useEffect(() => {
    let cancelled = false;
    void getAdminLoadHistory({ locationId, status }).then((result) => { if (!cancelled) { setData(result); setError(""); } }).catch((caught) => { if (!cancelled) setError(requestErrorMessage(caught)); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [locationId, status]);

  return (
    <main className="operations-theme min-h-screen px-5 py-8 sm:px-8 lg:px-10"><div className="mx-auto max-w-[1500px]">
      <p className="eyebrow">Operations / archive</p><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="page-title">Load History</h1><button type="button" onClick={exportExcel} disabled={exporting} className="inline-flex items-center gap-2 rounded-xl bg-[#356B45] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#285837] disabled:opacity-50"><FileSpreadsheet className="size-4" />{exporting ? "Preparing Excel…" : "Export Excel"}</button></div><p className="page-description">Closed trailer cycles across locations. Variance is actual count minus operational units.</p>
      <div className="panel mt-7 flex flex-wrap items-end gap-3 p-4 sm:p-5"><label className="filter-label">Location<select value={locationId} onChange={(event) => setLocationId(event.target.value)} className="field min-w-48"><option value="">All locations</option>{data.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label><label className="filter-label">Status<select value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className="field min-w-48"><option value="">All historical statuses</option><option value="pending_warehouse_count">Pending warehouse count</option><option value="completed">Completed</option></select></label><div className="ml-auto flex items-center gap-2 text-sm text-[#6B756F]"><History className="size-4 text-[#356B45]" />{data.loads.length} loads shown</div></div>
      {error && <p role="alert" className="error-banner">{error}</p>}
      <section className="panel mt-6 overflow-hidden" aria-label="Historical loads">
        {loading ? <LoadingSpinner label="Loading history" className="p-8" /> : data.loads.length === 0 ? <p className="p-8 text-center text-[#6B756F]">No historical loads match these filters.</p> : <>
          <div className="grid gap-3 p-4 lg:hidden">{data.loads.map((load) => <article key={load.id} className="rounded-xl border border-[#DDE5DF] p-4"><div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">{load.location?.name}{load.tracking_mode === "forecast" ? " (Forecast)" : ""}</h2><p className="mt-1 text-xs text-[#6B756F]">Load #{load.id} · Trailer {load.trailer_id ?? "Not recorded"} · {formatDateTime(load.swapped_at)}</p></div><HistoryStatus status={load.status} /></div><dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><dt className="detail-label">Driver</dt><dd>{load.swapped_by?.name ?? load.committed_driver?.name ?? "Not recorded"}</dd></div><div><dt className="detail-label">{load.tracking_mode === "forecast" ? "Forecast / actual" : "Units / actual"}</dt><dd className="font-semibold">{formattedLoadCount(load)} / {load.warehouse_actual_count ?? "Pending"}</dd></div><div><dt className="detail-label">Started</dt><dd>{formatDateTime(load.started_at)}</dd></div><div><dt className="detail-label">{load.tracking_mode === "forecast" ? "Vs forecast" : "Variance"}</dt><dd>{load.tracking_mode === "forecast" ? load.forecast_variance ?? "—" : load.warehouse_variance === null ? "—" : displayUnits(load.warehouse_variance)}</dd></div></dl><Link href={`/admin/locations/${load.location_id}`} className="mt-4 inline-flex items-center gap-1 font-semibold text-[#356B45]">Location detail <ArrowRight className="size-4" /></Link></article>)}</div>
<div className="hidden overflow-x-auto lg:block"><table className="data-table min-w-[1180px]"><thead><tr>{["Location / load", "Trailer ID", "Status", "Started", "Swapped", "Driver", "Calculated", "Adjustments", "Operational / Forecast", "Warehouse Count", "Variance", ""].map((heading) => <th key={heading}>{heading === "Warehouse Count" ? <span className="block max-w-28 leading-tight">{heading}</span> : heading}</th>)}</tr></thead><tbody>{data.loads.map((load) => <tr key={load.id}><td><span className="font-semibold">{load.location?.name}{load.tracking_mode === "forecast" ? " (Forecast)" : ""}</span><span className="block text-xs text-[#6B756F]">Load #{load.id}</span></td><td>{load.trailer_id ?? "Not recorded"}</td><td><HistoryStatus status={load.status} /></td><td>{formatDateTime(load.started_at)}</td><td>{formatDateTime(load.swapped_at)}</td><td>{load.swapped_by?.name ?? load.committed_driver?.name ?? "Not recorded"}</td><td>{load.tracking_mode === "forecast" ? "N/A" : displayUnits(load.calculated_units)}</td><td>{load.tracking_mode === "forecast" ? "N/A" : displayUnits(load.manual_adjustment_units)}</td><td className="font-semibold">{load.tracking_mode === "forecast" ? `Forecast ${formattedLoadCount(load)}` : formattedLoadCount(load)}</td><td>{load.warehouse_actual_count ?? "Pending"}</td><td>{load.tracking_mode === "forecast" ? load.forecast_variance ?? "—" : load.warehouse_variance === null ? "—" : displayUnits(load.warehouse_variance)}</td><td><Link href={`/admin/locations/${load.location_id}`} className="font-semibold text-[#356B45] hover:underline">Details</Link></td></tr>)}</tbody></table></div>
        </>}
      </section>
    </div></main>
  );
}

function HistoryStatus({ status }: { status: TrailerLoadStatus }) { return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${status === "completed" ? "bg-[#E8F0E9] text-[#356B45]" : "bg-[#FFF4DC] text-[#9A5D09]"}`}>{status === "pending_warehouse_count" ? "Pending" : titleCase(status)}</span>; }
