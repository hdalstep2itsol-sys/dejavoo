<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\IpospaysFeedAttempt;
use App\Models\IpospaysFeedEvent;
use App\Models\Location;
use App\Models\NormalizedTransaction;
use App\Services\IpospaysTransactionReportService;
use App\Services\OperationsReportService;
use App\Services\ReportXlsxExporter;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

class TransactionReportController extends Controller
{
    public function __construct(private readonly IpospaysTransactionReportService $reports) {}

    public function index(Request $request): JsonResponse
    {
        $filters = $this->filters($request);
        $page = $this->reports->query($filters)
            ->orderByDesc('r.received_at')->orderByDesc('r.row_id')->paginate(20);
        $summary = $this->reports->summary($filters);
        $summary['last_processed_at'] = $this->tennesseeTime($summary['last_processed_at']);

        return response()->json([
            'data' => array_map($this->present(...), $page->items()),
            'summary' => $summary,
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
            'filter_options' => [
                'locations' => Location::query()->orderBy('name')->get(['id', 'name']),
            ],
            'timezone' => 'America/Chicago',
        ]);
    }

    public function show(Request $request, string $kind, int $id): JsonResponse
    {
        $request->validate(['attempt_page' => ['nullable', 'integer', 'min:1']]);
        abort_unless(in_array($kind, ['event', 'attempt'], true), 404);
        $row = $this->reports->query([])
            ->where('r.kind', $kind)->where('r.row_id', $id)->first();
        abort_if($row === null, 404);

        $attempts = IpospaysFeedAttempt::query()
            ->when($kind === 'event', fn ($query) => $query->where('feed_event_id', $id))
            ->when($kind === 'attempt', fn ($query) => $query->whereKey($id))
            ->orderByDesc('created_at')->orderByDesc('id')
            ->paginate(20, ['*'], 'attempt_page');

        $related = $row->provider_transaction_id === null ? collect() : IpospaysFeedEvent::query()
            ->where('provider_transaction_id', $row->provider_transaction_id)
            ->whereKeyNot($kind === 'event' ? $id : 0)
            ->orderByDesc('created_at')->limit(50)
            ->get(['id', 'provider_event_id', 'request_type', 'status', 'created_at'])
            ->map(fn (IpospaysFeedEvent $event) => [
                'kind' => 'event', 'id' => $event->id,
                'provider_event_id' => $event->provider_event_id,
                'request_type' => $event->request_type,
                'status' => $event->status->value,
                'received_at' => $this->tennesseeTime($event->created_at),
            ]);

        $original = $row->provider_transaction_id === null ? null : NormalizedTransaction::query()
            ->where('source', 'ipospays_feed')
            ->where('external_transaction_id', $row->provider_transaction_id)
            ->first(['id', 'location_id', 'trailer_load_id', 'dejavoo_terminal_id', 'business_amount', 'transaction_type', 'unit_delta', 'occurred_at']);

        return response()->json([
            'data' => $this->present($row),
            'recorded_attempts' => $attempts->getCollection()->map(fn (IpospaysFeedAttempt $attempt) => [
                'request_id' => $attempt->request_id,
                'processing_stage' => $attempt->processing_stage,
                'code' => $attempt->code,
                'http_status' => $attempt->http_status,
                'received_at' => $this->tennesseeTime($attempt->created_at),
                'payload_bytes' => $attempt->payload_bytes,
                'payload_sha256' => $attempt->payload_sha256,
                'sanitized_payload' => $attempt->sanitized_payload === null ? null : json_decode($attempt->sanitized_payload, true),
                'comparison_reason' => $attempt->comparison_reason,
                'comparison_details' => $attempt->comparison_details,
            ])->all(),
            'attempt_meta' => [
                'current_page' => $attempts->currentPage(),
                'last_page' => $attempts->lastPage(),
                'total' => $attempts->total(),
            ],
            'related_events' => $related->all(),
            'related_original' => $original === null ? null : [
                'id' => $original->id,
                'location_id' => $original->location_id,
                'trailer_load_id' => $original->trailer_load_id,
                'terminal_id' => $original->dejavoo_terminal_id,
                'business_amount' => $original->business_amount,
                'transaction_type' => $original->transaction_type->value,
                'unit_delta' => $original->unit_delta,
                'occurred_at' => $this->tennesseeTime($original->occurred_at->toDateTimeString()),
            ],
            'history_note' => 'Full request details were not recorded at the time of delivery for older attempts. Delivery counts may include older retries without individual timestamps.',
        ]);
    }

    public function csv(Request $request): StreamedResponse
    {
        $filters = $this->filters($request);

        return response()->streamDownload(function () use ($filters): void {
            $output = fopen('php://output', 'w');
            fputcsv($output, ['Record kind', 'Location', 'TPN', 'Terminal ID', 'Provider transaction ID', 'FEED event ID', 'Transaction time (America/Chicago)', 'Received (America/Chicago)', 'Submitted amount (USD)', 'Transaction type', 'Units', 'Load ID', 'Request type', 'Status', 'Error code', 'Comparison reason', 'Explanation', 'Delivery count']);
            foreach ($this->reports->query($filters)->orderByDesc('r.received_at')->orderByDesc('r.row_id')->cursor() as $row) {
                $item = $this->present($row);
                fputcsv($output, array_map($this->csvCell(...), [
                    $item['kind'], $item['location_name'], $item['tpn'], $item['term_id'],
                    $item['provider_transaction_id'], $item['provider_event_id'], $item['occurred_at'],
                    $item['received_at'], $item['amount'], $item['transaction_type'], $item['units'],
                    $item['trailer_load_id'], $item['request_type'], $item['display_status'], $item['error_code'],
                    $item['comparison_reason'], $item['explanation'], $item['delivery_count'],
                ]));
            }
            fclose($output);
        }, 'transaction-reports.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function xlsx(Request $request, OperationsReportService $operations, ReportXlsxExporter $exporter): BinaryFileResponse
    {
        $filters = $this->filters($request);
        $matchedIds = $this->reports->query($filters)
            ->where('r.request_type', 'N')
            ->where('r.status', 'processed')
            ->whereNotNull('r.normalized_transaction_id')
            ->select('r.normalized_transaction_id')->distinct();
        $rows = (function () use ($matchedIds, $operations) {
            $query = DB::table('normalized_transactions as n')
                ->join('locations as l', 'l.id', '=', 'n.location_id')
                ->leftJoin('dejavoo_terminals as t', 't.id', '=', 'n.dejavoo_terminal_id')
                ->whereIn('n.id', $matchedIds)
                ->select('n.id', 'n.occurred_at', 'l.name as location_name', 'n.external_transaction_id', 'n.transaction_type', 'n.business_amount', 'n.unit_delta', 't.tpn', 't.term_id', 'n.trailer_load_id')
                ->orderBy('n.id');
            foreach ($query->cursor() as $record) {
                yield $operations->row('transactions', $record);
            }
        })();
        $locationLabel = empty($filters['location_id']) ? 'All locations' : Location::query()->findOrFail($filters['location_id'])->name;
        $path = $exporter->write('Spring Back Transactions', OperationsReportService::HEADERS['transactions'], $rows, [
            'FEED received: '.($filters['start_date'] ?? 'All time').' to '.($filters['end_date'] ?? 'All time').' (America/Chicago)',
            'Location: '.$locationLabel,
            'Source: unique normalized transactions matching the selected FEED filters',
        ]);

        return response()->download($path, 'springback-transactions-'.now()->format('Y-m-d').'.xlsx', [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ])->deleteFileAfterSend(true);
    }

    /** @return array<string, mixed> */
    private function filters(Request $request): array
    {
        return $request->validate([
            'start_date' => ['nullable', 'date_format:Y-m-d'],
            'end_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:start_date'],
            'period' => ['nullable', Rule::in(['week', 'month', 'year', 'specific_month', 'custom', 'all'])],
            'month' => ['required_if:period,specific_month', 'nullable', 'date_format:Y-m'],
            'location_id' => ['nullable', 'integer', 'exists:locations,id'],
            'terminal' => ['nullable', 'string', 'max:64'],
            'status' => ['nullable', Rule::in(['processed', 'duplicate', 'ignored', 'failed', 'rejected', 'conflict', 'unsupported', 'terminal_unknown', 'terminal_inactive', 'location_inactive', 'authenticated', 'pending_provider_mapping'])],
            'request_type' => ['nullable', Rule::in(['N', 'U'])],
            'transaction_type' => ['nullable', Rule::in(['sale', 'refund', 'void'])],
            'search' => ['nullable', 'string', 'max:191'],
            'issues_only' => ['nullable', 'boolean'],
            'issue_type' => ['nullable', Rule::in(['terminal', 'authentication', 'processing', 'conflict'])],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);
    }

    /** @return array<string, mixed> */
    private function present(object $row): array
    {
        return [
            'kind' => $row->kind,
            'id' => $row->row_id,
            'request_id' => $row->request_id,
            'provider_event_id' => $row->provider_event_id,
            'provider_transaction_id' => $row->provider_transaction_id,
            'event_type' => $row->event_type,
            'request_type' => $row->request_type,
            'status' => $row->status,
            'display_status' => $row->status === 'ignored'
                ? 'Ignored — supplementary update not required'
                : ($row->request_type === 'U' && $row->status === 'duplicate' && $row->normalized_transaction_id !== null
                    ? 'Update Linked' : $row->status),
            'error_code' => $row->error_code,
            'comparison_reason' => $row->comparison_reason,
            'explanation' => $this->explanation($row->error_code),
            'transaction_type' => $row->transaction_type,
            'tpn' => $row->tpn,
            'term_id' => $row->term_id,
            'location_id' => $row->location_id,
            'location_name' => $row->location_name,
            'terminal_id' => $row->terminal_id,
            'normalized_transaction_id' => $row->normalized_transaction_id,
            'trailer_load_id' => $row->trailer_load_id,
            'amount' => $row->amount,
            'units' => $row->units,
            'occurred_at' => $this->tennesseeTime($row->occurred_at),
            'received_at' => $this->tennesseeTime($row->received_at),
            'last_received_at' => $this->tennesseeTime($row->last_received_at),
            'processed_at' => $this->tennesseeTime($row->processed_at),
            'delivery_count' => (int) $row->delivery_count,
            'processing_stage' => $row->processing_stage,
            'http_status' => $row->http_status,
        ];
    }

    private function tennesseeTime(?string $value): ?string
    {
        return $value === null ? null : CarbonImmutable::parse($value, 'UTC')
            ->setTimezone('America/Chicago')->format('Y-m-d H:i:s T');
    }

    private function csvCell(mixed $value): string
    {
        $text = (string) ($value ?? '');

        return preg_match('/\A\s*[=+@\-\t\r]/u', $text) ? "'{$text}" : $text;
    }

    private function explanation(?string $code): ?string
    {
        return match ($code) {
            'payload_invalid' => 'Authenticated payload failed required field validation.',
            'temporary_processing_failure', 'normalization_rejected' => 'Processing could not complete; review sanitized server diagnostics.',
            'update_original_missing' => 'Update arrived before a matching original transaction.',
            'supplementary_update_ignored' => 'Supplementary update recorded for inspection. Only the original new transaction affects payments and mattress units.',
            'supplementary_update_original_missing' => 'Supplementary update recorded, but no original new transaction was found. Verify that its N delivery was received; no payment or units were created from this update.',
            'update_transaction_conflict' => 'Supplementary update differs from the original transaction. See the recorded comparison when available.',
            'event_payload_conflict', 'transaction_payload_conflict', 'normalized_transaction_conflict' => 'Provider identifiers or immutable transaction fields conflict.',
            'terminal_unknown', 'terminal_inactive', 'location_inactive' => 'Terminal or location mapping is unavailable for processing.',
            'basic_auth_missing', 'basic_auth_invalid', 'basic_auth_malformed' => 'FEED authentication was rejected.',
            'hmac_signature_missing', 'hmac_signature_invalid' => 'FEED signature was rejected.',
            'unsupported_event_type', 'unsupported_transaction_type' => 'Event type is not normalized into logistics transactions.',
            null => null,
            default => 'See the sanitized processing code for this request.',
        };
    }
}
