<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\OperationsReportRequest;
use App\Models\Location;
use App\Services\OperationsReportService;
use App\Services\ReportXlsxExporter;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

class OperationsReportController extends Controller
{
    public function index(OperationsReportRequest $request, OperationsReportService $reports): JsonResponse
    {
        $filters = $request->validated();
        $type = $filters['report_type'];
        if ($type === 'collection') {
            $all = $this->collectionRows($filters, $reports);
            $page = $request->integer('page', 1);
            $rows = array_slice($all, ($page - 1) * 25, 25);
            $total = count($all);
            $ids = [];
        } else {
            $result = $reports->query($filters)->paginate(25);
            $forecastMetrics = $type === 'forecast_performance' ? $reports->forecastMetrics($filters) : [];
            $rows = $result->getCollection()->map(fn ($record) => $type === 'forecast_performance'
                ? $reports->forecastRow($record, $forecastMetrics) : $reports->row($type, $record))->all();
            $ids = $result->getCollection()->pluck('id')->all();
            $page = $result->currentPage();
            $total = $result->total();
        }

        return response()->json([
            'data' => array_values($rows),
            'ids' => $ids,
            'headers' => OperationsReportService::HEADERS[$type],
            'meta' => ['current_page' => $page, 'last_page' => max(1, (int) ceil($total / 25)), 'total' => $total],
            'filter_options' => ['locations' => Location::query()->orderBy('name')->get(['id', 'name'])],
            'timezone' => OperationsReportService::TIMEZONE,
            'transaction_summary' => $type === 'transactions' ? $reports->transactionSummary($filters) : null,
        ]);
    }

    public function xlsx(OperationsReportRequest $request, OperationsReportService $reports, ReportXlsxExporter $exporter): BinaryFileResponse
    {
        $filters = $request->validated();
        $type = $filters['report_type'];
        $titles = ['transactions' => 'Transactions', 'loads' => 'Trailer Loads', 'collection' => 'Mattress Collection', 'adjustments' => 'Manual Adjustments', 'warehouse' => 'Warehouse Counts', 'forecast_performance' => 'Forecast Performance'];
        $location = empty($filters['location_id']) ? 'All locations' : Location::query()->findOrFail($filters['location_id'])->name;
        [$start, $end] = $reports->bounds($filters);
        $context = [
            'Period: '.($start ? $start->setTimezone(OperationsReportService::TIMEZONE)->format('Y-m-d').' to '.$end->setTimezone(OperationsReportService::TIMEZONE)->subMicrosecond()->format('Y-m-d') : 'All time').' (America/Chicago)',
            'Location: '.$location,
        ];
        $rows = $type === 'collection'
            ? $this->collectionExportRows($filters, $reports)
            : $this->exportRows($filters, $reports);
        $path = $exporter->write('Spring Back '.$titles[$type], OperationsReportService::HEADERS[$type], $rows, $context);
        $period = $filters['period'] === 'specific_month' ? $filters['month'] : ($filters['period'] === 'month' ? now(OperationsReportService::TIMEZONE)->format('Y-m') : $filters['period']);

        return response()->download($path, 'springback-'.$type.'-'.$period.'.xlsx', [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ])->deleteFileAfterSend(true);
    }

    public function csv(OperationsReportRequest $request, OperationsReportService $reports, ReportXlsxExporter $exporter): StreamedResponse
    {
        $filters = $request->validated();
        $type = $filters['report_type'];

        return response()->streamDownload(function () use ($filters, $type, $reports, $exporter): void {
            $output = fopen('php://output', 'wb');
            if ($output === false) {
                return;
            }
            fwrite($output, "\xEF\xBB\xBF");
            fputcsv($output, OperationsReportService::HEADERS[$type]);
            $rows = $type === 'collection' ? $this->collectionExportRows($filters, $reports) : $this->exportRows($filters, $reports);
            foreach ($rows as $row) {
                fputcsv($output, array_map($exporter->safe(...), $row));
            }
            fclose($output);
        }, 'springback-'.$type.'-'.now()->format('Y-m-d').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** @return \Generator<list<string>> */
    private function exportRows(array $filters, OperationsReportService $reports): \Generator
    {
        $metrics = $filters['report_type'] === 'forecast_performance' ? $reports->forecastMetrics($filters) : [];
        foreach ($reports->query($filters)->lazy(200) as $record) {
            yield $filters['report_type'] === 'forecast_performance'
                ? $reports->forecastRow($record, $metrics)
                : $reports->row($filters['report_type'], $record);
        }
    }

    /** @return \Generator<list<string>> */
    private function collectionExportRows(array $filters, OperationsReportService $reports): \Generator
    {
        $pos = '0.00000000';
        $manual = '0.00000000';
        $count = 0;
        foreach ($this->collectionRows($filters, $reports) as $row) {
            $pos = bcadd($pos, $row[2], 8);
            $manual = bcadd($manual, $row[3], 8);
            $count++;
            yield $row;
        }
        if ($count > 0) {
            yield ['TOTAL', 'All matching locations', $pos, $manual, bcadd($pos, $manual, 8)];
        }
    }

    /** @return list<list<string>> */
    private function collectionRows(array $filters, OperationsReportService $reports): array
    {
        [$start, $end] = $reports->bounds($filters);
        $groupBy = $filters['group_by'] ?? 'day';
        $buckets = [];
        foreach (['normalized_transactions' => ['occurred_at', 'unit_delta', 'pos'], 'trailer_load_adjustments' => ['created_at', 'unit_delta', 'manual']] as $table => [$dateColumn, $unitsColumn, $kind]) {
            $query = DB::table($table.' as item')
                ->join($table === 'normalized_transactions' ? 'locations as l' : 'trailer_loads as load', $table === 'normalized_transactions' ? 'l.id' : 'load.id', '=', $table === 'normalized_transactions' ? 'item.location_id' : 'item.trailer_load_id');
            if ($table !== 'normalized_transactions') {
                $query->join('locations as l', 'l.id', '=', 'load.location_id');
            }
            $query->select('item.'.$dateColumn.' as date_value', 'item.'.$unitsColumn.' as units', 'l.id as location_id', 'l.name as location_name');
            if ($start) {
                $query->where('item.'.$dateColumn, '>=', $start);
            }
            if ($end) {
                $query->where('item.'.$dateColumn, '<', $end);
            }
            if (! empty($filters['location_id'])) {
                $query->where('l.id', $filters['location_id']);
            }
            foreach ($query->orderBy('item.'.$dateColumn)->cursor() as $record) {
                $local = CarbonImmutable::parse($record->date_value, 'UTC')->setTimezone(OperationsReportService::TIMEZONE);
                $period = match ($groupBy) {
                    'week' => $local->startOfWeek()->format('Y-m-d'),
                    'month' => $local->format('Y-m'),
                    default => $local->format('Y-m-d'),
                };
                $key = $period.'|'.$record->location_id;
                $buckets[$key] ??= ['period' => $period, 'location' => $record->location_name, 'pos' => '0.00000000', 'manual' => '0.00000000'];
                $buckets[$key][$kind] = bcadd($buckets[$key][$kind], (string) $record->units, 8);
            }
        }
        ksort($buckets);

        return array_values(array_map(fn (array $bucket) => [$bucket['period'], $bucket['location'], $bucket['pos'], $bucket['manual'], bcadd($bucket['pos'], $bucket['manual'], 8)], $buckets));
    }
}
