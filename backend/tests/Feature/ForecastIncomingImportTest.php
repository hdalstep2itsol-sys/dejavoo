<?php

namespace Tests\Feature;

use App\Enums\LocationTrackingMode;
use App\Models\ForecastObservation;
use App\Models\Location;
use App\Models\NormalizedTransaction;
use App\Models\TrailerLoad;
use App\Services\ForecastIncomingImporter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer;
use Tests\TestCase;

class ForecastIncomingImportTest extends TestCase
{
    use RefreshDatabase;

    public function test_import_normalizes_clear_rows_retains_review_rows_and_is_idempotent(): void
    {
        $live = Location::query()->create([
            'name' => 'Existing Live', 'unit_price' => '20.00',
            'haul_threshold' => '70.00', 'route_type' => 'open', 'is_active' => true,
        ]);
        $path = tempnam(sys_get_temp_dir(), 'forecast-incoming-');
        $writer = new Writer;
        $writer->openToFile($path);
        $writer->getCurrentSheet()->setName('INCOMING');
        $writer->addRow(Row::fromValues(['Date', 'Time', 'RECEIVED FROM', 'Initials', 'QUANTITY']));
        $writer->addRow(Row::fromValues(['2025-06-01', null, 'East D1 6789', null, 70]));
        $writer->addRow(Row::fromValues(['2025-06-02', '12:30 PM', 'Harding P2', null, 68]));
        $writer->addRow(Row::fromValues(['3 / 17', null, 'Omohundro D2', null, 72]));
        $writer->addRow(Row::fromValues(['2025-06-03', null, 'Omohubdro T1 4803', null, 71]));
        $writer->addRow(Row::fromValues(['2025-06-04', null, 'Unrelated Customer', null, 50]));
        $writer->close();

        try {
            $importer = app(ForecastIncomingImporter::class);
            $first = $importer->import($path);
            $second = $importer->import($path);

            $this->assertSame(2, $first['accepted']);
            $this->assertSame(2, $first['needs_review']);
            $this->assertSame(4, $second['unchanged']);
            $this->assertSame(4, ForecastObservation::query()->count());
            $this->assertSame('2025-06-01', ForecastObservation::query()->where('source_row', 2)->firstOrFail()->observed_date->format('Y-m-d'));
            $this->assertNull(ForecastObservation::query()->where('source_row', 2)->firstOrFail()->observed_time);
            $this->assertSame('12:30:00', ForecastObservation::query()->where('source_row', 3)->firstOrFail()->observed_time);
            $this->assertSame('invalid_or_ambiguous_date', ForecastObservation::query()->where('source_row', 4)->firstOrFail()->review_reason);
            $this->assertSame('ambiguous_location', ForecastObservation::query()->where('source_row', 5)->firstOrFail()->review_reason);
            $this->assertSame(LocationTrackingMode::Live, $live->refresh()->tracking_mode);
            $this->assertSame(3, Location::query()->where('tracking_mode', 'forecast')->count());
            $this->assertSame(0, NormalizedTransaction::query()->count());
            $this->assertSame(0, TrailerLoad::query()->count());
        } finally {
            @unlink($path);
        }
    }
}
