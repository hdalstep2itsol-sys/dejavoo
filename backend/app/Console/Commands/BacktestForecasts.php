<?php

namespace App\Console\Commands;

use App\Enums\LocationTrackingMode;
use App\Models\ForecastObservation;
use App\Models\Location;
use App\Services\ForecastEngine;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

class BacktestForecasts extends Command
{
    protected $signature = 'forecast:backtest';

    protected $description = 'Validate historical forecasts using only observations before each prediction';

    public function handle(ForecastEngine $engine): int
    {
        $zone = config('forecast.timezone', 'America/Chicago');
        $rows = [];
        foreach (Location::query()->where('tracking_mode', LocationTrackingMode::Forecast->value)->orderBy('name')->get() as $location) {
            $observations = ForecastObservation::query()
                ->where('location_id', $location->id)->whereNull('review_reason')
                ->orderBy('observed_date')->get(['observed_date', 'quantity']);
            $byDate = $observations->groupBy(fn ($row) => $row->observed_date->format('Y-m-d'));
            $dates = $byDate->keys()->sort()->values();
            $errors = [];
            $covered = 0;
            foreach ($dates->slice(max(1, $dates->count() - 24)) as $index => $date) {
                $previous = $dates->get($index - 1);
                if ($previous === null) {
                    continue;
                }
                $history = $observations->filter(fn ($row) => $row->observed_date->format('Y-m-d') < $previous)->values();
                $start = CarbonImmutable::parse($previous, $zone)->startOfDay();
                $end = CarbonImmutable::parse($date, $zone)->startOfDay();
                $forecast = $engine->fromObservations($history, $start, $end, (float) $location->haul_threshold);
                if ($forecast['status'] !== 'estimated') {
                    continue;
                }
                $actual = $byDate->get($date)->sum('quantity');
                $errors[] = abs((float) $forecast['estimated_units'] - $actual);
                if ($actual >= (float) $forecast['lower_units'] && $actual <= (float) $forecast['upper_units']) {
                    $covered++;
                }
            }
            $rows[] = [
                $location->name, count($errors),
                $errors === [] ? 'Insufficient data' : number_format(array_sum($errors) / count($errors), 1),
                $errors === [] ? '—' : number_format($covered / count($errors) * 100, 0).'%',
            ];
        }
        $this->table(['Location', 'Older periods tested', 'Mean absolute error (mattresses)', 'Range coverage'], $rows);
        $this->comment('Each prediction trains only on records strictly before its prior collection date. Coverage is historical, not a guarantee.');

        return self::SUCCESS;
    }
}
