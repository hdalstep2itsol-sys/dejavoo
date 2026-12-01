"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { requestErrorMessage } from "@/locations/errors";
import { downloadTransactionReport, getTransactionReport, queryString } from "./api";
import type { TransactionFilters, TransactionReportResponse, TransactionRow } from "./types";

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

const inputClass = "mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none";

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

  async function exportCsv() {
    setExporting(true);
    setError("");
    try { await downloadTransactionReport(filters); }
    catch (caught) { setError(requestErrorMessage(caught)); }
    finally { setExporting(false); }
  }

  const summary = report?.summary;
  const context = queryString(filters, page);
  return (
    <main className="min-h-screen px-4 py-7 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1500px] space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">Operations / Payments</p>
            <h1 className="mt-1 text-3xl font-semibold">Transaction Reports</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-400">Follow each payment from the Dejavoo FEED through processing. Additional-detail updates are shown separately from new payments.</p>
          </div>
          <button type="button" onClick={exportCsv} disabled={exporting || loading} className="rounded-lg border border-cyan-700 px-4 py-2.5 text-sm font-semibold text-cyan-300 hover:bg-cyan-950 disabled:opacity-50">{exporting ? "Preparing CSV…" : "Export filtered CSV"}</button>
        </header>

        {summary && <section aria-label="Report summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[
            ["Processed payments", summary.successfully_processed_transactions, "Unique successful new transactions"],
            ["Net normalized amount", `$${summary.net_processed_amount}`, "Sales minus refunds and voids"],
            ["Supplementary updates", summary.ignored_updates + summary.linked_updates, "Ignored updates and historical linked updates; no new payments"],
            ["Conflicts / failures", summary.conflicts + summary.failed_rejected_requests, "Event conflicts and rejected records"],
            ["Deliveries", summary.recorded_delivery_attempts, "Includes recorded retries"],
          ].map(([label, value, note]) => <div key={label} className="rounded-xl border border-slate-800 bg-slate-900 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p><p className="mt-2 text-2xl font-semibold text-white">{value}</p><p className="mt-1 text-xs text-slate-500">{note}</p></div>)}
        </section>}

        {summary && <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 px-5 py-4" aria-label="FEED health">
          <div><p className="text-sm font-semibold">FEED health <span className={summary.feed_health === "warning" ? "text-amber-300" : "text-emerald-300"}>{summary.feed_health.replaceAll("_", " ")}</span></p><p className="mt-1 text-xs text-slate-400">Last processed: {summary.last_processed_at ?? "None yet"}</p></div>
          <p className="text-xs text-slate-400">{summary.recent_failure_count} failed deliveries in the last {Math.round(summary.failure_window_seconds / 3600)} hours · live status is not filter-limited</p>
        </section>}

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5" aria-label="Report filters">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Find records</h2><span className="text-xs text-slate-500">Tennessee time (America/Chicago)</span></div>
          <form onSubmit={apply} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="text-sm text-slate-300">From<input className={inputClass} type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} /></label>
            <label className="text-sm text-slate-300">To<input className={inputClass} type="date" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} /></label>
            <label className="text-sm text-slate-300">Location<select className={inputClass} value={draft.locationId} onChange={(e) => setDraft({ ...draft, locationId: e.target.value })}><option value="">All locations</option>{report?.filter_options.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
            <label className="text-sm text-slate-300">Request type<select className={inputClass} value={draft.requestType} onChange={(e) => setDraft({ ...draft, requestType: e.target.value })}><option value="">All requests</option><option value="N">New transaction</option><option value="U">Additional details</option></select></label>
            <label className="text-sm text-slate-300">Status<select className={inputClass} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}><option value="">All statuses</option>{["processed", "ignored", "duplicate", "conflict", "failed", "rejected", "unsupported", "terminal_unknown", "terminal_inactive", "location_inactive"].map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
            <label className="text-sm text-slate-300">TPN / terminal<input className={inputClass} value={draft.terminal} onChange={(e) => setDraft({ ...draft, terminal: e.target.value })} placeholder="Exact identifier" /></label>
            <label className="text-sm text-slate-300 sm:col-span-2">Transaction ID / event ID / TPN<input className={inputClass} value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} placeholder="Search provider references" /></label>
            <div className="flex gap-3 sm:col-span-2 xl:col-span-4"><button type="submit" className="rounded-lg bg-cyan-400 px-5 py-2 text-sm font-semibold text-slate-950">Apply filters</button><button type="button" onClick={clear} className="rounded-lg border border-slate-700 px-5 py-2 text-sm hover:bg-slate-800">Clear</button></div>
          </form>
        </section>

        {error && <p role="alert" className="rounded-lg border border-red-800 bg-red-950/50 p-4 text-red-200">{error}</p>}
        <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900" aria-label="FEED records">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-4"><div><h2 className="text-lg font-semibold">Webhook activity</h2><p className="text-xs text-slate-500">New payments, additional details, and delivery errors</p></div><p className="text-sm text-slate-400">{report?.meta.total ?? 0} records</p></div>
          {loading && <p role="status" className="px-5 py-8 text-slate-400">Loading records…</p>}
          {!loading && report?.data.length === 0 && <p className="px-5 py-10 text-center text-slate-400">No records match these filters.</p>}
          {!loading && report && report.data.length > 0 && <div className="overflow-x-auto"><table className="min-w-[980px] w-full text-left text-sm"><thead className="bg-slate-950/60 text-xs uppercase tracking-wide text-slate-400"><tr>{["Received (CT)", "Location", "Transaction ID", "Event", "Amount", "Status", "Reason", ""].map((head) => <th key={head} className="px-4 py-3 font-semibold">{head}</th>)}</tr></thead><tbody>{report.data.map((row) => <tr key={`${row.kind}-${row.id}`} className="border-t border-slate-800/80 hover:bg-slate-800/50"><td className="whitespace-nowrap px-4 py-3 text-slate-300">{row.received_at ?? "—"}</td><td className="px-4 py-3">{row.location_name ?? "Unresolved"}</td><td className="px-4 py-3 font-mono text-xs" title={row.provider_transaction_id ?? undefined}>{shortened(row.provider_transaction_id)}{row.provider_transaction_id && <button type="button" aria-label="Copy transaction ID" onClick={() => void navigator.clipboard.writeText(row.provider_transaction_id!)} className="ml-2 text-cyan-300 hover:underline">Copy</button>}</td><td className="px-4 py-3">{requestLabel(row)}</td><td className="px-4 py-3">{row.request_type === "U" ? "—" : row.amount === null ? "—" : `$${row.amount}`}</td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.status === "processed" || row.display_status === "Update Linked" ? "bg-emerald-950 text-emerald-300" : row.status === "conflict" || row.status === "failed" || row.status === "rejected" ? "bg-amber-950 text-amber-300" : "bg-slate-800 text-slate-300"}`}>{statusLabel(row)}</span></td><td className="max-w-60 px-4 py-3 text-xs text-slate-400">{row.comparison_reason ? human(row.comparison_reason) : row.error_code ? row.explanation ?? row.error_code : "—"}</td><td className="px-4 py-3"><Link className="font-semibold text-cyan-300 hover:underline" href={`/admin/transaction-reports/${row.kind}/${row.id}${context ? `?${context}` : ""}`}>View details</Link></td></tr>)}</tbody></table></div>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-5 py-4 text-sm"><p className="text-slate-400">Page {report?.meta.current_page ?? page} of {report?.meta.last_page ?? 1} · {report?.meta.total ?? 0} total</p><div className="flex gap-2"><button type="button" disabled={page <= 1 || loading} onClick={() => navigate(filters, page - 1)} className="rounded-lg border border-slate-700 px-4 py-2 disabled:opacity-40">Previous</button><button type="button" disabled={page >= (report?.meta.last_page ?? 1) || loading} onClick={() => navigate(filters, page + 1)} className="rounded-lg border border-slate-700 px-4 py-2 disabled:opacity-40">Next</button></div></div>
        </section>
        <p className="text-xs text-slate-500">Summary metrics follow the selected filters. Ignored U updates never create payments or add mattress units. If an update has no original new transaction, review its delivery history. Historical request bodies were not saved, so their sanitized JSON is unavailable.</p>
      </div>
    </main>
  );
}
