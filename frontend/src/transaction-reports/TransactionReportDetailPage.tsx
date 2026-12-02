"use client";

import Link from "next/link";
import { ArrowLeft, Copy, FileJson2 } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { requestErrorMessage } from "@/locations/errors";
import { LoadingSpinner } from "@/design/LoadingSpinner";
import { getTransactionDetail } from "./api";
import type { TransactionDetail } from "./types";
import "@/design/phase-four.css";

function Field({ label, value }: { label: string; value: string | number | null | undefined }) {
  return <div className="min-w-0"><dt className="text-xs font-semibold uppercase tracking-wide text-[#6B756F]">{label}</dt><dd className="mt-1 break-all text-sm font-medium text-[#202923]">{value === null || value === undefined || value === "" ? "—" : value}</dd></div>;
}

function human(value: string | null): string {
  return value ? value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()) : "—";
}

export function TransactionReportDetailPage() {
  const params = useParams<{ kind: string; id: string }>();
  const searchParams = useSearchParams();
  const backQuery = searchParams.toString();
  const backHref = `/admin/transaction-reports${backQuery ? `?${backQuery}` : ""}`;
  const kind = params.kind === "event" || params.kind === "attempt" ? params.kind : null;
  const id = Number(params.id);
  const [attemptPage, setAttemptPage] = useState(1);
  const [detail, setDetail] = useState<TransactionDetail | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!kind || !Number.isInteger(id) || id < 1) return;
    let cancelled = false;
    void getTransactionDetail(kind, id, attemptPage).then((result) => {
      if (!cancelled) { setDetail(result); setError(""); }
    }).catch((caught) => {
      if (!cancelled) setError(requestErrorMessage(caught));
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [kind, id, attemptPage]);

  if (!kind || !Number.isInteger(id) || id < 1) return <main className="phase-four min-h-screen p-8">Invalid report record.</main>;
  const row = detail?.data;
  const selected = detail?.recorded_attempts.find((item) => item.request_id === selectedRequest) ?? detail?.recorded_attempts[0];
  const sanitized = selected?.sanitized_payload;
  const comparison = selected?.comparison_details;

  async function copySanitized() {
    if (!sanitized) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(sanitized, null, 2));
      setCopied(true);
    } catch { setError("Unable to copy sanitized JSON from this browser."); }
  }

  return <main className="phase-four min-h-screen px-5 py-8 sm:px-8 lg:px-10"><div className="mx-auto max-w-6xl space-y-5">
    <Link href={backHref} className="inline-flex items-center gap-2 text-sm font-semibold text-[#356B45] hover:underline"><ArrowLeft className="size-4" /> Back to Transaction Reports</Link>
    <header className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#356B45]">Webhook record / {kind === "event" ? "FEED event" : "delivery attempt"}</p>
      <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">{row?.display_status === "Update Linked" ? "Additional Details Linked" : row ? human(row.display_status) : "Transaction Details"}</h1>
      <p className="mt-2 text-sm text-[#6B756F]">{row?.explanation ?? (row?.request_type === "U" ? "Supplementary update: no new payment or mattress units were created." : row?.event_type === "Settlement" ? "Settlement notification: this is not a logistics transaction." : "Review the payment and webhook record below.")}</p>
      {row && <dl className="mt-5 grid gap-4 border-t border-slate-800 pt-5 sm:grid-cols-2 lg:grid-cols-4"><Field label="Location" value={row.location_name ?? (detail?.related_original ? `Location #${detail.related_original.location_id}` : null)} /><Field label="Request" value={row.request_type === "N" ? "New transaction" : row.request_type === "U" ? "Additional details" : row.event_type} /><Field label="Amount" value={row.request_type === "U" ? "Not a new payment" : row.amount === null ? null : `$${row.amount}`} /><Field label="Received (CT)" value={row.received_at} /></dl>}
    </header>

    {loading && <LoadingSpinner label="Loading record details" />}
    {error && <p role="alert" className="rounded-lg border border-red-800 bg-red-950/50 p-4 text-red-200">{error}</p>}
    {row && <>
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="text-lg font-semibold">Payment information</h2><dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Field label="Provider transaction ID" value={row.provider_transaction_id} /><Field label="Transaction type" value={human(row.transaction_type)} /><Field label="Original payment amount" value={detail?.related_original?.business_amount === undefined ? null : `$${detail.related_original.business_amount}`} /><Field label="Original payment time (CT)" value={detail?.related_original?.occurred_at} /><Field label="Normalized transaction" value={detail?.related_original?.id} /><Field label="Trailer / load" value={detail?.related_original?.trailer_load_id} /><Field label="Mattress-equivalent units" value={detail?.related_original?.unit_delta} /><Field label="TPN" value={row.tpn} /><Field label="Terminal ID" value={row.term_id ?? detail?.related_original?.terminal_id} /></dl>{!detail?.related_original && <p className="mt-4 text-sm text-amber-300">{row.error_code === "supplementary_update_original_missing" ? "Original N transaction not found. This update created no payment or mattress units; review whether the N delivery was received." : "No normalized payment is linked to this record."}</p>}</section>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="text-lg font-semibold">Webhook information</h2><dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Field label="FEED event ID" value={row.provider_event_id} /><Field label="Request ID" value={row.request_id} /><Field label="Request type" value={row.request_type} /><Field label="Received (CT)" value={row.received_at} /><Field label="Last received (CT)" value={row.last_received_at} /><Field label="Delivery count" value={row.delivery_count} /><Field label="HTTP status" value={row.http_status} /><Field label="Processing stage" value={row.processing_stage} /><Field label="Event status" value={human(row.status)} /></dl></section>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="text-lg font-semibold">Validation &amp; errors</h2><p className="mt-3 text-sm text-slate-300">{row.explanation ?? "No processing error recorded."}</p>{row.error_code && <p className="mt-2 font-mono text-xs text-slate-500">{row.error_code}</p>}{selected?.comparison_reason && <div className="mt-4 rounded-lg border border-amber-900 bg-amber-950/30 p-4 text-sm"><p className="font-semibold text-amber-200">Failed comparison: {human(selected.comparison_reason)}</p>{comparison && <dl className="mt-3 grid gap-3 sm:grid-cols-3"><Field label="Field" value={comparison.field} /><Field label="Original" value={comparison.original} /><Field label="Incoming" value={comparison.incoming} /></dl>}</div>}{!selected?.comparison_reason && row.error_code === "update_transaction_conflict" && <p className="mt-3 text-sm text-slate-400">The exact comparison was not captured for this historical delivery. The stored event and related original are shown without reprocessing.</p>}</section>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-lg font-semibold"><FileJson2 className="size-5 text-[#356B45]" /> Sanitized Webhook JSON</h2><p className="mt-1 text-xs text-slate-400">Authenticated deliveries only. Unknown and sensitive values are redacted.</p></div><button type="button" disabled={!sanitized} onClick={() => void copySanitized()} className="phase-four-secondary"><Copy className="size-4" />{copied ? "Copied" : "Copy sanitized JSON"}</button></div>{selected && <div className="mt-4 grid gap-3 text-xs text-slate-400 sm:grid-cols-2"><p>Payload length: {selected.payload_bytes ?? "Unavailable"} bytes</p><p className="break-all">SHA-256: {selected.payload_sha256 ?? "Unavailable"}</p></div>}{sanitized ? <pre className="mt-4 max-h-[28rem] overflow-auto rounded-lg border border-[#DDE5DF] bg-[#F8FAF8] p-4 text-xs leading-relaxed text-[#202923]">{JSON.stringify(sanitized, null, 2)}</pre> : <p className="mt-4 rounded-lg bg-[#F8FAF8] p-4 text-sm text-[#6B756F]">Full request details were not recorded at the time of delivery.</p>}</section>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="text-lg font-semibold">Delivery history</h2><p className="mt-1 text-xs text-slate-400">{detail?.attempt_meta.total ?? 0} individually recorded attempts. Older aggregate delivery counts may lack timestamps.</p>{detail?.recorded_attempts.length ? <div className="mt-4 space-y-2">{detail.recorded_attempts.map((attempt) => <button type="button" key={attempt.request_id} onClick={() => { setSelectedRequest(attempt.request_id); setCopied(false); }} className={`w-full rounded-lg border p-3 text-left text-sm ${selected?.request_id === attempt.request_id ? "border-cyan-600 bg-cyan-950/30" : "border-slate-800 bg-slate-950"}`}><span className="font-semibold">{attempt.received_at}</span><span className="ml-3 text-slate-400">HTTP {attempt.http_status} · {human(attempt.code)} · {human(attempt.processing_stage)}</span><span className="mt-1 block break-all font-mono text-xs text-slate-500">{attempt.request_id}</span></button>)}</div> : <p className="mt-4 text-sm text-slate-400">No individual delivery attempts were recorded.</p>}{detail && detail.attempt_meta.last_page > 1 && <div className="mt-4 flex items-center justify-between text-sm"><button type="button" disabled={attemptPage <= 1} onClick={() => { setLoading(true); setAttemptPage(attemptPage - 1); setSelectedRequest(null); }} className="rounded border border-slate-700 px-3 py-2 disabled:opacity-40">Previous</button><span>Page {detail.attempt_meta.current_page} of {detail.attempt_meta.last_page}</span><button type="button" disabled={attemptPage >= detail.attempt_meta.last_page} onClick={() => { setLoading(true); setAttemptPage(attemptPage + 1); setSelectedRequest(null); }} className="rounded border border-slate-700 px-3 py-2 disabled:opacity-40">Next</button></div>}<p className="mt-4 text-xs text-slate-500">{detail?.history_note}</p></section>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="text-lg font-semibold">Related FEED events</h2>{detail?.related_events.length ? <ul className="mt-3 divide-y divide-slate-800">{detail.related_events.map((event) => <li key={event.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span>{event.request_type === "N" ? "New transaction" : event.request_type === "U" ? "Additional details" : "FEED event"} · {human(event.status)} · {event.received_at}</span><Link className="font-semibold text-cyan-300 hover:underline" href={`/admin/transaction-reports/event/${event.id}${backQuery ? `?${backQuery}` : ""}`}>View event</Link></li>)}</ul> : <p className="mt-3 text-sm text-slate-400">No other event with this provider transaction ID is recorded.</p>}</section>
    </>}
  </div></main>;
}
