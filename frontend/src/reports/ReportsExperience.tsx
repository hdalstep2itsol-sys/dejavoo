"use client";

import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Activity, Download, FileSpreadsheet, MapPin, ReceiptText } from "lucide-react";
import { requestErrorMessage } from "@/locations/errors";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import { getTransactionReport } from "@/transaction-reports/api";
import type { TransactionFilters, TransactionReportResponse, TransactionRow } from "@/transaction-reports/types";
import { downloadOperationsReport, getOperationsReport, type OperationsFilters, type OperationsReportResponse, type OperationsReportType } from "./operations";
import "@/design/phase-four.css";

type Tab = "collection" | "transactions" | "trailers" | "forecast" | "health";
const tabs: Array<{ id: Tab; label: string }> = [
  { id: "collection", label: "Collection" },
  { id: "transactions", label: "Transactions" },
  { id: "trailers", label: "Trailer History" },
  { id: "forecast", label: "Forecast Performance" },
  { id: "health", label: "System Health & Issues" },
];
const initial: OperationsFilters = { reportType: "transactions", period: "month", month: "", startDate: "", endDate: "", locationId: "", groupBy: "day", search: "" };
const previewColumns: Record<"loads" | "adjustments" | "warehouse", number[]> = {
  loads: [0, 1, 14, 3, 4, 13, 9, 10, 16, 17, 11, 2],
  adjustments: [0, 1, 2, 3, 4, 5],
  warehouse: [0, 1, 9, 5, 6, 11, 12, 7, 8],
};

export default function ReportsExperience() {
  const params = useSearchParams();
  const requestedTab = params.get("tab");
  const [tab, setTab] = useState<Tab>(tabs.some((item) => item.id === requestedTab) ? requestedTab as Tab : "collection");
  const [draft, setDraft] = useState(initial);
  const [filters, setFilters] = useState(initial);
  const [trailerView, setTrailerView] = useState<"loads" | "adjustments" | "warehouse">("loads");
  const [report, setReport] = useState<OperationsReportResponse | null>(null);
  const [health, setHealth] = useState<TransactionReportResponse | null>(null);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [scope, setScope] = useState<"all" | "selected">("all");
  const [locationSort, setLocationSort] = useState<"transactions" | "mattress_units">("transactions");
  const [trendMetric, setTrendMetric] = useState<"transactions" | "mattress_units">("mattress_units");
  const [issueType, setIssueType] = useState<TransactionFilters["issueType"]>("");
  const [issueStatus, setIssueStatus] = useState("");
  const [selectedRow, setSelectedRow] = useState<string[] | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<TransactionRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const activeType: OperationsReportType = tab === "trailers" ? trailerView : tab === "forecast" ? "forecast_performance" : "transactions";
  const activeFilters: OperationsFilters = useMemo(() => ({ ...filters, reportType: activeType }), [filters, activeType]);
  const issueFilters: TransactionFilters = useMemo(() => ({
    period: filters.period, month: filters.month, issuesOnly: true, issueType,
    startDate: filters.period === "custom" ? filters.startDate : "",
    endDate: filters.period === "custom" ? filters.endDate : "",
    locationId: filters.locationId, status: issueStatus,
    terminal: "", requestType: "", transactionType: "", search: "",
  }), [filters, issueType, issueStatus]);

  useEffect(() => {
    let cancelled = false;
    const request = tab === "health" ? getTransactionReport(issueFilters, page) : getOperationsReport(activeFilters, page);
    void request.then((value) => {
      if (cancelled) return;
      if (tab === "health") setHealth(value as TransactionReportResponse);
      else setReport(value as OperationsReportResponse);
      setError("");
    }).catch((caught) => { if (!cancelled) setError(requestErrorMessage(caught)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [tab, activeFilters, issueFilters, page]);

  function changeTab(next: Tab) {
    setTab(next); setPage(1); setSelected([]); setScope("all"); setSelectedRow(null); setSelectedIssue(null); setLoading(true);
    window.history.replaceState(null, "", `/admin/reports?tab=${next}`);
  }
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPage(1); setSelected([]); setScope("all"); setFilters({ ...draft }); setLoading(true);
  }
  function chooseLocation(id: number) {
    const next = { ...filters, locationId: String(id) };
    setDraft(next); setFilters(next); changeTab("transactions");
  }
  async function exportReport(format: "csv" | "xlsx") {
    setExporting(true); setError("");
    try {
      await downloadOperationsReport({ ...activeFilters, reportType: tab === "collection" ? "collection" : activeType }, format, scope === "selected" && tab !== "collection" ? selected : undefined);
    } catch (caught) { setError(requestErrorMessage(caught)); }
    finally { setExporting(false); }
  }

  const summary = report?.transaction_summary;
  const locations = [...(summary?.by_location ?? [])].sort((a, b) => locationSort === "transactions" ? b.transactions - a.transactions || a.location_name.localeCompare(b.location_name) : Number(b.mattress_units) - Number(a.mattress_units) || a.location_name.localeCompare(b.location_name));
  const trend = summary?.trend ?? [];
  const trendMax = Math.max(0, ...trend.map((item) => Math.abs(Number(item[trendMetric]))));
  const meta = tab === "health" ? health?.meta : report?.meta;
  const canSelect = tab === "transactions" || tab === "trailers";

  return <main className="phase-four min-h-screen px-4 py-7 sm:px-8 lg:px-10"><div className="mx-auto max-w-[1500px] space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#356B45]">Operations</p><h1 className="mt-1 text-3xl font-semibold">Reports</h1></div>{tab !== "health" && <div className="flex flex-wrap gap-2"><button type="button" onClick={() => void exportReport("csv")} disabled={loading || exporting || (scope === "selected" && selected.length === 0)} className="phase-four-secondary"><Download className="size-4" />CSV</button><button type="button" onClick={() => void exportReport("xlsx")} disabled={loading || exporting || (scope === "selected" && selected.length === 0)} className="phase-four-primary"><FileSpreadsheet className="size-4" />{exporting ? "Preparing…" : "Excel"}</button></div>}</header>
    <nav aria-label="Report sections" className="flex gap-2 overflow-x-auto border-b border-[#DDE5DF] pb-2">{tabs.map((item) => <button type="button" key={item.id} aria-current={tab === item.id ? "page" : undefined} onClick={() => changeTab(item.id)} className={`shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold ${tab === item.id ? "bg-[#356B45] text-white" : "bg-white text-[#53635A] hover:bg-[#E8F0E9]"}`}>{item.label}</button>)}</nav>
    <form onSubmit={apply} className="phase-four-panel grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Time period"><select className="field" value={draft.period} onChange={(e) => setDraft({ ...draft, period: e.target.value as OperationsFilters["period"] })}><option value="week">This Week</option><option value="month">This Month</option><option value="year">This Year</option><option value="specific_month">Specific Month</option><option value="custom">Custom Range</option><option value="all">All Time</option></select></Field>
      <Field label="Location"><select className="field" value={draft.locationId} onChange={(e) => setDraft({ ...draft, locationId: e.target.value })}><option value="">All Locations</option>{(report?.filter_options.locations ?? health?.filter_options.locations ?? []).map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></Field>
      {draft.period === "specific_month" && <Field label="Month"><input type="month" required className="field" value={draft.month} onChange={(e) => setDraft({ ...draft, month: e.target.value })} /></Field>}
      {draft.period === "custom" && <><Field label="Start date"><input type="date" required className="field" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} /></Field><Field label="End date"><input type="date" required min={draft.startDate || undefined} className="field" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} /></Field></>}
      {tab === "transactions" && <Field label="Transaction ID"><input className="field" value={draft.search ?? ""} onChange={(e) => setDraft({ ...draft, search: e.target.value })} placeholder="Search transaction ID" /></Field>}
      <div className="flex items-end"><button type="submit" className="phase-four-secondary">Apply filters</button></div>
    </form>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">{error}</p>}
    {loading && <LoadingSpinner label="Loading report" className="phase-four-panel p-8" />}

    {!loading && tab === "collection" && summary && <><section aria-label="Collection totals" className="grid gap-3 sm:grid-cols-3">{[
      { label: "Total Transactions", value: summary.total_transactions.toLocaleString(), icon: ReceiptText },
      { label: "Net Mattress Units", value: compact(summary.mattress_units), icon: Activity },
      { label: "Locations With Activity", value: summary.locations_with_activity.toLocaleString(), icon: MapPin },
    ].map(({ label, value, icon: Icon }) => <div key={label} className="phase-four-panel p-5"><Icon className="size-5 text-[#356B45]" /><p className="mt-3 text-sm text-[#6B756F]">{label}</p><p className="mt-1 text-3xl font-semibold">{value}</p></div>)}</section>
<section className="grid gap-5 xl:grid-cols-[1.2fr_1fr]"><div className="phase-four-panel overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDE5DF] p-5"><h2 className="text-lg font-semibold">By Location</h2><label className="text-sm">Sort by <select className="field ml-2 inline-block w-auto" value={locationSort} onChange={(e) => setLocationSort(e.target.value as typeof locationSort)}><option value="transactions">Transactions</option><option value="mattress_units">Mattress units</option></select></label></div>{locations.length ? <div className="overflow-x-auto"><table className="phase-four-table w-full"><thead><tr><th>Location</th><th>Transactions</th><th>Mattress Units</th><th className="max-w-28 whitespace-normal">Warehouse Count</th></tr></thead><tbody>{locations.map((location) => <tr key={location.location_id}><td><button type="button" className="font-semibold text-[#356B45] hover:underline" onClick={() => chooseLocation(location.location_id)}>{location.location_name}</button></td><td>{location.transactions.toLocaleString()}</td><td>{compact(location.mattress_units)}</td><td>{location.warehouse_confirmed_count ?? "Pending"}</td></tr>)}</tbody><tfoot><tr className="border-t border-[#DDE5DF] font-semibold"><td>Total</td><td>{summary.total_transactions.toLocaleString()}</td><td>{compact(summary.mattress_units)}</td><td>{locations.some((location) => location.warehouse_confirmed_count !== null) ? locations.reduce((total, location) => total + (location.warehouse_confirmed_count ?? 0), 0) : "Pending"}</td></tr></tfoot></table></div> : <p className="p-6 text-sm text-[#6B756F]">No collection activity for these filters.</p>}</div>
    <div className="phase-four-panel p-5"><div className="flex flex-wrap justify-between gap-2"><h2 className="text-lg font-semibold">Collection Trend</h2><select aria-label="Trend metric" className="field w-auto" value={trendMetric} onChange={(e) => setTrendMetric(e.target.value as typeof trendMetric)}><option value="mattress_units">Mattress Units</option><option value="transactions">Transactions</option></select></div><p className="mt-1 text-xs text-[#6B756F]">{summary.trend_group_by === "day" ? "Daily" : summary.trend_group_by === "week" ? "Weekly" : "Monthly"} · Central Time</p>{trend.length ? <div className="mt-5 max-h-80 space-y-3 overflow-y-auto">{trend.map((point) => <div key={point.period} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3 text-xs"><span>{point.period}</span><div className="h-3 rounded-full bg-[#E8F0E9]"><div className={`h-3 rounded-full ${Number(point[trendMetric]) < 0 ? "bg-[#D97706]" : "bg-[#356B45]"}`} style={{ width: `${trendMax ? Math.max(2, Math.abs(Number(point[trendMetric])) / trendMax * 100) : 0}%` }} /></div><strong>{trendMetric === "transactions" ? point.transactions : compact(point.mattress_units)}</strong></div>)}</div> : <p className="mt-5 text-sm text-[#6B756F]">No activity to chart.</p>}</div></section></>}

    {!loading && tab === "transactions" && report && <section className="phase-four-panel overflow-hidden"><div className="border-b border-[#DDE5DF] p-5"><h2 className="text-lg font-semibold">Payment Transactions</h2><p className="text-sm text-[#6B756F]">{report.meta.total} normalized records</p></div>{report.data.length ? <div className="overflow-x-auto"><table className="phase-four-table w-full"><thead><tr><th>Select</th><th>Date & Time</th><th>Location</th><th>Transaction ID</th><th>Amount</th><th>Mattress Units</th><th>Status</th><th></th></tr></thead><tbody>{report.data.map((row, i) => <tr key={report.ids[i]}><td><input type="checkbox" aria-label={`Select transaction ${report.ids[i]}`} checked={selected.includes(report.ids[i])} onChange={() => toggleSelection(report.ids[i], selected, setSelected)} /></td><td className="whitespace-nowrap">{row[0]}</td><td>{row[1]}</td><td className="max-w-40 truncate font-mono text-xs" title={row[2]}>{row[2]}</td><td>${row[4]}</td><td>{compact(row[5])}</td><td><span className="rounded-full bg-[#E8F0E9] px-2 py-1 text-xs font-semibold text-[#356B45]">Processed</span></td><td><button type="button" className="font-semibold text-[#356B45] hover:underline" onClick={() => setSelectedRow(row)}>View details</button></td></tr>)}</tbody></table></div> : <p className="p-8 text-center text-[#6B756F]">No transactions found.</p>}</section>}
{!loading && tab === "trailers" && report && <><div className="flex flex-wrap gap-2" aria-label="Trailer report type">{([{ id: "loads", label: "Load Cycles" }, { id: "adjustments", label: "Manual Adjustments" }, { id: "warehouse", label: "Warehouse Counts" }] as const).map((item) => <button key={item.id} type="button" onClick={() => { setTrailerView(item.id); setPage(1); setSelected([]); setScope("all"); setLoading(true); }} className={`rounded-lg border px-3 py-2 text-sm ${trailerView === item.id ? "border-[#356B45] bg-[#E8F0E9] font-semibold text-[#356B45]" : "border-[#DDE5DF] bg-white"}`}>{item.label}</button>)}</div><section className="phase-four-panel overflow-hidden"><div className="border-b border-[#DDE5DF] p-5"><h2 className="text-lg font-semibold">{trailerView === "loads" ? "Trailer / Load History" : trailerView === "adjustments" ? "Manual Adjustments" : "Warehouse Counts"}</h2><p className="text-sm text-[#6B756F]">{report.meta.total} records</p></div>{report.data.length ? <div className="overflow-x-auto"><table className="phase-four-table w-full"><thead><tr><th>Select</th>{previewColumns[trailerView].map((index) => <th key={index}>{trailerView === "loads" && index === 10 ? <span className="block max-w-28 whitespace-normal leading-tight">Warehouse Count</span> : report.headers[index]}</th>)}</tr></thead><tbody>{report.data.map((row, i) => <tr key={report.ids[i]}><td><input type="checkbox" aria-label={`Select record ${report.ids[i]}`} checked={selected.includes(report.ids[i])} onChange={() => toggleSelection(report.ids[i], selected, setSelected)} /></td>{previewColumns[trailerView].map((index) => <td key={index} className="whitespace-nowrap">{trailerView === "loads" && index === 10 && row[index] === "" ? "Pending" : [7, 8, 9, 11].includes(index) && trailerView === "loads" || index === 3 && trailerView === "adjustments" || [5, 7].includes(index) && trailerView === "warehouse" ? compact(row[index]) : row[index] || "—"}</td>)}</tr>)}</tbody></table></div> : <p className="p-8 text-center text-[#6B756F]">No records found.</p>}</section></>}
    {!loading && tab === "forecast" && report && <section className="phase-four-panel overflow-hidden"><div className="border-b border-[#DDE5DF] p-5"><h2 className="text-lg font-semibold">Forecast Performance</h2><p className="text-sm text-[#6B756F]">{report.meta.total} confirmed forecast loads. Predictions are saved at swap; counts are confirmed by warehouse. MAE is average absolute error in mattresses; WAPE is total absolute error divided by confirmed mattresses, not an accuracy guarantee.</p></div>{report.data.length ? <div className="overflow-x-auto"><table className="phase-four-table w-full"><thead><tr>{report.headers.map((header) => <th key={header} className="whitespace-nowrap">{header}</th>)}</tr></thead><tbody>{report.data.map((row, index) => <tr key={report.ids[index]}>{row.map((value, column) => <td key={column} className="whitespace-nowrap">{value || (column === 4 || column >= 6 ? "Not available" : "—")}</td>)}</tr>)}</tbody></table></div> : <p className="p-8 text-center text-[#6B756F]">No confirmed forecast loads match these filters.</p>}</section>}
    {!loading && tab === "health" && health && <><section className="grid gap-3 sm:grid-cols-3">{[
      { label: "FEED Status (live)", value: health.summary.feed_health === "healthy" ? "Healthy" : health.summary.feed_health === "warning" ? "Warning" : "Awaiting first transaction" },
      { label: "Last Activity (global)", value: health.summary.last_processed_at ?? "None yet" },
      { label: "Issues Requiring Attention", value: String(health.summary.failed_rejected_requests + health.summary.conflicts) },
    ].map((item) => <div key={item.label} className="phase-four-panel p-5"><p className="text-sm text-[#6B756F]">{item.label}</p><p className="mt-2 text-xl font-semibold">{item.value}</p></div>)}</section><div className="phase-four-panel grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3"><Field label="Issue type"><select className="field" value={issueType} onChange={(e) => { setIssueType(e.target.value as typeof issueType); setPage(1); setLoading(true); }}><option value="">All issues</option><option value="terminal">Terminal / location</option><option value="authentication">Authentication</option><option value="processing">Processing</option><option value="conflict">Conflict</option></select></Field><Field label="Status"><select className="field" value={issueStatus} onChange={(e) => { setIssueStatus(e.target.value); setPage(1); setLoading(true); }}><option value="">All statuses</option>{["failed", "rejected", "conflict", "terminal_unknown", "terminal_inactive", "location_inactive"].map((status) => <option key={status} value={status}>{human(status)}</option>)}</select></Field></div><section className="phase-four-panel overflow-hidden"><div className="border-b border-[#DDE5DF] p-5"><h2 className="text-lg font-semibold">Issues</h2></div>{health.data.length ? <div className="overflow-x-auto"><table className="phase-four-table w-full"><thead><tr><th>Date & Time</th><th>Location</th><th>Transaction ID</th><th>Issue</th><th>Status</th><th></th></tr></thead><tbody>{health.data.map((row) => <tr key={`${row.kind}-${row.id}`}><td className="whitespace-nowrap">{row.received_at ?? "—"}</td><td>{row.location_name ?? "Location unavailable"}</td><td className="max-w-40 truncate font-mono text-xs" title={row.provider_transaction_id ?? ""}>{row.provider_transaction_id ?? "—"}</td><td>{row.explanation ?? human(row.error_code ?? row.comparison_reason ?? "Processing issue")}</td><td><span className="rounded-full bg-[#FFF4DC] px-2 py-1 text-xs font-semibold text-[#9A5D09]">{human(row.status)}</span></td><td><button type="button" className="font-semibold text-[#356B45] hover:underline" onClick={() => setSelectedIssue(row)}>View details</button></td></tr>)}</tbody></table></div> : <p className="p-8 text-center text-[#6B756F]">No issues found.</p>}</section></>}
    {canSelect && !loading && <div className="flex flex-wrap items-center gap-4 text-sm"><span className="font-semibold">Export:</span><label className="flex items-center gap-2"><input type="radio" checked={scope === "all"} onChange={() => setScope("all")} />All filtered records</label><label className="flex items-center gap-2"><input type="radio" checked={scope === "selected"} onChange={() => setScope("selected")} />Selected ({selected.length})</label></div>}
    {meta && meta.last_page > 1 && <nav aria-label="Report pages" className="flex items-center justify-end gap-3"><button type="button" disabled={loading || page <= 1} onClick={() => { setPage(page - 1); setLoading(true); }} className="phase-four-secondary">Previous</button><span className="text-sm">Page {meta.current_page} of {meta.last_page}</span><button type="button" disabled={loading || page >= meta.last_page} onClick={() => { setPage(page + 1); setLoading(true); }} className="phase-four-secondary">Next</button></nav>}
    {selectedRow && <div role="dialog" aria-modal="true" aria-label="Transaction details" className="fixed inset-0 z-50 flex items-center justify-center bg-[#192D25]/60 p-4"><div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl"><h2 className="text-xl font-semibold">Transaction Details</h2><dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">{[["Date & Time", selectedRow[0]], ["Location", selectedRow[1]], ["Transaction ID", selectedRow[2]], ["Type", selectedRow[3]], ["Amount", `$${selectedRow[4]}`], ["Mattress Units", compact(selectedRow[5])], ["Load", selectedRow[8]]].map(([label, value]) => <div key={label}><dt className="text-[#6B756F]">{label}</dt><dd className="break-all font-semibold">{value || "—"}</dd></div>)}</dl><button type="button" onClick={() => setSelectedRow(null)} className="phase-four-secondary mt-6">Close</button></div></div>}
    {selectedIssue && <div role="dialog" aria-modal="true" aria-label="Issue details" className="fixed inset-0 z-50 flex items-center justify-center bg-[#192D25]/60 p-4"><div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl"><h2 className="text-xl font-semibold">Issue Details</h2><p className="mt-3 text-sm">{selectedIssue.explanation ?? human(selectedIssue.error_code ?? selectedIssue.comparison_reason ?? "Processing issue")}</p><dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">{[["Received", selectedIssue.received_at], ["Location", selectedIssue.location_name ?? "Location unavailable"], ["Transaction ID", selectedIssue.provider_transaction_id], ["Status", human(selectedIssue.status)]].map(([label, value]) => <div key={label}><dt className="text-[#6B756F]">{label}</dt><dd className="break-all font-semibold">{value || "—"}</dd></div>)}</dl><button type="button" onClick={() => setSelectedIssue(null)} className="phase-four-secondary mt-6">Close</button></div></div>}
  </div></main>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="grid gap-2 text-sm font-medium"><span className="text-[#53635A]">{label}</span>{children}</label>; }
function compact(value: string): string { const number = Number(value); return Number.isFinite(number) ? number.toLocaleString(undefined, { maximumFractionDigits: 8 }) : value; }
function human(value: string): string { return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }
function toggleSelection(id: number, selected: number[], setter: React.Dispatch<React.SetStateAction<number[]>>) { setter(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]); }
