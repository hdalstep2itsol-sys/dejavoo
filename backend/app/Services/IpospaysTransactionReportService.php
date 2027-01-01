<?php

namespace App\Services;

use App\Models\IpospaysFeedEvent;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class IpospaysTransactionReportService
{
    public function __construct(private readonly OperationsReportService $operations) {}

    /** @param array<string, mixed> $filters */
    public function query(array $filters): Builder
    {
        $events = DB::table('ipospays_feed_events as e')
            ->leftJoin('locations as l', 'l.id', '=', 'e.location_id')
            ->leftJoin('dejavoo_terminals as t', 't.id', '=', 'e.dejavoo_terminal_id')
            ->leftJoin('normalized_transactions as n', 'n.id', '=', 'e.normalized_transaction_id')
            ->selectRaw("'event' as kind, e.id as row_id, e.provider_event_id, e.provider_transaction_id, e.event_type, e.request_type, e.status, e.error_code, e.transaction_type, e.tpn, e.term_id, e.location_id, l.name as location_name, e.dejavoo_terminal_id as terminal_id, n.id as normalized_transaction_id, n.trailer_load_id, CASE WHEN e.request_type = 'U' THEN null ELSE COALESCE(n.business_amount, e.business_amount) END as amount, CASE WHEN e.request_type = 'U' THEN null ELSE n.unit_delta END as units, e.occurred_at, e.created_at as received_at, e.last_received_at, e.processed_at, e.delivery_count, null as request_id, null as processing_stage, null as http_status, (SELECT inspection.comparison_reason FROM ipospays_feed_attempts AS inspection WHERE inspection.feed_event_id = e.id ORDER BY inspection.created_at DESC, inspection.id DESC LIMIT 1) as comparison_reason")
            ->whereNotNull('e.provider_event_id');

        $attempts = DB::table('ipospays_feed_attempts as a')
            ->whereNull('a.feed_event_id')
            ->selectRaw("'attempt' as kind, a.id as row_id, a.provider_event_id, a.provider_transaction_id, null as event_type, a.request_type, CASE WHEN a.http_status >= 500 THEN 'failed' ELSE 'rejected' END as status, a.code as error_code, null as transaction_type, a.tpn, a.term_id, null as location_id, null as location_name, null as terminal_id, null as normalized_transaction_id, null as trailer_load_id, null as amount, null as units, null as occurred_at, a.created_at as received_at, a.created_at as last_received_at, null as processed_at, 1 as delivery_count, a.request_id, a.processing_stage, a.http_status, a.comparison_reason");

        if (! empty($filters['period']) && $filters['period'] !== 'custom') {
            [$start, $end] = $this->operations->bounds($filters);
            if ($start) {
                $events->where('e.created_at', '>=', $start);
                $attempts->where('a.created_at', '>=', $start);
            }
            if ($end) {
                $events->where('e.created_at', '<', $end);
                $attempts->where('a.created_at', '<', $end);
            }
        }
        if (! empty($filters['start_date'])) {
            $start = CarbonImmutable::parse($filters['start_date'], 'America/Chicago')->startOfDay()->utc();
            $events->where('e.created_at', '>=', $start);
            $attempts->where('a.created_at', '>=', $start);
        }
        if (! empty($filters['end_date'])) {
            $end = CarbonImmutable::parse($filters['end_date'], 'America/Chicago')->addDay()->startOfDay()->utc();
            $events->where('e.created_at', '<', $end);
            $attempts->where('a.created_at', '<', $end);
        }

        $rows = DB::query()->fromSub($events->unionAll($attempts), 'r');
        if (! empty($filters['location_id'])) {
            $rows->where('r.location_id', (int) $filters['location_id']);
        }
        if (! empty($filters['terminal'])) {
            $rows->where(fn (Builder $q) => $q->where('r.tpn', $filters['terminal'])->orWhere('r.term_id', $filters['terminal']));
        }
        if (! empty($filters['status'])) {
            $rows->where('r.status', $filters['status']);
        }
        if (! empty($filters['request_type'])) {
            $rows->where('r.request_type', $filters['request_type']);
        }
        if (! empty($filters['transaction_type'])) {
            $rows->where('r.transaction_type', $filters['transaction_type']);
        }
        if (! empty($filters['search'])) {
            $search = addcslashes($filters['search'], '%_\\');
            $rows->where(fn (Builder $q) => $q->where('r.provider_transaction_id', 'like', "%{$search}%")
                ->orWhere('r.provider_event_id', 'like', "%{$search}%")
                ->orWhere('r.tpn', 'like', "%{$search}%"));
        }
        if (! empty($filters['issues_only'])) {
            $rows->whereIn('r.status', ['failed', 'rejected', 'conflict', 'terminal_unknown', 'terminal_inactive', 'location_inactive'])
                ->where(fn (Builder $q) => $q->whereNull('r.event_type')->orWhere('r.event_type', 'Transaction'));
        }
        if (! empty($filters['issue_type'])) {
            match ($filters['issue_type']) {
                'terminal' => $rows->whereIn('r.status', ['terminal_unknown', 'terminal_inactive', 'location_inactive']),
                'authentication' => $rows->whereIn('r.error_code', ['basic_auth_missing', 'basic_auth_invalid', 'basic_auth_malformed', 'hmac_signature_missing', 'hmac_signature_invalid']),
                'conflict' => $rows->where('r.status', 'conflict'),
                'processing' => $rows->whereIn('r.status', ['failed', 'rejected'])
                    ->where(fn (Builder $q) => $q->whereNull('r.error_code')->orWhereNotIn('r.error_code', ['basic_auth_missing', 'basic_auth_invalid', 'basic_auth_malformed', 'hmac_signature_missing', 'hmac_signature_invalid'])),
            };
        }

        return $rows;
    }

    /** @param array<string, mixed> $filters */
    public function summary(array $filters): array
    {
        $row = DB::query()->fromSub($this->query($filters), 'filtered')
            ->selectRaw("COUNT(DISTINCT CASE WHEN kind = 'event' AND event_type = 'Transaction' THEN provider_transaction_id END) as total_transactions")
            ->selectRaw("COUNT(DISTINCT CASE WHEN kind = 'event' AND request_type = 'N' AND status = 'processed' THEN normalized_transaction_id END) as successfully_processed_transactions")
            ->selectRaw("SUM(CASE WHEN kind = 'event' AND request_type = 'U' AND status = 'duplicate' AND normalized_transaction_id IS NOT NULL THEN 1 ELSE 0 END) as linked_updates")
            ->selectRaw("SUM(CASE WHEN kind = 'event' AND request_type = 'U' AND status = 'ignored' THEN 1 ELSE 0 END) as ignored_updates")
            ->selectRaw("SUM(CASE WHEN status IN ('failed', 'rejected', 'terminal_unknown', 'terminal_inactive', 'location_inactive') THEN 1 ELSE 0 END) as failed_rejected_requests")
            ->selectRaw("SUM(CASE WHEN status = 'conflict' THEN 1 ELSE 0 END) as conflicts")
            ->selectRaw("SUM(CASE WHEN status = 'duplicate' THEN 1 ELSE 0 END) as duplicates")
            ->selectRaw('SUM(delivery_count) as recorded_delivery_attempts')
            ->first();

        $amounts = DB::query()->fromSub($this->query($filters), 'financial')
            ->where('kind', 'event')->where('request_type', 'N')->where('status', 'processed')
            ->whereNotNull('normalized_transaction_id')
            ->groupBy('normalized_transaction_id')
            ->selectRaw("MAX(CASE WHEN transaction_type = 'sale' THEN amount ELSE -amount END) as signed_amount");
        $netAmount = DB::query()->fromSub($amounts, 'unique_financial')->sum('signed_amount');

        // Operational health is global and current; report filters must not hide a live failure.
        $recentSeconds = max(60, (int) config('operations.feed_health.recent_failure_seconds', 86400));
        $recentFailures = DB::table('ipospays_feed_attempts')
            ->where('created_at', '>=', now()->subSeconds($recentSeconds))
            ->where('http_status', '>=', 400)
            ->count();
        $recentFailures += IpospaysFeedEvent::query()
            ->where('created_at', '>=', now()->subSeconds($recentSeconds))
            ->whereIn('status', ['failed', 'rejected', 'conflict', 'terminal_unknown', 'terminal_inactive', 'location_inactive'])
            ->whereRaw('NOT EXISTS (SELECT 1 FROM ipospays_feed_attempts AS attempt WHERE attempt.feed_event_id = ipospays_feed_events.id)')
            ->count();
        $lastProcessedAt = IpospaysFeedEvent::query()
            ->whereNotNull('normalized_transaction_id')
            ->whereNotNull('processed_at')
            ->max('processed_at');

        return [
            'total_transactions' => (int) $row->total_transactions,
            'successfully_processed_transactions' => (int) $row->successfully_processed_transactions,
            'linked_updates' => (int) $row->linked_updates,
            'ignored_updates' => (int) $row->ignored_updates,
            'failed_rejected_requests' => (int) $row->failed_rejected_requests,
            'conflicts' => (int) $row->conflicts,
            'duplicates' => (int) $row->duplicates,
            'net_processed_amount' => (string) ($netAmount ?? '0.00'),
            'recorded_delivery_attempts' => (int) $row->recorded_delivery_attempts,
            'last_processed_at' => $lastProcessedAt,
            'recent_failure_count' => $recentFailures,
            'failure_window_seconds' => $recentSeconds,
            'feed_health' => $recentFailures > 0 ? 'warning' : ($lastProcessedAt ? 'healthy' : 'awaiting_first_transaction'),
        ];
    }
}
