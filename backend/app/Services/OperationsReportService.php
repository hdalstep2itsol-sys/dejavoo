<?php

namespace App\Services;

use App\Enums\LocationTrackingMode;
use App\Enums\TrailerLoadStatus;
use App\Models\TrailerLoad;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use LogicException;

class OperationsReportService
{
    public const TIMEZONE = 'America/Chicago';

    public const HEADERS = [
        'transactions' => ['Transaction Date/Time (CT)', 'Location', 'Transaction ID', 'Type', 'Amount (USD)', 'Mattress Units', 'TPN', 'Terminal ID', 'Load ID'],
        'loads' => ['Location', 'Load ID', 'Status', 'Started (CT)', 'Swapped (CT)', 'Driver', 'Route Type', 'POS Units', 'Adjustment Units', 'Operational Units', 'Warehouse Actual', 'Variance', 'Confirmed (CT)', 'Time to Swap', 'Trailer ID', 'Tracking Mode', 'Forecast at Swap', 'Actual Minus Forecast'],
        'collection' => ['Period', 'Location', 'POS Units', 'Manual Adjustment Units', 'Operational Units'],
        'adjustments' => ['Date/Time (CT)', 'Location', 'Load ID', 'Unit Adjustment', 'Reason', 'Admin'],
        'warehouse' => ['Location', 'Load ID', 'Status', 'Started (CT)', 'Swapped (CT)', 'Estimated Units', 'Actual Count', 'Variance', 'Confirmed (CT)', 'Trailer ID', 'Tracking Mode', 'Forecast at Swap', 'Actual Minus Forecast'],
        'forecast_performance' => ['Location', 'Load ID', 'Trailer ID', 'Swapped (CT)', 'Predicted at Swap (estimated)', 'Warehouse Count (confirmed)', 'Actual Minus Predicted', 'Absolute Error', 'Location MAE', 'Location WAPE', 'Last Learning Update (CT)'],
    ];

    /** @return array{0: ?CarbonImmutable, 1: ?CarbonImmutable} */
    public function bounds(array $filters): array
    {
        $now = CarbonImmutable::now(self::TIMEZONE);
        [$start, $end] = match ($filters['period']) {
            'week' => [$now->startOfWeek(), $now->endOfWeek()],
            'month' => [$now->startOfMonth(), $now->endOfMonth()],
            'year' => [$now->startOfYear(), $now->endOfYear()],
            'specific_month' => [CarbonImmutable::parse($filters['month'].'-01', self::TIMEZONE)->startOfMonth(), CarbonImmutable::parse($filters['month'].'-01', self::TIMEZONE)->endOfMonth()],
            'custom' => [CarbonImmutable::parse($filters['start_date'], self::TIMEZONE)->startOfDay(), CarbonImmutable::parse($filters['end_date'], self::TIMEZONE)->endOfDay()],
            default => [null, null],
        };

        return [$start?->utc(), $end?->addMicrosecond()->utc()];
    }

    public function query(array $filters): Builder|EloquentBuilder
    {
        [$start, $end] = $this->bounds($filters);
        $type = $filters['report_type'];
        $query = match ($type) {
            'transactions' => DB::table('normalized_transactions as n')
                ->join('locations as l', 'l.id', '=', 'n.location_id')
                ->leftJoin('dejavoo_terminals as t', 't.id', '=', 'n.dejavoo_terminal_id')
                ->select('n.id', 'n.occurred_at', 'l.name as location_name', 'n.external_transaction_id', 'n.transaction_type', 'n.business_amount', 'n.unit_delta', 't.tpn', 't.term_id', 'n.trailer_load_id'),
            'loads', 'warehouse' => TrailerLoad::query()->withUnitTotals()->with(['location:id,name,route_type,tracking_mode', 'committedDriver:id,name', 'swappedBy:id,name']),
            'forecast_performance' => TrailerLoad::query()->with('location:id,name,tracking_mode')
                ->whereHas('location', fn (EloquentBuilder $location) => $location->where('tracking_mode', LocationTrackingMode::Forecast))
                ->where('status', TrailerLoadStatus::Completed)->whereNotNull('warehouse_actual_count'),
            'adjustments' => DB::table('trailer_load_adjustments as a')
                ->join('trailer_loads as load', 'load.id', '=', 'a.trailer_load_id')
                ->join('locations as l', 'l.id', '=', 'load.location_id')
                ->join('users as u', 'u.id', '=', 'a.created_by_user_id')
                ->select('a.id', 'a.created_at', 'l.name as location_name', 'a.trailer_load_id', 'a.unit_delta', 'a.reason', 'u.name as admin_name'),
            default => throw new LogicException('Collection summaries use grouped source queries.'),
        };

        $dateColumn = match ($type) {
            'transactions', 'collection' => 'n.occurred_at',
            'adjustments' => 'a.created_at',
            'warehouse' => 'COALESCE(warehouse_confirmed_at, swapped_at)',
            'forecast_performance' => 'warehouse_confirmed_at',
            default => 'started_at',
        };
        if ($start) {
            $type === 'warehouse'
                ? $query->whereRaw('COALESCE(warehouse_confirmed_at, swapped_at) >= ?', [$start])
                : $query->where($dateColumn, '>=', $start);
        }
        if ($end) {
            $type === 'warehouse'
                ? $query->whereRaw('COALESCE(warehouse_confirmed_at, swapped_at) < ?', [$end])
                : $query->where($dateColumn, '<', $end);
        }
        if (! empty($filters['location_id'])) {
            $query->where($type === 'transactions' || $type === 'collection' ? 'n.location_id' : ($type === 'adjustments' ? 'load.location_id' : 'location_id'), $filters['location_id']);
        }
        if ($type === 'transactions' && ! empty($filters['search'])) {
            $query->where('n.external_transaction_id', 'like', '%'.addcslashes($filters['search'], '%_\\').'%');
        }
        if ($type === 'warehouse') {
            $query->whereNotNull('swapped_at');
        }
        if (($filters['scope'] ?? 'all') === 'selected') {
            $query->whereIn($type === 'transactions' || $type === 'collection' ? 'n.id' : ($type === 'adjustments' ? 'a.id' : 'id'), $filters['selected_ids']);
        }

        if ($type === 'warehouse') {
            $query->orderByRaw('COALESCE(warehouse_confirmed_at, swapped_at)');
        } else {
            $query->orderBy($dateColumn);
        }

        return $query->orderBy($type === 'transactions' ? 'n.id' : ($type === 'adjustments' ? 'a.id' : 'id'));
    }

    /** @return array{total_transactions:int,mattress_units:string,locations_with_activity:int,by_location:list<array{location_id:int,location_name:string,transactions:int,mattress_units:string,warehouse_confirmed_count:?int}>,trend:list<array{period:string,transactions:int,mattress_units:string}>,trend_group_by:string} */
    public function transactionSummary(array $filters): array
    {
        [$start, $end] = $this->bounds($filters);
        $query = DB::table('normalized_transactions as n')
            ->join('locations as l', 'l.id', '=', 'n.location_id')
            ->select('n.occurred_at', 'n.unit_delta', 'l.id as location_id', 'l.name as location_name');
        if ($start) {
            $query->where('n.occurred_at', '>=', $start);
        }
        if ($end) {
            $query->where('n.occurred_at', '<', $end);
        }
        if (! empty($filters['location_id'])) {
            $query->where('n.location_id', $filters['location_id']);
        }
        if (! empty($filters['search'])) {
            $query->where('n.external_transaction_id', 'like', '%'.addcslashes($filters['search'], '%_\\').'%');
        }

        $days = $start && $end ? $start->diffInDays($end) : null;
        $groupBy = $filters['period'] === 'year' || $days === null || $days > 366 ? 'month' : ($days > 45 ? 'week' : 'day');
        $locations = [];
        $trend = [];
        $total = 0;
        $units = '0.00000000';
        foreach ($query->orderBy('n.occurred_at')->cursor() as $record) {
            $local = CarbonImmutable::parse($record->occurred_at, 'UTC')->setTimezone(self::TIMEZONE);
            $period = match ($groupBy) {
                'month' => $local->format('Y-m'),
                'week' => $local->startOfWeek()->format('Y-m-d'),
                default => $local->format('Y-m-d'),
            };
            $locationId = (int) $record->location_id;
            $locations[$locationId] ??= ['location_id' => $locationId, 'location_name' => $record->location_name, 'transactions' => 0, 'mattress_units' => '0.00000000'];
            $trend[$period] ??= ['period' => $period, 'transactions' => 0, 'mattress_units' => '0.00000000'];
            $delta = (string) $record->unit_delta;
            $locations[$locationId]['transactions']++;
            $locations[$locationId]['mattress_units'] = bcadd($locations[$locationId]['mattress_units'], $delta, 8);
            $trend[$period]['transactions']++;
            $trend[$period]['mattress_units'] = bcadd($trend[$period]['mattress_units'], $delta, 8);
            $total++;
            $units = bcadd($units, $delta, 8);
        }
        $byLocation = array_values($locations);
        if ($byLocation !== []) {
            $warehouseQuery = DB::table('trailer_loads')
                ->select('location_id')
                ->selectRaw('SUM(warehouse_actual_count) as confirmed_count')
                ->whereIn('location_id', array_keys($locations))
                ->whereNotNull('warehouse_confirmed_at')
                ->whereNotNull('warehouse_actual_count');
            if ($start) {
                $warehouseQuery->where('warehouse_confirmed_at', '>=', $start);
            }
            if ($end) {
                $warehouseQuery->where('warehouse_confirmed_at', '<', $end);
            }
            $warehouseTotals = $warehouseQuery->groupBy('location_id')->get()->keyBy('location_id');
            foreach ($byLocation as &$location) {
                $confirmed = $warehouseTotals->get($location['location_id']);
                $location['warehouse_confirmed_count'] = $confirmed === null ? null : (int) $confirmed->confirmed_count;
            }
            unset($location);
        }
        usort($byLocation, fn (array $a, array $b) => $b['transactions'] <=> $a['transactions'] ?: strcmp($a['location_name'], $b['location_name']));
        ksort($trend);

        return ['total_transactions' => $total, 'mattress_units' => $units, 'locations_with_activity' => count($byLocation), 'by_location' => $byLocation, 'trend' => array_values($trend), 'trend_group_by' => $groupBy];
    }

    /** @return list<string> */
    public function row(string $type, object $record): array
    {
        if ($type === 'transactions') {
            return [$this->local($record->occurred_at), $record->location_name, (string) ($record->external_transaction_id ?? ''), $record->transaction_type, bcadd((string) $record->business_amount, '0', 2), bcadd((string) $record->unit_delta, '0', 8), (string) ($record->tpn ?? ''), (string) ($record->term_id ?? ''), (string) $record->trailer_load_id];
        }
        if ($type === 'adjustments') {
            return [$this->local($record->created_at), $record->location_name, (string) $record->trailer_load_id, bcadd((string) $record->unit_delta, '0', 8), $record->reason, $record->admin_name];
        }
        if ($type === 'warehouse') {
            return [$record->location->name, (string) $record->id, $record->status->value, $this->local($record->started_at), $this->local($record->swapped_at), $record->operationalUnits(), (string) ($record->warehouse_actual_count ?? ''), (string) ($record->warehouseVariance() ?? ''), $this->local($record->warehouse_confirmed_at), $record->trailer_id ?? '', $record->location->tracking_mode->value, $record->forecast_snapshot['estimated_units'] ?? '', $record->forecastVariance() ?? ''];
        }
        $driver = $record->swappedBy ?? $record->committedDriver;

        $minutes = $record->swapped_at === null ? null : (int) $record->started_at->diffInMinutes($record->swapped_at);
        $elapsed = $minutes === null ? '' : sprintf('%d days %d hours %d minutes', intdiv($minutes, 1440), intdiv($minutes % 1440, 60), $minutes % 60);

        return [$record->location->name, (string) $record->id, $record->status->value, $this->local($record->started_at), $this->local($record->swapped_at), $driver?->name ?? '', $record->location->route_type->value, $record->calculatedUnits(), $record->manualAdjustmentUnits(), $record->operationalUnits(), (string) ($record->warehouse_actual_count ?? ''), (string) ($record->warehouseVariance() ?? ''), $this->local($record->warehouse_confirmed_at), $elapsed, $record->trailer_id ?? '', $record->location->tracking_mode->value, $record->forecast_snapshot['estimated_units'] ?? '', $record->forecastVariance() ?? ''];
    }

    public function local(mixed $value): string
    {
        return $value === null ? '' : CarbonImmutable::parse($value, 'UTC')->setTimezone(self::TIMEZONE)->format('Y-m-d H:i:s T');
    }

    /** @return array<int, array{samples:int,mae:?string,wape:?string,last_learning_at:string}> */
    public function forecastMetrics(array $filters): array
    {
        $metrics = [];
        foreach ($this->query($filters)->cursor() as $load) {
            $id = $load->location_id;
            $metrics[$id] ??= ['samples' => 0, 'absolute_error_sum' => 0.0, 'actual_sum' => 0.0, 'mae' => null, 'wape' => null, 'last_learning_at' => ''];
            $metrics[$id]['last_learning_at'] = max($metrics[$id]['last_learning_at'], $this->local($load->updated_at));
            if (($load->forecast_snapshot['status'] ?? null) !== 'estimated' || ! is_numeric($load->forecast_snapshot['estimated_units'] ?? null)) {
                continue;
            }
            $error = abs((float) $load->warehouse_actual_count - (float) $load->forecast_snapshot['estimated_units']);
            $metrics[$id]['samples']++;
            $metrics[$id]['absolute_error_sum'] += $error;
            $metrics[$id]['actual_sum'] += (float) $load->warehouse_actual_count;
        }
        foreach ($metrics as &$metric) {
            if ($metric['samples'] > 0) {
                $metric['mae'] = number_format($metric['absolute_error_sum'] / $metric['samples'], 2, '.', '');
                $metric['wape'] = $metric['actual_sum'] > 0
                    ? number_format($metric['absolute_error_sum'] / $metric['actual_sum'] * 100, 2, '.', '').'%'
                    : null;
            }
            unset($metric['absolute_error_sum'], $metric['actual_sum']);
        }
        unset($metric);

        return $metrics;
    }

    /** @param array<int, array{samples:int,mae:?string,wape:?string,last_learning_at:string}> $metrics
     * @return list<string>
     */
    public function forecastRow(TrailerLoad $load, array $metrics): array
    {
        $predicted = ($load->forecast_snapshot['status'] ?? null) === 'estimated'
            ? (string) ($load->forecast_snapshot['estimated_units'] ?? '') : '';
        $difference = $predicted !== '' ? bcsub((string) $load->warehouse_actual_count, $predicted, 2) : '';
        $metric = $metrics[$load->location_id] ?? null;

        $absoluteError = $difference === '' ? '' : (bccomp($difference, '0', 2) < 0 ? bcsub('0', $difference, 2) : $difference);

        return [$load->location->name, (string) $load->id, $load->trailer_id ?? '', $this->local($load->swapped_at),
            $predicted, (string) $load->warehouse_actual_count, $difference,
            $absoluteError, $metric['mae'] ?? '', $metric['wape'] ?? '',
            $metric['last_learning_at'] ?? ''];
    }
}
