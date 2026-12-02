<?php

namespace Tests\Feature;

use App\Enums\LocationRouteType;
use App\Enums\NormalizedTransactionType;
use App\Enums\UserRole;
use App\Models\DejavooTerminal;
use App\Models\IpospaysFeedAttempt;
use App\Models\IpospaysFeedEvent;
use App\Models\Location;
use App\Models\NormalizedTransaction;
use App\Models\TrailerLoad;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class AdminTransactionReportTest extends TestCase
{
    use RefreshDatabase;

    public function test_only_owner_admin_can_access_report_and_export(): void
    {
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        $driver = User::factory()->create(['role' => UserRole::Driver]);
        $warehouse = User::factory()->create(['role' => UserRole::WarehouseStaff]);

        $this->actingAs($owner)->getJson('/api/admin/transaction-reports')->assertOk();
        $this->actingAs($owner)->get('/api/admin/transaction-reports/export/csv')->assertOk();
        foreach ([$driver, $warehouse] as $user) {
            $this->actingAs($user)->getJson('/api/admin/transaction-reports')->assertForbidden();
            $this->actingAs($user)->get('/api/admin/transaction-reports/export/csv')->assertForbidden();
            $this->actingAs($user)->get('/api/admin/transaction-reports/export/xlsx')->assertForbidden();
            $this->actingAs($user)->getJson('/api/admin/transaction-reports/event/1')->assertForbidden();
        }
    }

    public function test_client_issue_view_excludes_ignored_updates_and_settlements(): void
    {
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        $location = Location::query()->create(['name' => 'Issue Site', 'unit_price' => '20.00', 'haul_threshold' => '70.00', 'route_type' => LocationRouteType::Open, 'is_active' => true]);
        IpospaysFeedEvent::query()->create(['provider_event_id' => 'issue-1', 'provider_transaction_id' => 'tx-issue', 'event_type' => 'Transaction', 'request_type' => 'N', 'status' => 'terminal_unknown', 'error_code' => 'terminal_unknown', 'location_id' => $location->id, 'last_received_at' => now()]);
        IpospaysFeedEvent::query()->create(['provider_event_id' => 'ignored-1', 'provider_transaction_id' => 'tx-ignored', 'event_type' => 'Transaction', 'request_type' => 'U', 'status' => 'ignored', 'error_code' => 'supplementary_update_ignored', 'last_received_at' => now()]);
        IpospaysFeedEvent::query()->create(['provider_event_id' => 'settlement-1', 'event_type' => 'Settlement', 'status' => 'failed', 'error_code' => 'temporary_processing_failure', 'last_received_at' => now()]);

        $query = '/api/admin/transaction-reports?issues_only=1&period=month';
        $this->actingAs($owner)->getJson($query)->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.provider_transaction_id', 'tx-issue')
            ->assertJsonPath('summary.failed_rejected_requests', 1)
            ->assertJsonPath('summary.ignored_updates', 0);
        $this->getJson($query.'&issue_type=terminal')->assertJsonPath('meta.total', 1);
        $this->getJson($query.'&issue_type=conflict')->assertJsonPath('meta.total', 0);
        $this->getJson($query.'&location_id='.$location->id)->assertJsonPath('meta.total', 1);
        $this->getJson($query.'&status=failed')->assertJsonPath('meta.total', 0);
        $this->assertStringNotContainsString('tx-ignored', $this->get('/api/admin/transaction-reports/export/csv?issues_only=1&period=month')->assertOk()->streamedContent());
    }

    public function test_report_shows_financial_event_without_double_counting_duplicate_delivery(): void
    {
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        $location = Location::query()->create(['name' => 'Landfill', 'unit_price' => '20.00', 'haul_threshold' => '70.00', 'route_type' => LocationRouteType::Open, 'is_active' => true]);
        $terminal = DejavooTerminal::query()->create(['location_id' => $location->id, 'tpn' => 'test-tpn', 'term_id' => 'test-term', 'is_active' => true]);
        $load = TrailerLoad::query()->create(['location_id' => $location->id, 'status' => 'active', 'started_at' => '2026-11-20 00:00:00', 'created_by_user_id' => $owner->id]);
        $transaction = NormalizedTransaction::query()->create([
            'location_id' => $location->id, 'trailer_load_id' => $load->id, 'dejavoo_terminal_id' => $terminal->id,
            'source' => 'ipospays_feed', 'external_transaction_id' => 'tx-safe-1',
            'transaction_type' => NormalizedTransactionType::Sale, 'business_amount' => '17.80',
            'unit_price_snapshot' => '20.00', 'unit_delta' => '0.89000000', 'occurred_at' => '2026-11-20 18:00:00',
        ]);
        $event = IpospaysFeedEvent::query()->create([
            'provider_event_id' => 'event-safe-1', 'provider_transaction_id' => 'tx-safe-1', 'event_type' => 'Transaction',
            'request_type' => 'N', 'status' => 'processed', 'transaction_type' => 'sale',
            'tpn' => 'test-tpn', 'term_id' => 'test-term', 'business_amount' => '17.80',
            'location_id' => $location->id, 'dejavoo_terminal_id' => $terminal->id,
            'normalized_transaction_id' => $transaction->id, 'occurred_at' => '2026-11-20 18:00:00',
            'delivery_count' => 2, 'last_received_at' => now(), 'processed_at' => now(),
        ]);
        IpospaysFeedAttempt::query()->create([
            'request_id' => (string) Str::uuid(), 'feed_event_id' => $event->id,
            'provider_event_id' => 'event-safe-1', 'provider_transaction_id' => 'tx-safe-1',
            'tpn' => 'test-tpn', 'request_type' => 'N', 'processing_stage' => 'event_processing',
            'code' => 'processed', 'http_status' => 200, 'created_at' => now(),
        ]);

        $this->actingAs($owner)->getJson('/api/admin/transaction-reports')
            ->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('summary.total_transactions', 1)
            ->assertJsonPath('summary.successfully_processed_transactions', 1)
            ->assertJsonPath('summary.recorded_delivery_attempts', 2)
            ->assertJsonPath('data.0.location_name', 'Landfill')
            ->assertJsonPath('data.0.amount', 17.8)
            ->assertJsonPath('data.0.units', 0.89)
            ->assertJsonPath('data.0.trailer_load_id', $load->id)
            ->assertJsonPath('data.0.occurred_at', '2026-11-20 12:00:00 CST');

        $this->actingAs($owner)->getJson("/api/admin/transaction-reports/event/{$event->id}")
            ->assertOk()->assertJsonCount(1, 'recorded_attempts');
        $this->actingAs($owner)->getJson("/api/admin/transaction-reports?location_id={$location->id}&terminal=test-term&transaction_type=sale")
            ->assertOk()->assertJsonPath('meta.total', 1);
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports?terminal=other-term')
            ->assertOk()->assertJsonPath('meta.total', 0);

        $update = IpospaysFeedEvent::query()->create([
            'provider_event_id' => 'event-safe-update', 'provider_transaction_id' => 'tx-safe-1',
            'event_type' => 'Transaction', 'request_type' => 'U', 'status' => 'duplicate',
            'transaction_type' => 'sale', 'location_id' => $location->id,
            'dejavoo_terminal_id' => $terminal->id, 'normalized_transaction_id' => $transaction->id,
            'delivery_count' => 1, 'last_received_at' => now(), 'processed_at' => now(),
        ]);
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports?request_type=U')
            ->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('summary.linked_updates', 1)
            ->assertJsonPath('summary.successfully_processed_transactions', 0)
            ->assertJsonPath('summary.net_processed_amount', '0')
            ->assertJsonPath('data.0.display_status', 'Update Linked');
        $this->actingAs($owner)->getJson("/api/admin/transaction-reports/event/{$update->id}")
            ->assertOk()->assertJsonPath('related_original.id', $transaction->id)
            ->assertJsonPath('related_events.0.id', $event->id);

        $ignored = IpospaysFeedEvent::query()->create([
            'provider_event_id' => 'event-ignored-update', 'provider_transaction_id' => 'tx-safe-1',
            'event_type' => 'Transaction', 'request_type' => 'U', 'status' => 'ignored',
            'error_code' => 'supplementary_update_ignored', 'location_id' => $location->id,
            'normalized_transaction_id' => $transaction->id, 'delivery_count' => 1, 'last_received_at' => now(),
        ]);
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports?status=ignored')
            ->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('summary.ignored_updates', 1)
            ->assertJsonPath('summary.conflicts', 0)
            ->assertJsonPath('summary.failed_rejected_requests', 0)
            ->assertJsonPath('summary.successfully_processed_transactions', 0)
            ->assertJsonPath('summary.net_processed_amount', '0')
            ->assertJsonPath('data.0.amount', null)
            ->assertJsonPath('data.0.units', null)
            ->assertJsonPath('data.0.display_status', 'Ignored — supplementary update not required');
        $this->actingAs($owner)->getJson("/api/admin/transaction-reports/event/{$ignored->id}")
            ->assertOk()->assertJsonPath('related_original.id', $transaction->id);
        $csv = $this->actingAs($owner)->get('/api/admin/transaction-reports/export/csv?status=ignored')
            ->assertOk()->streamedContent();
        $this->assertStringContainsString('event-ignored-update', $csv);
        $this->assertStringNotContainsString('event-safe-update', $csv);
        $xlsx = $this->actingAs($owner)->get('/api/admin/transaction-reports/export/xlsx?location_id='.$location->id)->assertOk()->assertDownload();
        $zip = new \ZipArchive;
        $this->assertTrue($zip->open($xlsx->baseResponse->getFile()->getPathname()) === true);
        $sheet = $zip->getFromName('xl/worksheets/sheet1.xml');
        $zip->close();
        $this->assertIsString($sheet);
        $this->assertSame(1, substr_count($sheet, '<t>tx-safe-1</t>'));
        $this->assertStringNotContainsString('event-safe-update', $sheet);
        $ignoredXlsx = $this->actingAs($owner)->get('/api/admin/transaction-reports/export/xlsx?status=ignored')->assertOk();
        $this->assertTrue($zip->open($ignoredXlsx->baseResponse->getFile()->getPathname()) === true);
        $ignoredSheet = $zip->getFromName('xl/worksheets/sheet1.xml');
        $zip->close();
        $this->assertIsString($ignoredSheet);
        $this->assertStringNotContainsString('tx-safe-1', $ignoredSheet);
    }

    public function test_pre_event_auth_rejection_is_safely_recorded_and_filterable(): void
    {
        config()->set('ipospays.feed.auth_mode', 'basic');
        config()->set('ipospays.feed.basic_username', 'test-user');
        config()->set('ipospays.feed.basic_password', 'test-password');

        $this->postJson('/api/webhooks/ipospays/feed', [
            'id' => 'untrusted-event', 'data' => ['transactionId' => 'untrusted-tx', 'cardToken' => 'private-value'],
        ])->assertUnauthorized();

        $this->assertDatabaseCount('ipospays_feed_events', 0);
        $this->assertDatabaseHas('ipospays_feed_attempts', ['http_status' => 401, 'provider_event_id' => null, 'provider_transaction_id' => null]);

        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports?status=rejected')
            ->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.kind', 'attempt')
            ->assertJsonMissing(['untrusted-event', 'untrusted-tx', 'private-value']);
    }

    public function test_authenticated_mapping_rejection_is_persisted_without_sensitive_payload(): void
    {
        config()->set('ipospays.feed.enabled', true);
        config()->set('ipospays.feed.auth_mode', 'basic');
        config()->set('ipospays.feed.basic_username', 'test-user');
        config()->set('ipospays.feed.basic_password', 'test-password');
        config()->set('ipospays.feed.mapping_profile', 'dejavoo_feed_v1');

        $this->withHeader('Authorization', 'Basic '.base64_encode('test-user:test-password'))
            ->postJson('/api/webhooks/ipospays/feed', [
                'id' => 'mapping-event-1', 'eventType' => 'Transaction', 'subEventType' => 'SALE', 'requestType' => 'N',
                'data' => ['transactionId' => 'mapping-tx-1', 'termId' => 'test-terminal', 'amount' => '20.00', 'cardToken' => 'private-value'],
            ])->assertUnprocessable()->assertJsonPath('code', 'payload_invalid');

        $this->assertDatabaseCount('ipospays_feed_events', 0);
        $this->assertDatabaseHas('ipospays_feed_attempts', [
            'provider_event_id' => 'mapping-event-1', 'provider_transaction_id' => 'mapping-tx-1', 'term_id' => 'test-terminal',
            'processing_stage' => 'payload_mapping', 'code' => 'payload_invalid', 'http_status' => 422,
        ]);
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports?search=mapping-tx-1&terminal=test-terminal')
            ->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonMissing(['private-value']);
    }

    public function test_filters_pagination_and_csv_use_safe_fields(): void
    {
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        for ($i = 1; $i <= 27; $i++) {
            IpospaysFeedAttempt::query()->create([
                'request_id' => (string) Str::uuid(), 'provider_transaction_id' => "tx-$i",
                'tpn' => 'test-tpn', 'request_type' => 'U', 'processing_stage' => 'payload_mapping',
                'code' => 'payload_invalid', 'http_status' => 422, 'created_at' => now(),
            ]);
        }
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports')
            ->assertOk()->assertJsonPath('meta.total', 27)->assertJsonPath('meta.per_page', 20)->assertJsonCount(20, 'data');
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports?page=2')
            ->assertOk()->assertJsonCount(7, 'data');
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports?search=tx-27&status=rejected&terminal=test-tpn')
            ->assertOk()->assertJsonPath('meta.total', 1);
        $csv = $this->actingAs($owner)->get('/api/admin/transaction-reports/export/csv?search=tx-27')
            ->assertOk()->streamedContent();
        $this->assertStringContainsString('tx-27', $csv);
        $this->assertStringNotContainsString('tx-26', $csv);
        $this->assertStringNotContainsString('cardToken', $csv);
    }

    public function test_conflict_duplicate_and_update_events_are_distinct_but_transaction_id_is_unique(): void
    {
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        foreach ([['event-n', 'processed', 'N'], ['event-u', 'duplicate', 'U'], ['event-conflict', 'conflict', 'U']] as [$id, $status, $requestType]) {
            IpospaysFeedEvent::query()->create([
                'provider_event_id' => $id, 'provider_transaction_id' => 'one-transaction',
                'event_type' => 'Transaction', 'request_type' => $requestType,
                'status' => $status, 'error_code' => $status === 'conflict' ? 'transaction_payload_conflict' : null,
                'delivery_count' => 1, 'last_received_at' => now(),
            ]);
        }

        $this->actingAs($owner)->getJson('/api/admin/transaction-reports')
            ->assertOk()->assertJsonPath('meta.total', 3)
            ->assertJsonPath('summary.total_transactions', 1)
            ->assertJsonPath('summary.duplicates', 1)
            ->assertJsonPath('summary.conflicts', 1);
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports?status=duplicate')
            ->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.request_type', 'U');
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports?search=event-conflict')
            ->assertOk()->assertJsonPath('data.0.error_code', 'transaction_payload_conflict');
    }

    public function test_date_filters_use_tennessee_calendar_and_csv_escapes_formulas(): void
    {
        $owner = User::factory()->create(['role' => UserRole::OwnerAdmin]);
        IpospaysFeedAttempt::query()->create([
            'request_id' => (string) Str::uuid(), 'provider_transaction_id' => '=1+1',
            'processing_stage' => 'payload_mapping', 'code' => 'payload_invalid',
            'http_status' => 422, 'created_at' => '2026-11-21 02:00:00',
        ]);
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports?start_date=2026-11-20&end_date=2026-11-20')
            ->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.received_at', '2026-11-20 20:00:00 CST');
        $this->actingAs($owner)->getJson('/api/admin/transaction-reports?start_date=2026-11-21')
            ->assertOk()->assertJsonPath('meta.total', 0);
        $csv = $this->actingAs($owner)->get('/api/admin/transaction-reports/export/csv')->assertOk()->streamedContent();
        $this->assertStringContainsString("'=1+1", $csv);
    }
}
