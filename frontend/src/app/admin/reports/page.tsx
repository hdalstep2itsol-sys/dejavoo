import { Suspense } from "react";
import ReportsExperience from "@/reports/ReportsExperience";
import { LoadingSpinner } from "@/design/LoadingSpinner";

export default function Page() {
  return <Suspense fallback={<main className="p-8"><LoadingSpinner label="Loading reports" /></main>}><ReportsExperience /></Suspense>;
}
