import { Suspense } from "react";
import ReportsExperience from "@/reports/ReportsExperience";

export default function Page() {
  return <Suspense fallback={<main className="p-8">Loading reports…</main>}><ReportsExperience /></Suspense>;
}
