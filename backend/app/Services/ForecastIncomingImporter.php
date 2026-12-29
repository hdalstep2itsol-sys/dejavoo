<?php

namespace App\Services;

use App\Enums\LocationTrackingMode;
use App\Models\ForecastObservation;
use App\Models\Location;
use DateTimeInterface;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use OpenSpout\Reader\XLSX\Options;
use OpenSpout\Reader\XLSX\Reader;

class ForecastIncomingImporter
{
    private const LOCATIONS = ['East Center', 'Harding', 'Omohundro'];

    /** @return array<string, int> */
    public function import(string $path): array
    {
        if (! is_file($path) || ! is_readable($path)) {
            throw new InvalidArgumentException('The INCOMING workbook is not readable.');
        }

        $counts = ['accepted' => 0, 'needs_review' => 0, 'unchanged' => 0, 'revalidated' => 0, 'source_changed' => 0, 'skipped_other_locations' => 0];
        $options = new Options;
        $options->SHOULD_PRESERVE_EMPTY_ROWS = true;
        $reader = new Reader($options);
        $reader->open($path);

        try {
            $foundSheet = false;
            foreach ($reader->getSheetIterator() as $sheet) {
                if (strcasecmp($sheet->getName(), 'INCOMING') !== 0) {
                    continue;
                }
                $foundSheet = true;
                $locations = DB::transaction(function () {
                    $result = [];
                    foreach (self::LOCATIONS as $name) {
                        $existing = Location::query()->whereRaw('LOWER(name) = ?', [strtolower($name)])->first();
                        if ($existing && $existing->tracking_mode !== LocationTrackingMode::Forecast) {
                            throw new InvalidArgumentException("{$name} already exists as a Live location; no tracking mode was changed.");
                        }

                        $result[$name] = $existing ?? Location::query()->create([
                            'name' => $name,
                            'tracking_mode' => LocationTrackingMode::Forecast,
                            // The existing location schema requires a decimal price. Zero means
                            // not applicable; forecast rows never enter POS price calculations.
                            'unit_price' => '0.00',
                            'haul_threshold' => '70.00',
                            'route_type' => 'open',
                            'is_active' => true,
                        ]);
                    }

                    return $result;
                });
                foreach ($sheet->getRowIterator() as $rowNumber => $row) {
                    if ($rowNumber === 1) {
                        continue;
                    }
                    $cells = $row->getCells();
                    $date = isset($cells[0]) ? $cells[0]->getValue() : null;
                    $time = isset($cells[1]) ? $cells[1]->getValue() : null;
                    $sourceLocation = trim((string) (isset($cells[2]) ? $cells[2]->getValue() : ''));
                    $quantity = isset($cells[4]) ? $cells[4]->getValue() : null;
                    $name = $this->locationName($sourceLocation);
                    if ($name === null && ! $this->isReviewCandidate($sourceLocation)) {
                        $counts['skipped_other_locations']++;

                        continue;
                    }

                    $key = hash('sha256', 'spring_back_log|INCOMING|'.$rowNumber);
                    $fingerprint = hash('sha256', json_encode([
                        $this->cellText($date), $this->cellText($time), $sourceLocation, $this->cellText($quantity),
                    ], JSON_THROW_ON_ERROR));
                    [$observedDate, $dateError] = $this->date($date);
                    [$observedTime, $timeError] = $this->time($time);
                    [$count, $quantityError] = $this->quantity($quantity);
                    $reason = $name === null ? 'ambiguous_location' : ($dateError ?? $timeError ?? $quantityError);
                    $attributes = [
                        'location_id' => $name === null ? null : $locations[$name]->id,
                        'source_location' => $sourceLocation,
                        'observed_date' => $observedDate,
                        'observed_time' => $observedTime,
                        'quantity' => $count,
                        'review_reason' => $reason,
                    ];
                    $existing = ForecastObservation::query()->where('source_key', $key)->first();
                    if ($existing) {
                        if ($existing->source_fingerprint === $fingerprint) {
                            $existing->fill($attributes);
                            if ($existing->isDirty()) {
                                $existing->save();
                                $counts['revalidated']++;
                            } else {
                                $counts['unchanged']++;
                            }
                        } else {
                            $existing->update(['review_reason' => 'source_changed']);
                            $counts['source_changed']++;
                        }

                        continue;
                    }

                    ForecastObservation::query()->create([
                        'source_sheet' => 'INCOMING',
                        'source_row' => $rowNumber,
                        'source_key' => $key,
                        'source_fingerprint' => $fingerprint,
                        ...$attributes,
                    ]);
                    $counts[$reason === null ? 'accepted' : 'needs_review']++;
                }
                break;
            }
            if (! $foundSheet) {
                throw new InvalidArgumentException('The workbook has no INCOMING sheet.');
            }
        } finally {
            $reader->close();
        }

        return $counts;
    }

    private function locationName(string $value): ?string
    {
        $normalized = strtolower(trim(preg_replace('/\s+/', ' ', $value)));
        if (preg_match('/^(?:metro\s+)?east(?:\s+(?:center|centre|d[0-3]|p[1-3]|door\s*[12]|\d+)(?:\s+\d+)?)?$/', $normalized)) {
            return 'East Center';
        }
        if (preg_match('/^(?:metro\s+)?harding(?:\s+(?:place|d[0-3]|p[1-3]|door\s*[12]|\d+)(?:\s+\d+)?)?$/', $normalized)) {
            return 'Harding';
        }
        if (preg_match('/^(?:metro\s+)?omohundro(?:\s+(?:d[0-3]|p[1-3]|door\s*[12]|\d+)(?:\s+\d+)?)?$/', $normalized)) {
            return 'Omohundro';
        }

        return null;
    }

    private function isReviewCandidate(string $value): bool
    {
        return (bool) preg_match('/\b(?:east|harding|omoh\w*|metro a center)\b/i', $value);
    }

    /** @return array{?string, ?string} */
    private function date(mixed $value): array
    {
        if ($value instanceof DateTimeInterface) {
            $date = $value->format('Y-m-d');

            return $date >= '2000-01-01' && $date <= date('Y-m-d')
                ? [$date, null] : [null, 'invalid_or_ambiguous_date'];
        }
        if (is_string($value)) {
            $text = trim($value);
            if (preg_match('/^(\d{4})-(\d{1,2})-(\d{1,2})$/', $text, $m)
                && checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
                $date = sprintf('%04d-%02d-%02d', $m[1], $m[2], $m[3]);

                return $date >= '2000-01-01' && $date <= date('Y-m-d')
                    ? [$date, null] : [null, 'invalid_or_ambiguous_date'];
            }
            if (preg_match('/^(\d{1,2})\/(\d{1,2})\/(\d{4})\.?$/', $text, $m)
                && checkdate((int) $m[1], (int) $m[2], (int) $m[3])) {
                $date = sprintf('%04d-%02d-%02d', $m[3], $m[1], $m[2]);

                return $date >= '2000-01-01' && $date <= date('Y-m-d')
                    ? [$date, null] : [null, 'invalid_or_ambiguous_date'];
            }
        }

        return [null, 'invalid_or_ambiguous_date'];
    }

    /** @return array{?string, ?string} */
    private function time(mixed $value): array
    {
        if ($value === null || $value === '') {
            return [null, null]; // Date-only source data stays date-only.
        }
        if ($value instanceof DateTimeInterface) {
            return [$value->format('H:i:s'), null];
        }
        if (is_string($value)) {
            $text = strtoupper(trim($value));
            if (preg_match('/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/', $text, $m)
                || preg_match('/^(\d{1,2})(\d{2})\s*(AM|PM)$/', $text, $m)) {
                $hour = (int) $m[1];
                $minute = (int) $m[2];
                $second = isset($m[4]) ? 0 : (int) ($m[3] ?? 0);
                $meridiem = $m[4] ?? ($m[3] ?? null);
                if ($minute < 60 && $second < 60 && (($meridiem && $hour >= 1 && $hour <= 12) || (! $meridiem && $hour <= 23))) {
                    if ($meridiem) {
                        $hour = ($hour % 12) + ($meridiem === 'PM' ? 12 : 0);
                    }

                    return [sprintf('%02d:%02d:%02d', $hour, $minute, $second), null];
                }
            }
        }

        return [null, 'invalid_or_ambiguous_time'];
    }

    /** @return array{?int, ?string} */
    private function quantity(mixed $value): array
    {
        if ((is_int($value) || is_float($value) || is_string($value))
            && preg_match('/^\d+(?:\.0+)?$/', trim((string) $value))
            && (float) $value > 0 && (float) $value <= 100000) {
            return [(int) $value, null];
        }

        return [null, 'invalid_or_ambiguous_quantity'];
    }

    private function cellText(mixed $value): ?string
    {
        return $value instanceof DateTimeInterface ? $value->format('Y-m-d H:i:s') : ($value === null ? null : (string) $value);
    }
}
