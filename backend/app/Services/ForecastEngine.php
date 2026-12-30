<?php

namespace App\Services;

use App\Enums\LocationTrackingMode;
use App\Models\ForecastObservation;
use App\Models\Location;
use App\Models\TrailerLoad;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

class ForecastEngine
{
    public const VERSION = 'historical_rate_v1';

    /** @return array<string, mixed>|null */
    public function forLoad(TrailerLoad $load, ?CarbonInterface $asOf = null): ?array
    {
        $load->loadMissing('location');
        if ($load->location->tracking_mode !== LocationTrackingMode::Forecast) {
            return null;
        }

        return $this->forLocation($load->location, $load->started_at, $asOf ?? now());
    }

    /** @return array<string, mixed> */
    public function forLocation(Location $location, CarbonInterface $startedAt, CarbonInterface $asOf): array
    {
        $zone = config('forecast.timezone', 'America/Chicago');
        $cutoff = CarbonImmutable::instance($asOf)->setTimezone($zone)->toDateString();
        $observations = ForecastObservation::query()
            ->where('location_id', $location->getKey())
            ->whereNull('review_reason')
            // A date-only observation is not available until the following day.
            ->whereDate('observed_date', '<', $cutoff)
            ->orderBy('observed_date')
            ->get(['observed_date', 'quantity']);

        return $this->fromObservations($observations, $startedAt, $asOf, (float) $location->haul_threshold);
    }

    /**
     * Uses only the supplied observations; backtests pass a strict historical prefix.
     *
     * @param  Collection<int, ForecastObservation>  $observations
     * @return array<string, mixed>
     */
    public function fromObservations(Collection $observations, CarbonInterface $startedAt, CarbonInterface $asOf, float $threshold): array
    {
        $zone = config('forecast.timezone', 'America/Chicago');
        $asOfDate = CarbonImmutable::instance($asOf)->setTimezone($zone)->toDateString();
        $days = [];
        foreach ($observations as $observation) {
            $date = $observation->observed_date?->format('Y-m-d');
            if ($observation->review_reason !== null || $date === null || $date >= $asOfDate
                || ! is_numeric($observation->quantity) || (int) $observation->quantity <= 0) {
                continue;
            }
            $days[$date] = ($days[$date] ?? 0) + (int) $observation->quantity;
        }
        ksort($days);
        $dates = array_keys($days);
        $rates = [];
        for ($i = 1; $i < count($dates); $i++) {
            $intervalDays = CarbonImmutable::parse($dates[$i - 1], $zone)->diffInDays(CarbonImmutable::parse($dates[$i], $zone));
            if ($intervalDays < 1) {
                continue;
            }
            $rates[] = ['date' => $dates[$i], 'rate' => $days[$dates[$i]] / $intervalDays];
        }

        $spanDays = count($dates) < 2 ? 0 : CarbonImmutable::parse($dates[0], $zone)->diffInDays(CarbonImmutable::parse(end($dates), $zone));
        $base = [
            'kind' => 'forecast', 'model' => self::VERSION,
            'as_of' => CarbonImmutable::instance($asOf)->toIso8601String(),
            'sample_days' => count($dates), 'sample_intervals' => count($rates),
            'range_label' => 'Historical 20th–80th percentile rate range',
            'estimated_units' => null, 'lower_units' => null, 'upper_units' => null,
            'fill_percentage' => null, 'expected_ready_at' => null, 'remaining_hours' => null,
            'status' => 'insufficient_data',
        ];
        if (count($rates) < 12 || $spanDays < 90 || $threshold <= 0) {
            return $base;
        }

        $all = array_column($rates, 'rate');
        $recent = array_column(array_slice($rates, -min(24, count($rates))), 'rate');
        $month = (int) substr($asOfDate, 5, 2);
        $seasonal = array_values(array_map(
            fn (array $row) => $row['rate'],
            array_filter($rates, fn (array $row) => $this->monthDistance((int) substr($row['date'], 5, 2), $month) <= 1),
        ));
        $useSeasonal = count($seasonal) >= 6;
        $weights = $useSeasonal ? [[0.20, $all], [0.45, $recent], [0.35, $seasonal]] : [[0.40, $all], [0.60, $recent]];
        $rate = $lower = $upper = 0.0;
        foreach ($weights as [$weight, $sample]) {
            $rate += $weight * $this->quantile($sample, 0.5);
            $lower += $weight * $this->quantile($sample, 0.2);
            $upper += $weight * $this->quantile($sample, 0.8);
        }
        if ($rate <= 0) {
            return $base;
        }

        $elapsedDays = max(0, (CarbonImmutable::instance($asOf)->getTimestamp() - CarbonImmutable::instance($startedAt)->getTimestamp()) / 86400);
        $estimate = $rate * $elapsedDays;
        $readyAt = CarbonImmutable::instance($startedAt)->addSeconds((int) round($threshold / $rate * 86400));

        return [
            ...$base,
            'status' => 'estimated',
            'estimated_units' => number_format($estimate, 2, '.', ''),
            'lower_units' => number_format($lower * $elapsedDays, 2, '.', ''),
            'upper_units' => number_format($upper * $elapsedDays, 2, '.', ''),
            'fill_percentage' => number_format($estimate / $threshold * 100, 2, '.', ''),
            'expected_ready_at' => $readyAt->toIso8601String(),
            'remaining_hours' => number_format(max(0, ($readyAt->getTimestamp() - CarbonImmutable::instance($asOf)->getTimestamp()) / 3600), 1, '.', ''),
        ];
    }

    /** @param list<float|int> $values */
    private function quantile(array $values, float $quantile): float
    {
        sort($values, SORT_NUMERIC);
        $position = (count($values) - 1) * $quantile;
        $low = (int) floor($position);
        $high = (int) ceil($position);

        return (float) $values[$low] + ($values[$high] - $values[$low]) * ($position - $low);
    }

    private function monthDistance(int $first, int $second): int
    {
        $distance = abs($first - $second);

        return min($distance, 12 - $distance);
    }
}
