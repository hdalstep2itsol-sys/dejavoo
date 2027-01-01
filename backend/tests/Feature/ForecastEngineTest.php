<?php

namespace Tests\Feature;

use App\Enums\LocationTrackingMode;
use App\Enums\UserRole;
use App\Jobs\SendTrailerLoadMilestoneNotification;
use App\Models\ForecastObservation;
use App\Models\Location;
use App\Models\TrailerLoad;
use App\Models\TrailerLoadMilestoneNotification;
use App\Models\User;
use App\Services\ForecastEngine;
use App\Services\OperationalNotificationService;
use App\Services\OperationsReportService;
use App\Services\TrailerLoadReportService;
use App\Services\TrailerLoadService;
use App\Services\TrailerSwapService;
use App\Services\WarehouseConfirmationService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use RuntimeException;
use Tests\TestCase;

class ForecastEngineTest extends TestCase
{
    use RefreshDatabase;

    public function test_irregular_intervals_exclude_invalid_rows_and_predict_only_from_past_data(): void
    {
        $location = $this->location();
        $date = CarbonImmutable::parse('2025-01-01');
        for ($i = 0; $i < 20; $i++) {
            $interval = $i % 2 === 0 ? 5 : 9;
            $date = $date->addDays($interval);
            $this->observation($location, $date, $interval, $i);
        }
        $asOf = CarbonImmutable::parse('2025-07-01T12:00:00Z');
        $this->observation($location, $asOf->addDays(1), 5000, 500);
        $this->observation($location, $asOf->subDays(3), 5000, 501, 'invalid_quantity');

        $projection = app(ForecastEngine::class)->forLocation(
            $location, $asOf->subDays(30), $asOf,
        );

        $this->assertSame('estimated', $projection['status']);
        $this->assertSame('30.00', $projection['estimated_units']);
        $this->assertSame('30.00', $projection['lower_units']);
        $this->assertSame('30.00', $projection['upper_units']);
        $this->assertSame(20, $projection['sample_days']);
    }

    public function test_insufficient_history_does_not_invent_a_count_or_readiness_date(): void
    {
        $location = $this->location();
        $start = CarbonImmutable::parse('2026-01-01T00:00:00Z');
        $this->observation($location, $start->subDays(7), 70, 1);

        $projection = app(ForecastEngine::class)->forLocation($location, $start, $start->addDays(30));

        $this->assertSame('insufficient_data', $projection['status']);
        $this->assertNull($projection['estimated_units']);
        $this->assertNull($projection['expected_ready_at']);
    }

    public function test_dashboard_keeps_forecast_separate_from_actual_and_swap_saves_snapshot(): void
    {
        $asOf = CarbonImmutable::parse('2026-07-01T12:00:00Z');
        $this->travelTo($asOf);
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        $driver = User::factory()->create(['role' => UserRole::Driver]);
        $location = $this->location();
        $this->seedHistory($location);
        $load = app(TrailerLoadService::class)->initialize($location, $owner, $asOf->subDays(30)->toIso8601String());

        $this->actingAs($owner)->postJson("/api/admin/locations/{$location->id}/trailer-loads/{$load->id}/adjustments", [
            'unit_delta' => '5.00', 'reason' => 'not allowed for forecast',
        ])->assertUnprocessable()->assertJsonValidationErrors('unit_delta');
        $this->assertDatabaseCount('trailer_load_adjustments', 0);

        $this->actingAs($owner)->getJson('/api/admin/dashboard')
            ->assertOk()
            ->assertJsonPath('data.locations.0.tracking_mode', 'forecast')
            ->assertJsonPath('data.locations.0.active_load.operational_units', '0.00000000')
            ->assertJsonPath('data.locations.0.active_load.forecast.status', 'estimated')
            ->assertJsonPath('data.locations.0.active_load.forecast.estimated_units', '30.00');

        $this->actingAs($driver)->getJson('/api/driver/trailer-loads')
            ->assertOk()
            ->assertJsonPath('data.open_routes.0.tracking_mode', 'forecast')
            ->assertJsonPath('data.open_routes.0.forecast.estimated_units', '30.00');
        $warehouse = User::factory()->create(['role' => UserRole::WarehouseStaff]);
        $this->actingAs($warehouse)->getJson('/api/warehouse/dashboard')
            ->assertOk()
            ->assertJsonPath('data.active_loads.0.tracking_mode', 'forecast')
            ->assertJsonPath('data.active_loads.0.forecast.estimated_units', '30.00');

        $this->actingAs($driver)->postJson("/api/driver/trailer-loads/{$load->id}/claim")->assertOk();
        $this->deleteJson("/api/driver/trailer-loads/{$load->id}/claim")->assertOk();
        $this->postJson("/api/driver/trailer-loads/{$load->id}/claim")->assertOk();
        $result = app(TrailerSwapService::class)->swap($load, $driver, 'TR-FORECAST-1');
        $old = $result['swapped_load']->refresh();
        $new = $result['replacement_load']->refresh();
        $this->assertSame('30.00', $old->forecast_snapshot['estimated_units']);
        $this->assertSame('0.00000000', $old->operationalUnits());
        $this->assertSame('0.00000000', $new->operationalUnits());
        $this->assertNull($new->forecast_snapshot);
        $this->assertSame('0.00', app(ForecastEngine::class)->forLoad($new)['estimated_units']);
        $this->assertDatabaseCount('normalized_transactions', 0);

        $completed = app(WarehouseConfirmationService::class)->confirm($old, $warehouse, 28, 'Count checked');
        $this->assertSame(28, $completed->warehouse_actual_count);
        $this->assertSame('-2.00', $completed->forecastVariance());
        $this->assertNull($completed->warehouseVariance());
        $loadReport = app(OperationsReportService::class)->row('loads', $completed);
        $this->assertSame('0.00000000', $loadReport[9]);
        $this->assertSame('forecast', $loadReport[15]);
        $this->assertSame('30.00', $loadReport[16]);
        $this->assertSame('-2.00', $loadReport[17]);
        $this->assertSame('30.00', app(TrailerLoadReportService::class)->exportRow($completed)[14]);
    }

    public function test_forecast_milestones_are_queued_once_and_ignore_inactive_recipients(): void
    {
        Queue::fake();
        $asOf = CarbonImmutable::parse('2026-07-01T12:00:00Z');
        $this->travelTo($asOf);
        User::factory()->create(['role' => UserRole::OwnerAdmin]);
        User::factory()->create(['role' => UserRole::Driver]);
        User::factory()->create(['role' => UserRole::Driver, 'is_active' => false]);
        $location = $this->location();
        $this->seedHistory($location);
        $load = app(TrailerLoadService::class)->initialize($location, User::query()->first(), $asOf->subDays(72)->toIso8601String());
        $projection = app(ForecastEngine::class)->forLoad($load);
        $this->assertSame('estimated', $projection['status']);
        $this->artisan('forecast:refresh')->assertSuccessful();
        $this->artisan('forecast:refresh')->assertSuccessful();

        $this->assertSame(4, TrailerLoadMilestoneNotification::query()->where('trailer_load_id', $load->id)->count());
        $this->assertSame(0, TrailerLoadMilestoneNotification::query()->whereHas('recipient', fn ($query) => $query->where('is_active', false))->count());
        Queue::assertPushed(SendTrailerLoadMilestoneNotification::class, 4);
        $this->assertNull($load->refresh()->threshold_notified_at);
    }

    public function test_rolled_back_forecast_threshold_creates_no_alert_or_job(): void
    {
        Queue::fake();
        $asOf = CarbonImmutable::parse('2026-07-01T12:00:00Z');
        $this->travelTo($asOf);
        User::factory()->create(['role' => UserRole::OwnerAdmin]);
        $location = $this->location();
        $this->seedHistory($location);
        $load = app(TrailerLoadService::class)->initialize($location, User::query()->first(), $asOf->subDays(72)->toIso8601String());

        try {
            DB::transaction(function () use ($load): void {
                app(OperationalNotificationService::class)->notifyForecastThresholds(
                    $load, app(ForecastEngine::class)->forLoad($load),
                );
                throw new RuntimeException('rollback test');
            });
        } catch (RuntimeException $exception) {
            $this->assertSame('rollback test', $exception->getMessage());
        }

        $this->assertDatabaseCount('trailer_load_milestone_notifications', 0);
        Queue::assertNotPushed(SendTrailerLoadMilestoneNotification::class);
    }

    public function test_confirmed_physical_counts_update_future_forecasts_without_training_on_snapshots_or_duplicates(): void
    {
        $now = CarbonImmutable::parse('2026-07-01T12:00:00Z');
        $this->travelTo($now);
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        $driver = User::factory()->create(['role' => UserRole::Driver]);
        $warehouse = User::factory()->create(['role' => UserRole::WarehouseStaff]);
        $location = $this->location();
        $this->seedHistory($location);
        $load = app(TrailerLoadService::class)->initialize($location, $owner, $now->subDays(30)->toIso8601String());
        $this->actingAs($driver)->postJson("/api/driver/trailer-loads/{$load->id}/claim")->assertOk();
        $swap = app(TrailerSwapService::class)->swap($load, $driver, 'TR-LEARN-1');
        $newLoad = $swap['replacement_load'];

        $before = app(ForecastEngine::class)->forLoad($newLoad, $now->addDays(30));
        $this->assertSame(0, $before['confirmed_load_samples']);
        $this->assertSame('30.00', $before['estimated_units']);

        $completed = app(WarehouseConfirmationService::class)->confirm($load, $warehouse, 28, 'Verified physical count');
        $historicalCutoff = app(ForecastEngine::class)->forLoad($newLoad, $now->subDay());
        $this->assertSame(0, $historicalCutoff['confirmed_load_samples']);
        $after = app(ForecastEngine::class)->forLoad($newLoad, $now->addDays(30));
        $this->assertSame(1, $after['confirmed_load_samples']);
        $this->assertSame('29.40', $after['estimated_units']);
        $this->assertSame('30.00', $completed->forecast_snapshot['estimated_units']);
        $this->assertSame('0.00000000', $completed->operationalUnits());
        $this->assertDatabaseCount('normalized_transactions', 0);

        $this->actingAs($warehouse)->postJson("/api/warehouse/trailer-loads/{$load->id}/confirm", [
            'warehouse_actual_count' => 28,
        ])->assertUnprocessable();
        $this->assertSame(1, app(ForecastEngine::class)->forLoad($newLoad, $now->addDays(30))['confirmed_load_samples']);

        // Any authorized correction to the canonical load count is read on the next forecast;
        // there is no copied learning row to become stale or duplicate.
        $completed->update(['warehouse_actual_count' => 56]);
        $corrected = app(ForecastEngine::class)->forLoad($newLoad, $now->addDays(30));
        $this->assertSame(1, $corrected['confirmed_load_samples']);
        $this->assertSame('37.80', $corrected['estimated_units']);
        $this->assertSame('30.00', $completed->refresh()->forecast_snapshot['estimated_units']);
    }

    public function test_forecast_performance_reports_are_filtered_and_export_confirmed_values(): void
    {
        $now = CarbonImmutable::parse('2026-07-01T12:00:00Z');
        $this->travelTo($now);
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        $driver = User::factory()->create(['role' => UserRole::Driver]);
        $warehouse = User::factory()->create(['role' => UserRole::WarehouseStaff]);
        $location = $this->location();
        $this->seedHistory($location);
        $load = app(TrailerLoadService::class)->initialize($location, $owner, $now->subDays(30)->toIso8601String());
        $this->actingAs($driver)->postJson("/api/driver/trailer-loads/{$load->id}/claim")->assertOk();
        app(TrailerSwapService::class)->swap($load, $driver, 'TR-REPORT-1');
        app(WarehouseConfirmationService::class)->confirm($load, $warehouse, 28, null);

        $url = '/api/admin/operations-reports?report_type=forecast_performance&period=all';
        $this->actingAs($owner)->getJson($url)->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.0', 'East Center')
            ->assertJsonPath('data.0.4', '30.00')
            ->assertJsonPath('data.0.5', '28')
            ->assertJsonPath('data.0.6', '-2.00')
            ->assertJsonPath('data.0.7', '2.00')
            ->assertJsonPath('data.0.8', '2.00')
            ->assertJsonPath('data.0.9', '7.14%');
        $this->getJson($url.'&location_id='.$location->id.'&period=custom&start_date=2026-07-02&end_date=2026-07-03')
            ->assertOk()->assertJsonPath('meta.total', 0);
        $csv = $this->get('/api/admin/operations-reports/export/csv?report_type=forecast_performance&period=all');
        $csv->assertOk();
        $this->assertStringContainsString('TR-REPORT-1', $csv->streamedContent());
        $this->get('/api/admin/operations-reports/export/xlsx?report_type=forecast_performance&period=all')->assertOk();
        $load->refresh()->update(['warehouse_actual_count' => 0]);
        $this->getJson($url)->assertOk()
            ->assertJsonPath('data.0.4', '30.00')
            ->assertJsonPath('data.0.5', '0')
            ->assertJsonPath('data.0.9', '');
        TrailerLoad::query()->create([
            'location_id' => $location->id,
            'status' => 'completed',
            'started_at' => $now->subDays(60),
            'swapped_at' => $now->subDays(30),
            'warehouse_confirmed_at' => $now,
            'warehouse_actual_count' => 50,
            'created_by_user_id' => $owner->id,
            'trailer_id' => 'TR-REPORT-2',
            'forecast_snapshot' => ['status' => 'estimated', 'estimated_units' => '40.00'],
        ]);
        $this->getJson($url)->assertOk()->assertJsonPath('meta.total', 2)
            ->assertJsonPath('data.0.8', '20.00')
            ->assertJsonPath('data.0.9', '80.00%');
        $this->actingAs($driver)->getJson($url)->assertForbidden();
    }

    public function test_forecast_alert_claim_swap_confirmation_and_learning_form_one_workflow(): void
    {
        Queue::fake();
        $now = CarbonImmutable::parse('2026-07-01T12:00:00Z');
        $this->travelTo($now);
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        $driver = User::factory()->create(['role' => UserRole::Driver]);
        $warehouse = User::factory()->create(['role' => UserRole::WarehouseStaff]);
        $location = $this->location();
        $this->seedHistory($location);
        $load = app(TrailerLoadService::class)->initialize($location, $owner, $now->subDays(72)->toIso8601String());

        $this->artisan('forecast:refresh')->assertSuccessful();
        $this->artisan('forecast:refresh')->assertSuccessful();
        $this->assertSame(1, TrailerLoadMilestoneNotification::query()
            ->where('trailer_load_id', $load->id)->where('milestone', 'forecast_ready')
            ->where('recipient_user_id', $owner->id)->count());

        $this->actingAs($driver)->postJson("/api/driver/trailer-loads/{$load->id}/claim")->assertOk();
        $swap = app(TrailerSwapService::class)->swap($load, $driver, 'TR-E2E-1');
        $this->assertSame('72.00', $swap['swapped_load']->forecast_snapshot['estimated_units']);
        $this->assertSame('TR-E2E-1', $swap['swapped_load']->trailer_id);
        $this->assertSame('0.00000000', $swap['replacement_load']->operationalUnits());

        app(WarehouseConfirmationService::class)->confirm($load, $warehouse, 50, null);
        $future = app(ForecastEngine::class)->forLoad($swap['replacement_load'], $now->addDays(30));
        $this->assertSame(1, $future['confirmed_load_samples']);
        $this->assertSame('27.25', $future['estimated_units']);
        $this->assertDatabaseCount('normalized_transactions', 0);
    }

    private function location(): Location
    {
        return Location::query()->create([
            'name' => 'East Center', 'tracking_mode' => LocationTrackingMode::Forecast,
            'unit_price' => '0.00', 'haul_threshold' => '70.00',
            'route_type' => 'open', 'is_active' => true,
        ]);
    }

    private function seedHistory(Location $location): void
    {
        $date = CarbonImmutable::parse('2025-01-01');
        for ($i = 0; $i < 24; $i++) {
            $date = $date->addDays(7);
            $this->observation($location, $date, 7, $i);
        }
    }

    private function observation(Location $location, CarbonImmutable $date, int $quantity, int $index, ?string $reviewReason = null): void
    {
        ForecastObservation::query()->create([
            'location_id' => $location->id,
            'source_sheet' => 'INCOMING', 'source_row' => $index + 2,
            'source_key' => "forecast-test-{$location->id}-{$index}",
            'source_fingerprint' => str_repeat('a', 64),
            'source_location' => $location->name,
            'observed_date' => $date->toDateString(),
            'quantity' => $quantity,
            'review_reason' => $reviewReason,
        ]);
    }
}
