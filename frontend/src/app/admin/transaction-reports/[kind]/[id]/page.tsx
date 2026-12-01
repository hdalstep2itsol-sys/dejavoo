import { Suspense } from "react";
import { TransactionReportDetailPage } from "@/transaction-reports/TransactionReportDetailPage";

export default function Page() {
  return <Suspense fallback={<p className="p-8 text-slate-400">Loading record…</p>}><TransactionReportDetailPage /></Suspense>;
}
