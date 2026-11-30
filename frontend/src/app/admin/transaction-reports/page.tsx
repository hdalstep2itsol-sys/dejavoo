"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { requestErrorMessage } from "@/locations/errors";
import { downloadTransactionReport, getTransactionDetail, getTransactionReport } from "@/transaction-reports/api";
import type { TransactionDetail, TransactionFilters, TransactionReportResponse, TransactionRow } from "@/transaction-reports/types";

const emptyFilters: TransactionFilters = {
  startDate: "", endDate: "", locationId: "", terminal: "", status: "", transactionType: "", search: "",
};

const fields: { label: string; key: keyof TransactionRow }[] = [
  { label: "Location", key: "location_name" }, { label: "TPN", key: "tpn" },
  { label: "Terminal ID", key: "term_id" }, { label: "Transaction ID", key: "provider_transaction_id" },
  { label: "FEED event ID", key: "provider_event_id" }, { label: "Transaction time", key: "occurred_at" },
  { label: "Received", key: "received_at" }, { label: "Amount", key: "amount" },
  { label: "Type", key: "transaction_type" }, { label: "Units", key: "units" },
  { label: "Load ID", key: "trailer_load_id" }, { label: "Request", key: "request_type" },
  { label: "Status", key: "status" }, { label: "Error code", key: "error_code" },
  { label: "Explanation", key: "explanation" }, { label: "Deliveries", key: "delivery_count" },
];

function show(value: unknown): string {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

export default function TransactionReportsPage() {
  const [draft, setDraft] = useState<TransactionFilters>(emptyFilters);
  const [filters, setFilters] = useState<TransactionFilters>(emptyFilters);
  const [page, setPage] = useState(1);
  const [report, setReport] = useState<TransactionReportResponse | null>(null);
  const [detail, setDetail] = useState<TransactionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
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

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setPage(1);
    setFilters({ ...draft });
  }

  function resetFilters() {
    setLoading(true);
    setDraft(emptyFilters);
    setFilters(emptyFilters);
    setPage(1);
  }

  async function openDetail(row: TransactionRow) {
    setDetailLoading(true);
    setError("");
    try { setDetail(await getTransactionDetail(row.kind, row.id)); }
    catch (caught) { setError(requestErrorMessage(caught)); }
    finally { setDetailLoading(false); }
  }

  async function exportCsv() {
    setExporting(true);
    setError("");
    try { await downloadTransactionReport(filters); }
    catch (caught) { setError(requestErrorMessage(caught)); }
    finally { setExporting(false); }
  }

  const summary = report?.summary;
  return (
    <main className="min-h-screen px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1500px] space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold">Transaction Reports</h1>
            <p className="mt-2 text-slate-400">Dejavoo transaction events and safely recorded FEED delivery errors.</p>
          </div>
          <button type="button" onClick={exportCsv} disabled={exporting || loading} className="rounded-lg bg-cyan-400 px-4 py-2.5 font-semibold text-slate-950 disabled:opacity-60">{exporting ? "Exporting…" : "Export filtered CSV"}</button>
        </header>

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5" aria-label="Report filters">
          <form onSubmit={applyFilters} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="text-sm text-slate-300">Start date<input type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5" /></label>
            <label className="text-sm text-slate-300">End date<input type="date" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5" /></label>
            <label className="text-sm text-slate-300">Location<select value={draft.locationId} onChange={(e) => setDraft({ ...draft, locationId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5"><option value="">All locations</option>{report?.filter_options.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
            <label className="text-sm text-slate-300">TPN / terminal ID<input value={draft.terminal} onChange={(e) => setDraft({ ...draft, terminal: e.target.value })} placeholder="Exact identifier" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5" /></label>
            <label className="text-sm text-slate-300">Status<select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5"><option value="">All statuses</option>{["processed", "duplicate", "failed", "rejected", "conflict", "unsupported", "terminal_unknown", "terminal_inactive", "location_inactive", "authenticated", "pending_provider_mapping"].map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
            <label className="text-sm text-slate-300">Transaction type<select value={draft.transactionType} onChange={(e) => setDraft({ ...draft, transactionType: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5"><option value="">All types</option><option value="sale">Sale</option><option value="refund">Refund</option><option value="void">Void</option></select></label>
            <label className="text-sm text-slate-300 sm:col-span-2">Search transaction ID, event ID or TPN<input value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5" /></label>
            <div className="flex gap-3 sm:col-span-2 xl:col-span-4"><button type="submit" className="rounded-lg bg-cyan-400 px-5 py-2 font-semibold text-slate-950">Apply filters</button><button type="button" onClick={resetFilters} className="rounded-lg border border-slate-700 px-5 py-2">Clear</button></div>
          </form>
          <p className="mt-3 text-xs text-slate-500">Date filters and displayed times use Tennessee time (America/Chicago). Summary uses the selected date range and all other filters.</p>
        </section>

        {error && <p role="alert" className="rounded-lg border border-red-800 bg-red-950/50 p-4 text-red-200">{error}</p>}
        {loading && <p role="status" className="text-slate-400">Loading transaction report…</p>}

        {summary && <section aria-label="Transaction summary" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Unique provider transaction IDs", summary.total_transactions],
              ["Normalized transactions", summary.successfully_processed_transactions],
              ["Failed / rejected records", summary.failed_rejected_requests],
              ["Conflicts / duplicates", `${summary.conflicts} / ${summary.duplicates}`],
              ["Net processed amount", `$${summary.net_processed_amount}`],
              ["Recorded HTTP deliveries", summary.recorded_delivery_attempts],
            ].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-800 bg-slate-900 p-4"><p className="text-sm text-slate-400">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></div>)}
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="font-semibold">FEED health <span className={summary.feed_health === "warning" ? "text-amber-300" : "text-emerald-300"}>{summary.feed_health.replaceAll("_", " ")}</span></h2>
            <p className="mt-2 text-sm text-slate-300">Last successful transaction: {summary.last_processed_at ?? "Not yet processed"} · Recent failures: {summary.recent_failure_count} in the last {Math.round(summary.failure_window_seconds / 3600)} hours (global, not filtered)</p>
          </div>
          <p className="text-xs text-slate-500">Transaction IDs count distinct provider IDs; normalized transactions count distinct successful financial rows. Event rows are not duplicated by linked HTTP attempts. Delivery counts include recorded retries. Earlier pre-event failures cannot be recovered.</p>
        </section>}

        <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5" aria-label="Transaction and FEED event records">
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Events and unlinked attempts</h2><p className="text-sm text-slate-400">{report?.meta.total ?? 0} records · newest first</p></div>
          <div className="mt-4 overflow-x-auto"><table className="min-w-[1500px] w-full text-left text-sm"><thead className="border-b border-slate-700 text-slate-400"><tr><th className="p-2">Kind</th>{fields.map((field) => <th key={field.key} className="p-2">{field.label}</th>)}<th className="p-2">Details</th></tr></thead><tbody>{report?.data.map((row) => <tr key={`${row.kind}-${row.id}`} className="border-b border-slate-800 align-top"><td className="p-2">{row.kind}</td>{fields.map((field) => <td key={field.key} className="max-w-60 break-all p-2">{show(row[field.key])}</td>)}<td className="p-2"><button type="button" onClick={() => openDetail(row)} className="font-semibold text-cyan-300 hover:underline">View</button></td></tr>)}</tbody></table></div>
          {!loading && report?.data.length === 0 && <p className="py-8 text-center text-slate-400">No records match these filters.</p>}
          <div className="mt-4 flex items-center justify-between text-sm"><button type="button" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage(page - 1); }} className="rounded-lg border border-slate-700 px-4 py-2 disabled:opacity-40">Previous</button><span>Page {page} of {report?.meta.last_page ?? 1}</span><button type="button" disabled={page >= (report?.meta.last_page ?? 1) || loading} onClick={() => { setLoading(true); setPage(page + 1); }} className="rounded-lg border border-slate-700 px-4 py-2 disabled:opacity-40">Next</button></div>
        </section>

        {detailLoading && <p role="status" className="text-slate-400">Loading record details…</p>}
        {detail && <section aria-label="Record details" className="rounded-xl border border-cyan-800 bg-slate-900 p-5"><div className="flex justify-between gap-4"><h2 className="text-xl font-semibold">{detail.data.kind === "event" ? "FEED event" : "HTTP delivery attempt"} details</h2><button type="button" onClick={() => setDetail(null)} className="text-cyan-300">Close</button></div><dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Object.entries(detail.data).map(([key, value]) => <div key={key} className="min-w-0"><dt className="text-xs uppercase text-slate-500">{key.replaceAll("_", " ")}</dt><dd className="break-all text-sm">{show(value)}</dd></div>)}</dl><h3 className="mt-6 font-semibold">Recorded delivery history</h3>{detail.recorded_attempts.length ? <ul className="mt-2 space-y-2 text-sm">{detail.recorded_attempts.map((attempt) => <li key={attempt.request_id} className="rounded border border-slate-800 p-2">{attempt.received_at} · HTTP {attempt.http_status} · {attempt.processing_stage} · {attempt.code} · {attempt.request_id}</li>)}</ul> : <p className="mt-2 text-sm text-slate-400">No individual delivery attempts are recorded for this event.</p>}<p className="mt-3 text-xs text-slate-500">{detail.history_note}</p></section>}
      </div>
    </main>
  );
}
