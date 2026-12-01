import { Suspense } from "react";
import { TransactionReportsPage } from "@/transaction-reports/TransactionReportsPage";

export default function Page() {
  return <Suspense fallback={<p className="p-8 text-slate-400">Loading transaction reports…</p>}><TransactionReportsPage /></Suspense>;
}
