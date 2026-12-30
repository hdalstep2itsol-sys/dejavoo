<?php

namespace Tests\Feature;

use App\Enums\LocationTrackingMode;
use App\Enums\UserRole;
use App\Jobs\SendTrailerLoadMilestoneNotification;
use App\Models\ForecastObservation;
use App\Models\Location;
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
        $service = app(OperationalNotificationService::class);
        $service->notifyForecastThresholds($load, $projection);
        $service->notifyForecastThresholds($load, $projection);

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
