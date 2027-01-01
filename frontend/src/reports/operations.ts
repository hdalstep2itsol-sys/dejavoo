import { API_URL, ApiError, apiRequest } from "@/lib/api";

export type OperationsReportType = "transactions" | "loads" | "collection" | "adjustments" | "warehouse" | "forecast_performance";
export type ReportPeriod = "week" | "month" | "year" | "specific_month" | "custom" | "all";

export interface OperationsFilters {
  reportType: OperationsReportType;
  period: ReportPeriod;
  month: string;
  startDate: string;
  endDate: string;
  locationId: string;
  groupBy: "day" | "week" | "month";
  search?: string;
}

export interface OperationsReportResponse {
  data: string[][];
  ids: number[];
  headers: string[];
  meta: { current_page: number; last_page: number; total: number };
  filter_options: { locations: Array<{ id: number; name: string }> };
  timezone: string;
  transaction_summary: null | {
    total_transactions: number;
    mattress_units: string;
    locations_with_activity: number;
    by_location: Array<{ location_id: number; location_name: string; transactions: number; mattress_units: string; warehouse_confirmed_count: number | null }>;
    trend: Array<{ period: string; transactions: number; mattress_units: string }>;
    trend_group_by: "day" | "week" | "month";
  };
}

export function operationsQuery(filters: OperationsFilters, page?: number, selectedIds?: number[]): string {
  const params = new URLSearchParams({ report_type: filters.reportType, period: filters.period });
  if (filters.period === "specific_month") params.set("month", filters.month);
  if (filters.period === "custom") { params.set("start_date", filters.startDate); params.set("end_date", filters.endDate); }
  if (filters.locationId) params.set("location_id", filters.locationId);
  if (filters.reportType === "transactions" && filters.search) params.set("search", filters.search);
  if (filters.reportType === "collection") params.set("group_by", filters.groupBy);
  if (page) params.set("page", String(page));
  if (selectedIds?.length) {
    params.set("scope", "selected");
    selectedIds.forEach((id) => params.append("selected_ids[]", String(id)));
  }
  return params.toString();
}

export function getOperationsReport(filters: OperationsFilters, page: number): Promise<OperationsReportResponse> {
  return apiRequest(`/api/admin/operations-reports?${operationsQuery(filters, page)}`);
}

export async function downloadOperationsReport(filters: OperationsFilters, format: "csv" | "xlsx", selectedIds?: number[]): Promise<void> {
  const response = await fetch(`${API_URL}/api/admin/operations-reports/export/${format}?${operationsQuery(filters, undefined, selectedIds)}`, {
    credentials: "include", cache: "no-store", headers: { Accept: format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { message?: string };
    throw new ApiError(response.status, payload.message ?? "Unable to download the Excel report.");
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename\*?=(?:UTF-8''|\")?([^\";]+)/i);
  const filename = match ? decodeURIComponent(match[1]) : `springback-${filters.reportType}.${format}`;
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove();
  URL.revokeObjectURL(url);
}
