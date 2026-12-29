<?php

namespace Tests\Feature\Admin;

use App\Enums\LocationRouteType;
use App\Enums\NormalizedTransactionType;
use App\Enums\TrailerLoadStatus;
use App\Enums\UserRole;
use App\Models\Location;
use App\Models\NormalizedTransaction;
use App\Models\TrailerLoad;
use App\Models\TrailerLoadAdjustment;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use ZipArchive;

class OperationsReportTest extends TestCase
{
    use RefreshDatabase;

    public function test_only_owner_admin_can_preview_and_export(): void
    {
        foreach ([UserRole::Driver, UserRole::WarehouseStaff] as $role) {
            $this->actingAs(User::factory()->create(['role' => $role]));
            $this->getJson('/api/admin/operations-reports?report_type=transactions&period=month')->assertForbidden();
            $this->get('/api/admin/operations-reports/export/xlsx?report_type=transactions&period=month')->assertForbidden();
            $this->get('/api/admin/operations-reports/export/csv?report_type=transactions&period=month')->assertForbidden();
        }
    }

    public function test_transactions_use_normalized_records_and_central_time_boundaries(): void
    {
        [$owner, $location, $load] = $this->fixtures();
        $this->transaction($location, $load, '2026-11-01 04:30:00', 'SALE-1', 'sale', '20.00', '1.00000000'); // Oct 31 CDT
        $this->transaction($location, $load, '2026-11-01 06:30:00', '=SALE-2', 'sale', '20.00', '1.00000000'); // Nov 1 CDT
        $this->transaction($location, $load, '2026-11-01 08:30:00', 'REFUND-1', 'refund', '10.00', '-0.50000000'); // Nov 1 CST
        $this->transaction($location, $load, '2026-11-02 08:30:00', 'VOID-1', 'void', '20.00', '-1.00000000');
        $this->actingAs($owner)->getJson('/api/admin/operations-reports?report_type=transactions&period=specific_month&month=2026-11')
            ->assertOk()->assertJsonPath('meta.total', 3)->assertJsonPath('data.0.2', '=SALE-2')
            ->assertJsonPath('data.1.5', '-0.50000000');
        $response = $this->get('/api/admin/operations-reports/export/xlsx?report_type=transactions&period=specific_month&month=2026-11')->assertOk()->assertDownload();
        $sheet = $this->sheet($response->baseResponse->getFile()->getPathname());
        $this->assertStringContainsString('&#039;=SALE-2', $sheet);
        $this->assertStringNotContainsString('SALE-1', $sheet);
        $this->assertStringContainsString('REFUND-1', $sheet);
        $this->assertStringContainsString('VOID-1', $sheet);
        $this->assertStringNotContainsString('<f>', $sheet);
    }

    public function test_all_matching_records_export_beyond_first_page_and_location_filter(): void
    {
        [$owner, $location, $load] = $this->fixtures();
        for ($i = 1; $i <= 30; $i++) {
            $this->transaction($location, $load, '2026-11-10 12:00:00', 'PAY-'.$i, 'sale', '20.00', '1.00000000');
        }
        $other = Location::query()->create(['name' => 'Other', 'unit_price' => '20.00', 'haul_threshold' => '70', 'route_type' => LocationRouteType::Open, 'is_active' => true]);
        $otherLoad = $this->load($owner, $other);
        $this->transaction($other, $otherLoad, '2026-11-10 12:00:00', 'OTHER', 'sale', '20.00', '1.00000000');
        $query = 'report_type=transactions&period=custom&start_date=2026-11-10&end_date=2026-11-10&location_id='.$location->id;
        $this->actingAs($owner)->getJson('/api/admin/operations-reports?'.$query)->assertJsonPath('meta.total', 30)->assertJsonCount(25, 'data');
        $sheet = $this->sheet($this->get('/api/admin/operations-reports/export/xlsx?'.$query)->assertOk()->baseResponse->getFile()->getPathname());
        $this->assertStringContainsString('PAY-30', $sheet);
        $this->assertStringNotContainsString('OTHER', $sheet);
        $csv = $this->get('/api/admin/operations-reports/export/csv?'.$query)->assertOk()->streamedContent();
        $this->assertStringContainsString('PAY-30', $csv);
        $this->assertStringNotContainsString('OTHER', $csv);
        $selected = $this->sheet($this->get('/api/admin/operations-reports/export/xlsx?'.$query.'&scope=selected&selected_ids[]='.$this->getJson('/api/admin/operations-reports?'.$query)->json('ids.0'))->assertOk()->baseResponse->getFile()->getPathname());
        $this->assertSame(1, substr_count($selected, '<t>PAY-1</t>'));
        $this->assertStringNotContainsString('PAY-30', $selected);
    }

    public function test_transaction_summary_reconciles_location_and_trend_totals_with_signed_units(): void
    {
        [$owner, $location, $load] = $this->fixtures();
        $other = Location::query()->create(['name' => 'Second Site', 'unit_price' => '25.00', 'haul_threshold' => '70', 'route_type' => LocationRouteType::Open, 'is_active' => true]);
        $otherLoad = $this->load($owner, $other);
        $this->transaction($location, $load, '2026-11-01 04:30:00', 'OCTOBER', 'sale', '20.00', '1.00000000');
        $this->transaction($location, $load, '2026-11-01 06:30:00', 'NOV-SALE', 'sale', '20.00', '1.00000000');
        $this->transaction($location, $load, '2026-11-01 08:30:00', 'NOV-REFUND', 'refund', '10.00', '-0.50000000');
        $this->transaction($other, $otherLoad, '2026-11-02 08:30:00', 'NOV-VOID', 'void', '25.00', '-1.00000000');

        $query = '/api/admin/operations-reports?report_type=transactions&period=specific_month&month=2026-11';
        $summary = $this->actingAs($owner)->getJson($query)->assertOk()->json('transaction_summary');
        $this->assertSame(3, $summary['total_transactions']);
        $this->assertSame('-0.50000000', $summary['mattress_units']);
        $this->assertSame(2, $summary['locations_with_activity']);
        $this->assertSame(3, array_sum(array_column($summary['by_location'], 'transactions')));
        $this->assertSame(3, array_sum(array_column($summary['trend'], 'transactions')));
        $this->assertSame('0.50000000', $summary['by_location'][0]['mattress_units']);
        $this->assertSame('-1.00000000', $summary['by_location'][1]['mattress_units']);
        $this->assertSame('day', $summary['trend_group_by']);

        $filtered = $this->getJson($query.'&location_id='.$other->id)->assertOk()->json('transaction_summary');
        $this->assertSame(1, $filtered['total_transactions']);
        $this->assertSame('-1.00000000', $filtered['mattress_units']);
        $this->assertSame(1, $filtered['locations_with_activity']);
        $this->assertSame(1, count($filtered['trend']));
        $searched = $this->getJson($query.'&search=NOV-SALE')->assertOk();
        $searched->assertJsonPath('meta.total', 1)->assertJsonPath('transaction_summary.total_transactions', 1)
            ->assertJsonPath('transaction_summary.mattress_units', '1.00000000');
        $this->assertStringNotContainsString('NOV-REFUND', $this->get('/api/admin/operations-reports/export/csv?report_type=transactions&period=specific_month&month=2026-11&search=NOV-SALE')->assertOk()->streamedContent());
        $this->getJson('/api/admin/operations-reports?report_type=transactions&period=specific_month&month=2025-01')
            ->assertJsonPath('transaction_summary.total_transactions', 0)
            ->assertJsonPath('transaction_summary.mattress_units', '0.00000000');
    }

    public function test_collection_separates_pos_and_manual_adjustments_and_empty_results(): void
    {
        [$owner, $location, $load] = $this->fixtures();
        $this->transaction($location, $load, '2026-11-10 12:00:00', 'SALE', 'sale', '20.00', '1.00000000');
        $this->transaction($location, $load, '2026-11-10 12:00:00', 'REFUND', 'refund', '5.00', '-0.25000000');
        $adjustment = TrailerLoadAdjustment::query()->create(['trailer_load_id' => $load->id, 'unit_delta' => '0.50000000', 'reason' => 'Count correction', 'created_by_user_id' => $owner->id]);
        $adjustment->forceFill(['created_at' => '2026-11-10 12:00:00'])->save();
        $this->actingAs($owner)->getJson('/api/admin/operations-reports?report_type=collection&period=all&group_by=month')
            ->assertOk()->assertJsonPath('data.0.2', '0.75000000')->assertJsonPath('data.0.3', '0.50000000')->assertJsonPath('data.0.4', '1.25000000');
        $this->getJson('/api/admin/operations-reports?report_type=transactions&period=specific_month&month=2025-01')->assertJsonPath('meta.total', 0);
        $this->getJson('/api/admin/operations-reports?report_type=collection&period=all&scope=selected&selected_ids[]=1')->assertUnprocessable();
    }

    public function test_collection_warehouse_count_uses_confirmed_loads_in_selected_period_and_preserves_zero(): void
    {
        [$owner, $location, $load] = $this->fixtures();
        $this->transaction($location, $load, '2026-11-10 12:00:00', 'NOV-SALE', 'sale', '20.00', '1.00000000');
        $query = '/api/admin/operations-reports?report_type=transactions&period=specific_month&month=2026-11&location_id='.$location->id;

        $this->actingAs($owner)->getJson($query)
            ->assertJsonPath('transaction_summary.by_location.0.warehouse_confirmed_count', null);

        $load->forceFill([
            'status' => TrailerLoadStatus::Completed,
            'swapped_at' => '2026-11-10 13:00:00',
            'warehouse_actual_count' => 0,
            'warehouse_confirmed_at' => '2026-11-10 14:00:00',
        ])->save();
        $this->getJson($query)
            ->assertJsonPath('transaction_summary.by_location.0.warehouse_confirmed_count', 0)
            ->assertJsonPath('transaction_summary.by_location.0.mattress_units', '1.00000000');

        $this->getJson(str_replace('month=2026-11', 'month=2026-12', $query))
            ->assertJsonPath('transaction_summary.total_transactions', 0);

        $secondLoad = $this->load($owner, $location);
        $secondLoad->forceFill([
            'status' => TrailerLoadStatus::Completed,
            'swapped_at' => '2026-11-12 13:00:00',
            'warehouse_actual_count' => 7,
            'warehouse_confirmed_at' => '2026-11-12 14:00:00',
        ])->save();
        $this->getJson($query)->assertJsonPath('transaction_summary.by_location.0.warehouse_confirmed_count', 7);
        $outsidePeriod = $this->load($owner, $location);
        $outsidePeriod->forceFill([
            'status' => TrailerLoadStatus::Completed,
            'swapped_at' => '2026-12-02 13:00:00',
            'warehouse_actual_count' => 5,
            'warehouse_confirmed_at' => '2026-12-02 14:00:00',
        ])->save();
        $this->getJson($query)->assertJsonPath('transaction_summary.by_location.0.warehouse_confirmed_count', 7);
        $this->getJson(str_replace('month=2026-11', 'month=2026-10', $query))
            ->assertJsonPath('transaction_summary.total_transactions', 0);
    }

    public function test_week_year_and_other_report_types_are_read_only_and_filtered(): void
    {
        [$owner, $location, $load] = $this->fixtures();
        $this->travelTo(CarbonImmutable::parse('2026-11-12 12:00:00', 'America/Chicago'));
        $this->transaction($location, $load, '2026-11-10 12:00:00', 'WEEK-SALE', 'sale', '20.00', '1.00000000');
        $this->transaction($location, $load, '2026-10-10 12:00:00', 'OLD-SALE', 'sale', '20.00', '1.00000000');
        $this->actingAs($owner)->getJson('/api/admin/operations-reports?report_type=transactions&period=week')->assertJsonPath('meta.total', 1);
        $this->getJson('/api/admin/operations-reports?report_type=transactions&period=year')->assertJsonPath('meta.total', 2);
        $this->getJson('/api/admin/operations-reports?report_type=loads&period=all')->assertJsonPath('meta.total', 1);
        $this->getJson('/api/admin/operations-reports?report_type=warehouse&period=all')->assertJsonPath('meta.total', 0);
        $load->forceFill(['status' => TrailerLoadStatus::Completed, 'trailer_id' => 'TR-OPS-1', 'swapped_at' => '2026-11-10 13:00:00', 'warehouse_actual_count' => 3, 'warehouse_confirmed_at' => '2026-11-10 14:00:00'])->save();
        $this->getJson('/api/admin/operations-reports?report_type=warehouse&period=all')->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.7', '1.00000000');
        $this->getJson('/api/admin/operations-reports?report_type=loads&period=all')->assertJsonPath('data.0.13', '40 days 13 hours 0 minutes');
        $this->getJson('/api/admin/operations-reports?report_type=loads&period=all')->assertJsonPath('data.0.14', 'TR-OPS-1');
        $this->getJson('/api/admin/operations-reports?report_type=warehouse&period=all')->assertJsonPath('data.0.9', 'TR-OPS-1');
        $this->assertStringContainsString('TR-OPS-1', $this->get('/api/admin/operations-reports/export/csv?report_type=loads&period=all')->streamedContent());
        $this->assertStringContainsString('TR-OPS-1', $this->sheet($this->get('/api/admin/operations-reports/export/xlsx?report_type=warehouse&period=all')->baseResponse->getFile()->getPathname()));
        TrailerLoadAdjustment::query()->create(['trailer_load_id' => $load->id, 'unit_delta' => '-0.25000000', 'reason' => 'Correction', 'created_by_user_id' => $owner->id]);
        $this->getJson('/api/admin/operations-reports?report_type=adjustments&period=week')->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.3', '-0.25000000');
        $this->getJson('/api/admin/operations-reports?report_type=warehouse&period=all')->assertJsonPath('data.0.7', '1.25000000');
    }

    private function fixtures(): array
    {
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        $location = Location::query()->create(['name' => 'Test Site', 'unit_price' => '20.00', 'haul_threshold' => '70', 'route_type' => LocationRouteType::Open, 'is_active' => true]);

        return [$owner, $location, $this->load($owner, $location)];
    }

    private function load(User $owner, Location $location): TrailerLoad
    {
        return TrailerLoad::query()->create(['location_id' => $location->id, 'status' => TrailerLoadStatus::Active, 'started_at' => '2026-10-01 00:00:00', 'created_by_user_id' => $owner->id]);
    }

    private function transaction(Location $location, TrailerLoad $load, string $time, string $external, string $type, string $amount, string $units): void
    {
        NormalizedTransaction::query()->create(['location_id' => $location->id, 'trailer_load_id' => $load->id, 'source' => 'ipospays_feed', 'external_transaction_id' => $external, 'transaction_type' => NormalizedTransactionType::from($type), 'business_amount' => $amount, 'unit_price_snapshot' => '20.00', 'unit_delta' => $units, 'occurred_at' => $time]);
    }

    private function sheet(string $path): string
    {
        $zip = new ZipArchive;
        $this->assertTrue($zip->open($path) === true);
        $sheet = $zip->getFromName('xl/worksheets/sheet1.xml');
        $zip->close();
        $this->assertIsString($sheet);

        return $sheet;
    }
}
