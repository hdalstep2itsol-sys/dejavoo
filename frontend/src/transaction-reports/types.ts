export type TransactionFilters = {
  period?: "week" | "month" | "year" | "specific_month" | "custom" | "all";
  month?: string;
  issuesOnly?: boolean;
  issueType?: "terminal" | "authentication" | "processing" | "conflict" | "";
  startDate: string;
  endDate: string;
  locationId: string;
  terminal: string;
  status: string;
  requestType: string;
  transactionType: string;
  search: string;
};

export type TransactionRow = {
  kind: "event" | "attempt";
  id: number;
  request_id: string | null;
  provider_event_id: string | null;
  provider_transaction_id: string | null;
  event_type: string | null;
  request_type: string | null;
  status: string;
  display_status: string;
  error_code: string | null;
  comparison_reason: string | null;
  explanation: string | null;
  transaction_type: string | null;
  tpn: string | null;
  term_id: string | null;
  location_id: number | null;
  location_name: string | null;
  terminal_id: number | null;
  normalized_transaction_id: number | null;
  trailer_load_id: number | null;
  amount: string | null;
  units: string | null;
  occurred_at: string | null;
  received_at: string | null;
  last_received_at: string | null;
  processed_at: string | null;
  delivery_count: number;
  processing_stage: string | null;
  http_status: number | null;
};

export type TransactionSummary = {
  total_transactions: number;
  successfully_processed_transactions: number;
  linked_updates: number;
  ignored_updates: number;
  failed_rejected_requests: number;
  conflicts: number;
  duplicates: number;
  net_processed_amount: string;
  recorded_delivery_attempts: number;
  last_processed_at: string | null;
  recent_failure_count: number;
  failure_window_seconds: number;
  feed_health: "healthy" | "warning" | "awaiting_first_transaction";
};

export type TransactionReportResponse = {
  data: TransactionRow[];
  summary: TransactionSummary;
  meta: { current_page: number; last_page: number; per_page: number; total: number };
  filter_options: { locations: { id: number; name: string }[] };
  timezone: string;
};

export type TransactionDetail = {
  data: TransactionRow;
  recorded_attempts: {
    request_id: string;
    processing_stage: string;
    code: string;
    http_status: number;
    received_at: string;
    payload_bytes: number | null;
    payload_sha256: string | null;
    sanitized_payload: Record<string, unknown> | null;
    comparison_reason: string | null;
    comparison_details: { field?: string; original?: string | null; incoming?: string | null } | null;
  }[];
  attempt_meta: { current_page: number; last_page: number; total: number };
  related_events: { kind: "event"; id: number; provider_event_id: string | null; request_type: string | null; status: string; received_at: string | null }[];
  related_original: { id: number; location_id: number; trailer_load_id: number; terminal_id: number | null; business_amount: string; transaction_type: string; unit_delta: string; occurred_at: string | null } | null;
  history_note: string;
};
