"use client";

import Link from "next/link";
import { ClipboardCheck, ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { getAdminPendingLoads } from "@/dashboards/api";
import { displayUnits, formatDateTime } from "@/dashboards/format";
import { requestErrorMessage } from "@/locations/errors";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import type { TrailerLoad } from "@/trailer-loads/types";
import { displayLoadUnits } from "@/dashboards/ForecastLoadSummary";
import { formatForecastCount } from "@/dashboards/forecastPresentation";
import "@/design/operations-theme.css";

function formattedLoadCount(load: TrailerLoad): string {
  const units = displayLoadUnits(load);
  return units === null ? "Unavailable" : load.tracking_mode === "forecast" ? formatForecastCount(units) : displayUnits(units);
}

export default function AdminWarehousePendingPage() {
  const [loads, setLoads] = useState<TrailerLoad[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    void getAdminPendingLoads().then((data) => { if (!cancelled) setLoads(data); }).catch((caught) => { if (!cancelled) setError(requestErrorMessage(caught)); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  return (
    <main className="operations-theme min-h-screen px-5 py-8 sm:px-8 lg:px-10"><div className="mx-auto max-w-[1500px]">
      <p className="eyebrow">Operations / warehouse</p><h1 className="page-title">Pending Warehouse Counts</h1><p className="page-description">Track swapped loads awaiting an actual unloading count. Warehouse staff complete confirmations.</p>
      <div className="metric-card mt-7 max-w-sm"><span className="metric-icon"><ClipboardCheck className="size-5" /></span><div><p className="metric-label">Awaiting confirmation</p><p className="metric-value">{loading ? "—" : loads.length}</p></div></div>
      {error && <p role="alert" className="error-banner">{error}</p>}
      <section className="panel mt-6 overflow-hidden" aria-label="Pending loads">
        <div className="border-b border-[#DDE5DF] px-5 py-4"><h2 className="font-semibold">Outstanding loads</h2><p className="mt-1 text-sm text-[#6B756F]">Estimated operational units remain separate from the warehouse actual count.</p></div>
        {loading ? <LoadingSpinner label="Loading pending loads" className="p-8" /> : loads.length === 0 ? <p className="p-8 text-center text-[#6B756F]">No loads are awaiting warehouse count.</p> : <>
          <div className="grid gap-3 p-4 md:hidden">{loads.map((load) => <article key={load.id} className="rounded-xl border border-[#DDE5DF] p-4"><div className="flex items-start justify-between gap-3"><h3 className="font-semibold">{load.location?.name}{load.tracking_mode === "forecast" ? " (Forecast)" : ""}</h3><span className="rounded-full bg-[#FFF4DC] px-2.5 py-1 text-xs font-semibold text-[#9A5D09]">Pending</span></div><p className="mt-1 text-xs text-[#6B756F]">Load #{load.id} · Trailer {load.trailer_id ?? "Not recorded"} · Swapped {formatDateTime(load.swapped_at)}</p><dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><dt className="detail-label">{load.tracking_mode === "forecast" ? "Forecast at swap" : "Estimated units"}</dt><dd className="mt-1 font-semibold">{formattedLoadCount(load)}</dd></div><div><dt className="detail-label">Swapped by</dt><dd className="mt-1">{load.swapped_by?.name ?? "Not recorded"}</dd></div></dl><Link href={`/admin/locations/${load.location_id}`} className="mt-4 inline-flex items-center gap-1 font-semibold text-[#356B45]">Location detail <ArrowRight className="size-4" /></Link></article>)}</div>
          <div className="hidden overflow-x-auto md:block"><table className="data-table min-w-[900px]"><thead><tr>{["Location / load", "Trailer ID", "Swapped by", "Swapped at", "Calculated", "Adjustments", "Estimated units", "Warehouse", ""].map((heading) => <th key={heading}>{heading}</th>)}</tr></thead><tbody>{loads.map((load) => <tr key={load.id}><td><span className="font-semibold">{load.location?.name}{load.tracking_mode === "forecast" ? " (Forecast)" : ""}</span><span className="block text-xs text-[#6B756F]">Load #{load.id}</span></td><td>{load.trailer_id ?? "Not recorded"}</td><td>{load.swapped_by?.name ?? "Not recorded"}</td><td>{formatDateTime(load.swapped_at)}</td><td>{load.tracking_mode === "forecast" ? "N/A" : displayUnits(load.calculated_units)}</td><td>{load.tracking_mode === "forecast" ? "N/A" : displayUnits(load.manual_adjustment_units)}</td><td className="font-semibold">{load.tracking_mode === "forecast" ? `Forecast ${formattedLoadCount(load)}` : formattedLoadCount(load)}</td><td><span className="rounded-full bg-[#FFF4DC] px-2.5 py-1 text-xs font-semibold text-[#9A5D09]">Pending</span></td><td><Link href={`/admin/locations/${load.location_id}`} className="font-semibold text-[#356B45] hover:underline">Details</Link></td></tr>)}</tbody></table></div>
        </>}
      </section>
    </div></main>
  );
}
