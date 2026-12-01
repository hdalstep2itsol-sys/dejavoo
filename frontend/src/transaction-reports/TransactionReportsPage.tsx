"use client";

import Link from "next/link";
import { Download, Activity, CreditCard, AlertTriangle, CheckCircle2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { requestErrorMessage } from "@/locations/errors";
import { downloadTransactionReport, getTransactionReport, queryString } from "./api";
import type { TransactionFilters, TransactionReportResponse, TransactionRow } from "./types";
import "@/design/phase-four.css";

function filtersFromUrl(params: URLSearchParams): TransactionFilters {
  return {
    startDate: params.get("start_date") ?? "",
    endDate: params.get("end_date") ?? "",
    locationId: params.get("location_id") ?? "",
    terminal: params.get("terminal") ?? "",
    status: params.get("status") ?? "",
    requestType: params.get("request_type") ?? "",
    transactionType: params.get("transaction_type") ?? "",
    search: params.get("search") ?? "",
  };
}

function statusLabel(row: TransactionRow): string {
  if (row.display_status === "Update Linked") return "Update Linked";
  if (row.status === "ignored") return row.display_status;
  return row.status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function human(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function requestLabel(row: TransactionRow): string {
  if (row.event_type === "Settlement") return "Settlement";
  if (row.request_type === "N") return "New Transaction";
  if (row.request_type === "U") return "Additional Details";
  return row.kind === "attempt" ? "Delivery Attempt" : "Other Event";
}

function shortened(value: string | null): string {
  if (!value) return "—";
  return value.length > 23 ? `${value.slice(0, 10)}…${value.slice(-8)}` : value;
}

const inputClass = "phase-four-field mt-1";

export function TransactionReportsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentQuery = searchParams.toString();
  const [draft, setDraft] = useState<TransactionFilters>(() => filtersFromUrl(new URLSearchParams(currentQuery)));
  const [filters, setFilters] = useState<TransactionFilters>(() => filtersFromUrl(new URLSearchParams(currentQuery)));
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get("page")) || 1));
  const [report, setReport] = useState<TransactionReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void getTransactionReport(filters, page).then((result) => {
      if (!cancelled) { setReport(result); setError(""); }
    }).catch((caught) => {
      if (!cancelled) setError(requestErrorMessage(caught));
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [filters, page]);

  function navigate(nextFilters: TransactionFilters, nextPage: number) {
    setLoading(true);
    setFilters(nextFilters);
    setPage(nextPage);
    const query = queryString(nextFilters, nextPage);
    router.replace(`/admin/transaction-reports${query ? `?${query}` : ""}`, { scroll: false });
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate({ ...draft }, 1);
  }

  function clear() {
    const empty = filtersFromUrl(new URLSearchParams());
    setDraft(empty);
    navigate(empty, 1);
  }

  async function exportReport(format: "csv" | "xlsx") {
    setExporting(true);
    setError("");
    try { await downloadTransactionReport(filters, format); }
    catch (caught) { setError(requestErrorMessage(caught)); }
    finally { setExporting(false); }
  }

  const summary = report?.summary;
  const context = queryString(filters, page);
  return (
    <main className="phase-four min-h-screen px-5 py-8 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-[1500px] space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#356B45]">Operations / payments</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Transaction Reports</h1>
            <p className="mt-2 max-w-2xl text-sm text-[#6B756F]">Review payments and delivery issues. Supplementary Dejavoo updates do not create another payment.</p>
          </div>
          <div className="flex flex-wrap gap-2"><button type="button" onClick={() => exportReport("csv")} disabled={exporting || loading} className="phase-four-secondary"><Download className="size-4" />Export filtered CSV</button><button type="button" onClick={() => exportReport("xlsx")} disabled={exporting || loading} className="phase-four-primary"><Download className="size-4" />{exporting ? "Preparing export…" : "Export Excel"}</button></div>
        </header>

        {summary && <section aria-label="Report summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Total Transactions", value: summary.total_transactions, note: "Distinct provider transaction IDs", icon: CreditCard },
            { label: "Processed Payments", value: summary.successfully_processed_transactions, note: "Unique successfully processed new payments", icon: CheckCircle2 },
            { label: "Failed / Rejected Deliveries", value: summary.failed_rejected_requests, note: "Requests, not unique transactions", icon: AlertTriangle },
            { label: "Issues to Review", value: summary.conflicts + summary.failed_rejected_requests, note: "Conflicts plus failed or rejected records", icon: Activity },
          ].map(({ label, value, note, icon: Icon }) => <div key={label} className="phase-four-panel p-5"><span className="inline-flex rounded-xl bg-[#E8F0E9] p-2 text-[#356B45]"><Icon className="size-5" /></span><p className="mt-4 text-sm text-[#6B756F]">{label}</p><p className="mt-1 text-3xl font-semibold">{value}</p><p className="mt-1 text-xs text-[#6B756F]">{note}</p></div>)}
        </section>}

        {summary && <section className="phase-four-panel flex flex-wrap items-center justify-between gap-3 px-5 py-4" aria-label="FEED health">
          <div><p className="text-sm font-semibold">FEED health <span className={summary.feed_health === "warning" ? "text-amber-300" : "text-emerald-300"}>{summary.feed_health.replaceAll("_", " ")}</span></p><p className="mt-1 text-xs text-slate-400">Last processed: {summary.last_processed_at ?? "None yet"}</p></div>
          <p className="text-xs text-slate-400">{summary.recent_failure_count} failed deliveries in the last {Math.round(summary.failure_window_seconds / 3600)} hours · live status is not filter-limited</p>
        </section>}

        <section className="phase-four-panel p-5" aria-label="Report filters">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Find records</h2><span className="text-xs text-slate-500">Tennessee time (America/Chicago)</span></div>
          <form onSubmit={apply} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="text-sm text-slate-300">From<input className={inputClass} type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} /></label>
            <label className="text-sm text-slate-300">To<input className={inputClass} type="date" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} /></label>
            <label className="text-sm text-slate-300">Location<select className={inputClass} value={draft.locationId} onChange={(e) => setDraft({ ...draft, locationId: e.target.value })}><option value="">All locations</option>{report?.filter_options.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
            <label className="text-sm text-slate-300">Request type<select className={inputClass} value={draft.requestType} onChange={(e) => setDraft({ ...draft, requestType: e.target.value })}><option value="">All requests</option><option value="N">New transaction</option><option value="U">Additional details</option></select></label>
            <label className="text-sm text-slate-300">Status<select className={inputClass} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}><option value="">All statuses</option>{["processed", "ignored", "duplicate", "conflict", "failed", "rejected", "unsupported", "terminal_unknown", "terminal_inactive", "location_inactive"].map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
            <label className="text-sm text-slate-300">TPN / terminal<input className={inputClass} value={draft.terminal} onChange={(e) => setDraft({ ...draft, terminal: e.target.value })} placeholder="Exact identifier" /></label>
            <label className="text-sm text-slate-300 sm:col-span-2">Transaction ID / event ID / TPN<input className={inputClass} value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} placeholder="Search provider references" /></label>
            <div className="flex gap-3 sm:col-span-2 xl:col-span-4"><button type="submit" className="phase-four-primary">Apply filters</button><button type="button" onClick={clear} className="phase-four-secondary">Clear</button></div>
          </form>
        </section>

        {error && <p role="alert" className="rounded-lg border border-red-800 bg-red-950/50 p-4 text-red-200">{error}</p>}
        <section className="phase-four-panel overflow-hidden" aria-label="FEED records">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDE5DF] px-5 py-4"><div><h2 className="text-lg font-semibold">Transaction &amp; Webhook Activity</h2><p className="text-xs text-[#6B756F]">Payments, ignored updates, settlement notices and delivery issues</p></div><p className="text-sm text-[#6B756F]">{report?.meta.total ?? 0} records</p></div>
          {loading && <p role="status" className="px-5 py-8 text-slate-400">Loading records…</p>}
          {!loading && report?.data.length === 0 && <p className="px-5 py-10 text-center text-slate-400">No records match these filters.</p>}
          {!loading && report && report.data.length > 0 && <div className="overflow-x-auto"><table className="phase-four-table min-w-[980px]"><thead><tr>{["Received (CT)", "Location", "Transaction ID", "Event", "Amount", "Status", "Reason", ""].map((head) => <th key={head}>{head}</th>)}</tr></thead><tbody>{report.data.map((row) => <tr key={`${row.kind}-${row.id}`}><td className="whitespace-nowrap">{row.received_at ?? "—"}</td><td>{row.location_name ?? "Unresolved"}</td><td className="font-mono text-xs" title={row.provider_transaction_id ?? undefined}>{shortened(row.provider_transaction_id)}{row.provider_transaction_id && <button type="button" aria-label="Copy transaction ID" onClick={() => void navigator.clipboard.writeText(row.provider_transaction_id!)} className="ml-2 font-semibold text-[#356B45] hover:underline">Copy</button>}</td><td>{requestLabel(row)}</td><td>{row.request_type === "U" ? "—" : row.amount === null ? "—" : `$${row.amount}`}</td><td><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.status === "processed" ? "bg-[#E8F0E9] text-[#356B45]" : row.status === "ignored" || row.display_status === "Update Linked" ? "bg-[#EEF1EF] text-[#53635A]" : row.status === "conflict" || row.status === "failed" || row.status === "rejected" ? "bg-[#FFF4DC] text-[#9A5D09]" : "bg-[#EEF1EF] text-[#53635A]"}`}>{statusLabel(row)}</span></td><td className="max-w-60 text-xs text-[#6B756F]">{row.comparison_reason ? human(row.comparison_reason) : row.error_code ? row.explanation ?? row.error_code : "—"}</td><td><Link className="font-semibold text-[#356B45] hover:underline" href={`/admin/transaction-reports/${row.kind}/${row.id}${context ? `?${context}` : ""}`}>View details</Link></td></tr>)}</tbody></table></div>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DDE5DF] px-5 py-4 text-sm"><p className="text-[#6B756F]">Page {report?.meta.current_page ?? page} of {report?.meta.last_page ?? 1} · {report?.meta.total ?? 0} total · 20 per page</p><div className="flex gap-2"><button type="button" disabled={page <= 1 || loading} onClick={() => navigate(filters, page - 1)} className="phase-four-secondary">Previous</button><button type="button" disabled={page >= (report?.meta.last_page ?? 1) || loading} onClick={() => navigate(filters, page + 1)} className="phase-four-secondary">Next</button></div></div>
        </section>
        {summary && <section className="phase-four-panel p-5" aria-label="Webhook activity summary"><h2 className="text-lg font-semibold">Webhook Activity</h2><p className="mt-1 text-sm text-[#6B756F]">Technical delivery totals for the selected filters; these are not payment counts.</p><dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3"><div><dt className="text-[#6B756F]">Recorded delivery attempts</dt><dd className="mt-1 text-xl font-semibold">{summary.recorded_delivery_attempts}</dd></div><div><dt className="text-[#6B756F]">Supplementary updates</dt><dd className="mt-1 text-xl font-semibold">{summary.ignored_updates + summary.linked_updates}</dd></div><div><dt className="text-[#6B756F]">Net normalized amount</dt><dd className="mt-1 text-xl font-semibold">${summary.net_processed_amount}</dd></div></dl></section>}
        <p className="text-xs text-[#6B756F]">Summary metrics follow the selected filters. A filter-wide mattress total is not provided by this report; use the load report for operational units. Ignored U updates never create payments or add mattress units. Historical request bodies were not saved, so their sanitized JSON is unavailable.</p>
      </div>
    </main>
  );
}
