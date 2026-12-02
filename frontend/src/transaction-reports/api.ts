import { API_URL, ApiError, apiRequest } from "@/lib/api";
import type { TransactionDetail, TransactionFilters, TransactionReportResponse } from "./types";

export function queryString(filters: TransactionFilters, page?: number): string {
  const params = new URLSearchParams();
  if (filters.period) params.set("period", filters.period);
  if (filters.month) params.set("month", filters.month);
  if (filters.issuesOnly) params.set("issues_only", "1");
  if (filters.issueType) params.set("issue_type", filters.issueType);
  if (filters.startDate) params.set("start_date", filters.startDate);
  if (filters.endDate) params.set("end_date", filters.endDate);
  if (filters.locationId) params.set("location_id", filters.locationId);
  if (filters.terminal) params.set("terminal", filters.terminal);
  if (filters.status) params.set("status", filters.status);
  if (filters.requestType) params.set("request_type", filters.requestType);
  if (filters.transactionType) params.set("transaction_type", filters.transactionType);
  if (filters.search) params.set("search", filters.search);
  if (page) params.set("page", String(page));
  return params.toString();
}

export function getTransactionReport(filters: TransactionFilters, page: number): Promise<TransactionReportResponse> {
  return apiRequest(`/api/admin/transaction-reports?${queryString(filters, page)}`);
}

export function getTransactionDetail(kind: "event" | "attempt", id: number, attemptPage = 1): Promise<TransactionDetail> {
  return apiRequest(`/api/admin/transaction-reports/${kind}/${id}?attempt_page=${attemptPage}`);
}

export async function downloadTransactionReport(filters: TransactionFilters, format: "csv" | "xlsx" = "csv"): Promise<void> {
  const response = await fetch(`${API_URL}/api/admin/transaction-reports/export/${format}?${queryString(filters)}`, {
    credentials: "include",
    cache: "no-store",
    headers: { Accept: format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { message?: string };
    throw new ApiError(response.status, payload.message ?? "Unable to export transaction reports.");
  }
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = format === "csv" ? "transaction-reports.csv" : "springback-transactions.xlsx";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
