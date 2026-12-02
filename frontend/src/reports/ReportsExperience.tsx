"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { Activity, Download, FileSpreadsheet, MapPin, ReceiptText } from "lucide-react";
import { requestErrorMessage } from "@/locations/errors";
import { downloadOperationsReport, getOperationsReport, type OperationsFilters, type OperationsReportResponse } from "./operations";
import "@/design/phase-four.css";

const initial: OperationsFilters = { reportType: "transactions", period: "month", month: "", startDate: "", endDate: "", locationId: "", groupBy: "day" };
const reportTypes = { transactions: "Transactions", loads: "Trailer / Load History", collection: "Mattress Collection Summary", adjustments: "Manual Adjustments", warehouse: "Warehouse Count Report" } as const;
const previewColumns: Record<OperationsFilters["reportType"], number[]> = {
  transactions: [0, 1, 2, 3, 5, 4],
  loads: [0, 1, 3, 4, 5, 9, 2],
  collection: [0, 1, 2, 3, 4],
  adjustments: [0, 1, 2, 3, 4, 5],
  warehouse: [0, 1, 5, 6, 7, 8],
};

export default function ReportsExperience() {
  const [draft, setDraft] = useState(initial);
  const [filters, setFilters] = useState(initial);
  const [report, setReport] = useState<OperationsReportResponse | null>(null);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [scope, setScope] = useState<"all" | "selected">("all");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [locationSort, setLocationSort] = useState<"transactions" | "mattress_units">("transactions");
  const [trendMetric, setTrendMetric] = useState<"transactions" | "mattress_units">("mattress_units");

  useEffect(() => {
    let cancelled = false;
    void getOperationsReport(filters, page).then((value) => { if (!cancelled) { setReport(value); setError(""); } })
      .catch((caught) => { if (!cancelled) setError(requestErrorMessage(caught)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [filters, page]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setPage(1); setSelected([]); setScope("all"); setFilters({ ...draft });
  }

  async function exportReport(format: "csv" | "xlsx") {
    setExporting(true); setError("");
    try { await downloadOperationsReport(filters, format, scope === "selected" ? selected : undefined); }
    catch (caught) { setError(requestErrorMessage(caught)); }
    finally { setExporting(false); }
  }

  const canSelect = filters.reportType !== "collection";
  const transactionSummary = filters.reportType === "transactions" ? report?.transaction_summary : null;
  const locations = [...(transactionSummary?.by_location ?? [])].sort((a, b) => locationSort === "transactions" ? b.transactions - a.transactions || a.location_name.localeCompare(b.location_name) : Number(b.mattress_units) - Number(a.mattress_units) || a.location_name.localeCompare(b.location_name));
  const trend = transactionSummary?.trend ?? [];
  const trendMaximum = Math.max(0, ...trend.map((point) => Math.abs(Number(point[trendMetric]))));
  function selectLocation(id: number) {
    const next = { ...filters, locationId: String(id) };
    setDraft(next); setFilters(next); setPage(1); setSelected([]); setScope("all"); setLoading(true);
  }
  return <main className="phase-four min-h-screen px-5 py-8 sm:px-8 lg:px-10"><div className="mx-auto max-w-[1500px] space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#356B45]">Operations / reporting</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Reports &amp; Exports</h1><p className="mt-2 text-sm text-[#6B756F]">Collection and trailer activity in Central Time.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => exportReport("csv")} disabled={exporting || loading || (scope === "selected" && selected.length === 0)} className="phase-four-secondary"><Download className="size-4" />Download CSV</button><button type="button" onClick={() => exportReport("xlsx")} disabled={exporting || loading || (scope === "selected" && selected.length === 0)} className="phase-four-primary"><FileSpreadsheet className="size-4" />{exporting ? "Preparing export…" : "Download Excel (.xlsx)"}</button></div></header>
    <form onSubmit={apply} className="phase-four-panel grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
      <Field label="Report type"><select className="field" value={draft.reportType} onChange={(event) => setDraft({ ...draft, reportType: event.target.value as OperationsFilters["reportType"] })}>{Object.entries(reportTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <Field label="Time period"><select className="field" value={draft.period} onChange={(event) => setDraft({ ...draft, period: event.target.value as OperationsFilters["period"] })}><option value="week">This Week</option><option value="month">This Month</option><option value="year">This Year</option><option value="specific_month">Specific Month / Year</option><option value="custom">Custom Date Range</option><option value="all">All Time</option></select></Field>
      <Field label="Location"><select className="field" value={draft.locationId} onChange={(event) => setDraft({ ...draft, locationId: event.target.value })}><option value="">All locations</option>{report?.filter_options.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></Field>
      {draft.reportType === "collection" && <Field label="Group totals by"><select className="field" value={draft.groupBy} onChange={(event) => setDraft({ ...draft, groupBy: event.target.value as OperationsFilters["groupBy"] })}><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select></Field>}
      {draft.period === "specific_month" && <Field label="Month / Year"><input required type="month" className="field" value={draft.month} onChange={(event) => setDraft({ ...draft, month: event.target.value })} /></Field>}
      {draft.period === "custom" && <><Field label="Start date"><input required type="date" className="field" value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} /></Field><Field label="End date"><input required type="date" min={draft.startDate || undefined} className="field" value={draft.endDate} onChange={(event) => setDraft({ ...draft, endDate: event.target.value })} /></Field></>}
      <div className="flex items-end"><button type="submit" className="phase-four-secondary">Apply filters</button></div>
    </form>
    {canSelect && <div className="phase-four-panel flex flex-wrap items-center gap-4 p-4 text-sm"><span className="font-semibold">Export scope</span><label className="flex items-center gap-2"><input type="radio" checked={scope === "all"} onChange={() => setScope("all")} />All filtered records</label><label className="flex items-center gap-2"><input type="radio" checked={scope === "selected"} onChange={() => setScope("selected")} />Selected records ({selected.length})</label><span className="text-[#6B756F]">Select records from the preview; selections persist when paging.</span></div>}
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">{error}</p>}
    {filters.reportType === "transactions" && !loading && transactionSummary && <>
      <section aria-label="Transaction summary" className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Total Transactions", value: transactionSummary.total_transactions.toLocaleString(), icon: ReceiptText },
          { label: "Mattress Units", value: compactNumber(transactionSummary.mattress_units), icon: Activity },
          { label: "Locations With Activity", value: transactionSummary.locations_with_activity.toLocaleString(), icon: MapPin },
        ].map(({ label, value, icon: Icon }) => <div key={label} className="phase-four-panel p-5"><span className="inline-flex rounded-xl bg-[#E8F0E9] p-2 text-[#356B45]"><Icon className="size-5" /></span><p className="mt-3 text-sm text-[#6B756F]">{label}</p><p className="mt-1 text-3xl font-semibold text-[#202923]">{value}</p></div>)}
      </section>
      <section className="grid gap-5 xl:grid-cols-[1.2fr_1fr]">
        <div className="phase-four-panel overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDE5DF] p-5"><h2 className="text-lg font-semibold">Transactions by Location</h2><label className="text-sm text-[#6B756F]">Sort by <select className="field ml-2 inline-block w-auto" value={locationSort} onChange={(event) => setLocationSort(event.target.value as typeof locationSort)}><option value="transactions">Transactions</option><option value="mattress_units">Mattress units</option></select></label></div>
          {locations.length === 0 ? <p className="p-6 text-sm text-[#6B756F]">No transactions in this period.</p> : <div className="overflow-x-auto"><table className="phase-four-table w-full"><thead><tr><th>Location</th><th className="text-right">Transactions</th><th className="text-right">Mattress Units</th></tr></thead><tbody>{locations.map((location) => <tr key={location.location_id}><td><button type="button" onClick={() => selectLocation(location.location_id)} className="font-semibold text-[#356B45] hover:underline">{location.location_name}</button></td><td className="text-right tabular-nums">{location.transactions.toLocaleString()}</td><td className="text-right tabular-nums">{compactNumber(location.mattress_units)}</td></tr>)}</tbody><tfoot><tr className="border-t border-[#DDE5DF] font-semibold"><td>Total</td><td className="text-right tabular-nums">{transactionSummary.total_transactions.toLocaleString()}</td><td className="text-right tabular-nums">{compactNumber(transactionSummary.mattress_units)}</td></tr></tfoot></table></div>}
        </div>
        <div className="phase-four-panel p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Collection Trend</h2><p className="text-xs text-[#6B756F]">{transactionSummary.trend_group_by === "day" ? "Daily" : transactionSummary.trend_group_by === "week" ? "Weekly" : "Monthly"} activity</p></div><div className="flex rounded-lg border border-[#DDE5DF] p-1 text-xs"><button type="button" onClick={() => setTrendMetric("transactions")} aria-pressed={trendMetric === "transactions"} className={`rounded-md px-2 py-1.5 ${trendMetric === "transactions" ? "bg-[#E8F0E9] font-semibold text-[#356B45]" : "text-[#6B756F]"}`}>Transactions</button><button type="button" onClick={() => setTrendMetric("mattress_units")} aria-pressed={trendMetric === "mattress_units"} className={`rounded-md px-2 py-1.5 ${trendMetric === "mattress_units" ? "bg-[#E8F0E9] font-semibold text-[#356B45]" : "text-[#6B756F]"}`}>Mattress Units</button></div></div>
          {trend.length === 0 ? <p className="mt-8 text-sm text-[#6B756F]">No activity to chart.</p> : <div className="mt-5 max-h-80 space-y-3 overflow-y-auto pr-1" role="img" aria-label={`${trendMetric === "transactions" ? "Transaction" : "Mattress unit"} activity by ${transactionSummary.trend_group_by}`}>
            {trend.map((point) => <div key={point.period} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3 text-xs sm:grid-cols-[6.5rem_1fr_auto]"><span className="tabular-nums text-[#6B756F]">{point.period}</span><div className="h-3 rounded-full bg-[#E8F0E9]"><div className={`h-3 rounded-full ${Number(point[trendMetric]) < 0 ? "bg-[#D97706]" : "bg-[#356B45]"}`} style={{ width: `${trendMaximum ? Math.max(2, Math.abs(Number(point[trendMetric])) / trendMaximum * 100) : 0}%` }} /></div><span className="min-w-12 text-right font-semibold tabular-nums">{trendMetric === "transactions" ? point.transactions : compactNumber(point.mattress_units)}</span></div>)}
          </div>}
        </div>
      </section>
    </>}
    <section className="phase-four-panel overflow-hidden" aria-label="Report preview">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDE5DF] p-5"><h2 className="text-lg font-semibold">{filters.reportType === "transactions" ? "Transaction Details" : reportTypes[filters.reportType]}</h2><p className="text-sm text-[#6B756F]">{report?.meta.total ?? 0} matching records</p></div>
      {loading ? <p role="status" className="p-8 text-center text-[#6B756F]">Loading report…</p> : !report?.data.length ? <p className="p-8 text-center text-[#6B756F]">No records match these filters. Adjust the period or location to try again.</p> : <div className="overflow-x-auto"><table className="phase-four-table w-full"><thead><tr>{canSelect && <th><span className="sr-only">Select</span></th>}{previewColumns[filters.reportType].map((column) => <th key={column}>{report.headers[column]}</th>)}</tr></thead><tbody>{report.data.map((row, index) => {
        const cells = previewColumns[filters.reportType].map((column) => isUnitColumn(filters.reportType, column) ? compactNumber(row[column]) : row[column]);
        return <tr key={report.ids[index] ?? index}>{canSelect && <td><input aria-label={`Select record ${report.ids[index]}`} type="checkbox" checked={selected.includes(report.ids[index])} onChange={() => setSelected((current) => current.includes(report.ids[index]) ? current.filter((id) => id !== report.ids[index]) : [...current, report.ids[index]])} /></td>}{cells.map((value, cell) => <td key={cell} className={cell === 2 && filters.reportType === "transactions" ? "max-w-44 truncate font-mono text-xs" : "whitespace-nowrap"} title={value}>{value || "—"}</td>)}</tr>;
      })}</tbody></table></div>}
    </section>
    {report && report.meta.last_page > 1 && <nav aria-label="Report pages" className="flex items-center justify-end gap-3"><button type="button" className="phase-four-secondary" disabled={loading || page <= 1} onClick={() => { setLoading(true); setPage(page - 1); }}>Previous</button><span className="text-sm text-[#6B756F]">Page {report.meta.current_page} of {report.meta.last_page}</span><button type="button" className="phase-four-secondary" disabled={loading || page >= report.meta.last_page} onClick={() => { setLoading(true); setPage(page + 1); }}>Next</button></nav>}
  </div></main>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="grid gap-2 text-sm font-medium"><span className="text-[#53635A]">{label}</span>{children}</label>; }

function compactNumber(value: string): string {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric.toLocaleString(undefined, { maximumFractionDigits: 8 }) : value;
}

function isUnitColumn(type: OperationsFilters["reportType"], column: number): boolean {
  return (type === "transactions" && column === 5) || (type === "loads" && column === 9) || (type === "collection" && column >= 2) || (type === "adjustments" && column === 3) || (type === "warehouse" && [5, 7].includes(column));
}
