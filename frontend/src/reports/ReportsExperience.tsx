"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { requestErrorMessage } from "@/locations/errors";
import { downloadOperationsReport, getOperationsReport, type OperationsFilters, type OperationsReportResponse } from "./operations";
import "@/design/phase-four.css";

const initial: OperationsFilters = { reportType: "transactions", period: "month", month: "", startDate: "", endDate: "", locationId: "", groupBy: "day" };
const reportTypes = { transactions: "Transactions", loads: "Trailer / Load History", collection: "Mattress Collection Summary", adjustments: "Manual Adjustments", warehouse: "Warehouse Count Report" } as const;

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
  return <main className="phase-four min-h-screen px-5 py-8 sm:px-8 lg:px-10"><div className="mx-auto max-w-[1500px] space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#356B45]">Operations / reporting</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Reports &amp; Exports</h1><p className="mt-2 text-sm text-[#6B756F]">Read-only operational reports in Central Time. Payment reports use normalized transactions, not webhook deliveries.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => exportReport("csv")} disabled={exporting || loading || (scope === "selected" && selected.length === 0)} className="phase-four-secondary"><Download className="size-4" />Download CSV</button><button type="button" onClick={() => exportReport("xlsx")} disabled={exporting || loading || (scope === "selected" && selected.length === 0)} className="phase-four-primary"><FileSpreadsheet className="size-4" />{exporting ? "Preparing export…" : "Download Excel (.xlsx)"}</button></div></header>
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
    <section className="phase-four-panel overflow-hidden" aria-label="Report preview"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDE5DF] p-5"><h2 className="text-lg font-semibold">{reportTypes[filters.reportType]}</h2><p className="text-sm text-[#6B756F]">{report?.meta.total ?? 0} matching records</p></div>{loading ? <p role="status" className="p-8 text-center text-[#6B756F]">Loading report…</p> : !report?.data.length ? <p className="p-8 text-center text-[#6B756F]">No records match these filters. Adjust the period or location to try again.</p> : <div className="overflow-x-auto"><table className="phase-four-table min-w-max"><thead><tr>{canSelect && <th><span className="sr-only">Select</span></th>}{report.headers.map((heading) => <th key={heading}>{heading}</th>)}</tr></thead><tbody>{report.data.map((row, index) => <tr key={report.ids[index] ?? index}>{canSelect && <td><input aria-label={`Select record ${report.ids[index]}`} type="checkbox" checked={selected.includes(report.ids[index])} onChange={() => setSelected((current) => current.includes(report.ids[index]) ? current.filter((id) => id !== report.ids[index]) : [...current, report.ids[index]])} /></td>}{row.map((value, cell) => <td key={cell} className="whitespace-nowrap">{value || "—"}</td>)}</tr>)}</tbody></table></div>}</section>
    {report && report.meta.last_page > 1 && <nav aria-label="Report pages" className="flex items-center justify-end gap-3"><button type="button" className="phase-four-secondary" disabled={loading || page <= 1} onClick={() => { setLoading(true); setPage(page - 1); }}>Previous</button><span className="text-sm text-[#6B756F]">Page {report.meta.current_page} of {report.meta.last_page}</span><button type="button" className="phase-four-secondary" disabled={loading || page >= report.meta.last_page} onClick={() => { setLoading(true); setPage(page + 1); }}>Next</button></nav>}
  </div></main>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="grid gap-2 text-sm font-medium"><span className="text-[#53635A]">{label}</span>{children}</label>; }
