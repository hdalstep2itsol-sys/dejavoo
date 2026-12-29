<?php

namespace Tests\Feature;

use App\Enums\LocationRouteType;
use App\Enums\NormalizedTransactionType;
use App\Enums\TrailerLoadStatus;
use App\Enums\UserRole;
use App\Jobs\SendTrailerLoadMilestoneNotification;
use App\Models\Location;
use App\Models\TrailerLoad;
use App\Models\User;
use App\Notifications\TrailerLoadEarlyWarning;
use App\Notifications\TrailerLoadThresholdReached;
use App\Services\LocationPriceService;
use App\Services\NormalizedTransactionService;
use App\Services\TrailerSwapService;
use Illuminate\Contracts\Notifications\Dispatcher;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use RuntimeException;
use Tests\TestCase;

class TrailerMilestoneTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    public function test_counts_above_70_and_100_remain_on_the_same_active_load_until_swap(): void
    {
        $owner = $this->user(UserRole::OwnerAdmin);
        $driver = $this->user(UserRole::Driver);
        [$location, $load] = $this->load($owner, $driver);

        $this->sale($location, '1500.00', 'large-sale');
        $this->sale($location, '900.00', 'larger-sale');

        $load->refresh();
        $this->assertSame('120.00000000', $load->operationalUnits());
        $this->assertSame('171.42', $load->progressPercentage());
        $this->assertSame('ready', $load->operationalStatus());
        $this->assertSame(TrailerLoadStatus::Active, $load->status);
        $this->assertSame(1, $location->trailerLoads()->count());
        $this->assertSame(2, $load->normalizedTransactions()->count());

        $result = app(TrailerSwapService::class)->swap($load, $driver, 'TR-MILESTONE-1');
        $this->assertSame('120.00000000', $result['swapped_load']->operationalUnits());
        $this->assertSame(TrailerLoadStatus::PendingWarehouseCount, $result['swapped_load']->status);
        $this->assertSame('0.00000000', $result['replacement_load']->operationalUnits());
        $this->assertSame(TrailerLoadStatus::Active, $result['replacement_load']->status);
        $this->assertSame(2, $location->trailerLoads()->count());
    }

    public function test_jump_across_both_milestones_sends_once_per_active_recipient_and_load(): void
    {
        $owner = $this->user(UserRole::OwnerAdmin);
        $driver = $this->user(UserRole::Driver);
        $inactive = $this->user(UserRole::Driver, false);
        [$location, $load] = $this->load($owner);

        $this->sale($location, '1500.00', 'jump-to-75');
        $this->sale($location, '100.00', 'beyond-75');

        foreach ([$owner, $driver] as $recipient) {
            Notification::assertSentToTimes($recipient, TrailerLoadEarlyWarning::class, 1);
            Notification::assertSentToTimes($recipient, TrailerLoadThresholdReached::class, 1);
        }
        Notification::assertNotSentTo($inactive, TrailerLoadEarlyWarning::class);
        $this->assertSame(4, $load->milestoneNotifications()->count());
        $this->assertSame(4, $load->milestoneNotifications()->where('status', 'sent')->count());
        $this->assertSame(4, $load->milestoneNotifications()->whereNotNull('sent_at')->count());
        $this->assertSame('80.00000000', $load->operationalUnits());

        $warning = $load->milestoneNotifications()->where('milestone', 'early_warning')->firstOrFail();
        $ready = $load->milestoneNotifications()->where('milestone', 'ready')->firstOrFail();
        $this->assertSame('Trailer Almost Ready — '.$location->name, (new TrailerLoadEarlyWarning(
            $load->id, $location->name, (string) $warning->units_at_trigger, '60.00', '70.00', $driver->name,
        ))->toMail($driver)->subject);
        $this->assertSame('Trailer Ready for Pickup — '.$location->name, (new TrailerLoadThresholdReached(
            $load->id, $location->name, (string) $ready->units_at_trigger, '70.00', $driver->name,
        ))->toMail($driver)->subject);
    }

    public function test_manual_negative_and_recrossing_do_not_resend_and_new_load_has_fresh_milestones(): void
    {
        $owner = $this->user(UserRole::OwnerAdmin);
        $driver = $this->user(UserRole::Driver);
        [$location, $load] = $this->load($owner, $driver);
        $path = "/api/admin/locations/{$location->id}/trailer-loads/{$load->id}/adjustments";

        foreach (['75', '-30', '35'] as $value) {
            $this->actingAs($owner)->postJson($path, ['unit_delta' => $value, 'reason' => 'Verified count correction'])->assertCreated();
        }
        Notification::assertSentToTimes($driver, TrailerLoadEarlyWarning::class, 1);
        Notification::assertSentToTimes($driver, TrailerLoadThresholdReached::class, 1);
        $this->assertSame('80.00000000', $load->operationalUnits());

        $replacement = app(TrailerSwapService::class)->swap($load, $driver, 'TR-MILESTONE-2')['replacement_load'];
        $newPath = "/api/admin/locations/{$location->id}/trailer-loads/{$replacement->id}/adjustments";
        $this->actingAs($owner)->postJson($newPath, ['unit_delta' => '70', 'reason' => 'New load count'])->assertCreated();
        Notification::assertSentToTimes($driver, TrailerLoadEarlyWarning::class, 2);
        Notification::assertSentToTimes($driver, TrailerLoadThresholdReached::class, 2);
        $this->assertSame(4, $replacement->milestoneNotifications()->count());
    }

    public function test_dedicated_and_committed_loads_do_not_email_unrelated_drivers(): void
    {
        $owner = $this->user(UserRole::OwnerAdmin);
        $assigned = $this->user(UserRole::Driver);
        $other = $this->user(UserRole::Driver);
        [$location] = $this->load($owner, $assigned);
        $location->update(['route_type' => LocationRouteType::Dedicated, 'dedicated_driver_id' => $assigned->id]);

        $this->sale($location, '1400.00', 'dedicated-70');
        Notification::assertSentToTimes($assigned, TrailerLoadThresholdReached::class, 1);
        Notification::assertNotSentTo($other, TrailerLoadThresholdReached::class);
    }

    public function test_separate_60_and_70_sales_trigger_the_respective_email_once(): void
    {
        $owner = $this->user(UserRole::OwnerAdmin);
        $driver = $this->user(UserRole::Driver);
        [$location, $load] = $this->load($owner, $driver);

        $this->sale($location, '1200.00', 'sixty');
        Notification::assertSentToTimes($driver, TrailerLoadEarlyWarning::class, 1);
        Notification::assertNotSentTo($driver, TrailerLoadThresholdReached::class);
        $this->assertSame('60.00000000', $load->operationalUnits());

        $this->sale($location, '200.00', 'seventy');
        Notification::assertSentToTimes($driver, TrailerLoadThresholdReached::class, 1);
        $this->assertSame('70.00000000', $load->operationalUnits());
        $this->assertSame(2, $load->milestoneNotifications()->where('recipient_user_id', $driver->id)->count());
    }

    public function test_rolled_back_transaction_creates_no_alert_history_or_email(): void
    {
        $owner = $this->user(UserRole::OwnerAdmin);
        [$location, $load] = $this->load($owner);

        DB::beginTransaction();
        $this->sale($location, '1400.00', 'rolled-back');
        Notification::assertNothingSent();
        DB::rollBack();

        $this->assertSame(0, $load->milestoneNotifications()->count());
        $this->assertSame(0, $load->normalizedTransactions()->count());
        Notification::assertNothingSent();
    }

    public function test_no_recipient_is_visible_as_pending_in_admin_load_detail(): void
    {
        $owner = $this->user(UserRole::OwnerAdmin, false);
        [$location, $load] = $this->load($owner);
        $this->sale($location, '1400.00', 'unassigned-70');

        $this->assertSame(2, $load->milestoneNotifications()->where('status', 'pending')->count());
        $this->assertSame(2, $load->milestoneNotifications()->whereNull('recipient_user_id')->count());
        $viewer = $this->user(UserRole::OwnerAdmin);
        $this->actingAs($viewer)->getJson("/api/admin/locations/{$location->id}/trailer-loads/{$load->id}")
            ->assertOk()->assertJsonPath('data.milestone_notifications.0.status', 'pending');
    }

    public function test_owner_email_does_not_hide_missing_eligible_driver(): void
    {
        $owner = $this->user(UserRole::OwnerAdmin);
        [$location, $load] = $this->load($owner);
        $this->sale($location, '1400.00', 'owner-only-70');

        Notification::assertSentToTimes($owner, TrailerLoadEarlyWarning::class, 1);
        Notification::assertSentToTimes($owner, TrailerLoadThresholdReached::class, 1);
        $this->assertSame(2, $load->milestoneNotifications()->where('status', 'sent')->count());
        $this->assertSame(2, $load->milestoneNotifications()->where('recipient_key', 'no_eligible_driver')->where('status', 'pending')->count());
    }

    public function test_database_rejects_concurrent_duplicate_milestone_recipient_keys(): void
    {
        $owner = $this->user(UserRole::OwnerAdmin);
        $driver = $this->user(UserRole::Driver);
        [$location, $load] = $this->load($owner, $driver);
        $this->sale($location, '1200.00', 'unique-60');

        $record = $load->milestoneNotifications()->where('milestone', 'early_warning')
            ->where('recipient_user_id', $driver->id)->firstOrFail();
        $this->expectException(QueryException::class);
        DB::table('trailer_load_milestone_notifications')->insert([
            'trailer_load_id' => $load->id,
            'recipient_user_id' => $driver->id,
            'recipient_key' => $record->recipient_key,
            'milestone' => 'early_warning',
            'status' => 'pending',
            'units_at_trigger' => '60.00000000',
            'milestone_threshold' => '60.00',
            'location_name' => $location->name,
            'haul_threshold' => '70.00',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_failed_delivery_is_recorded_and_job_retry_does_not_resend_after_success(): void
    {
        $owner = $this->user(UserRole::OwnerAdmin);
        [$location, $load] = $this->load($owner, $owner);
        config()->set('queue.default', 'database');
        $this->sale($location, '1400.00', 'retry-70');

        $record = $load->milestoneNotifications()->where('milestone', 'ready')
            ->where('recipient_user_id', $owner->id)->firstOrFail();
        $this->assertSame('pending', $record->status);
        $failing = new class implements Dispatcher
        {
            public function send($notifiables, $notification): never
            {
                throw new RuntimeException('mail unavailable');
            }

            public function sendNow($notifiables, $notification, ?array $channels = null): never
            {
                throw new RuntimeException('mail unavailable');
            }
        };
        Notification::swap($failing);
        $job = new SendTrailerLoadMilestoneNotification($record->id);
        $this->expectException(RuntimeException::class);
        try {
            $job->handle();
        } finally {
            $this->assertSame('failed', $record->fresh()->status);
            Notification::fake();
            $job->handle();
            $job->handle();
            $this->assertSame('sent', $record->fresh()->status);
            $this->assertSame(2, $record->fresh()->attempts);
            Notification::assertSentToTimes($owner, TrailerLoadThresholdReached::class, 1);
        }
    }

    private function user(UserRole $role, bool $active = true): User
    {
        return User::factory()->create(['role' => $role, 'is_active' => $active]);
    }

    /** @return array{Location, TrailerLoad} */
    private function load(User $owner, ?User $driver = null): array
    {
        $location = Location::query()->create([
            'name' => 'Milestone Location '.uniqid(), 'unit_price' => '20.00',
            'haul_threshold' => '70.00', 'route_type' => LocationRouteType::Open, 'is_active' => true,
        ]);
        app(LocationPriceService::class)->ensureHistory($location);
        $load = TrailerLoad::query()->create([
            'location_id' => $location->id, 'status' => TrailerLoadStatus::Active,
            'started_at' => now()->subHour(), 'created_by_user_id' => $owner->id,
            'committed_driver_id' => $driver?->id,
            'commitment_source' => $driver ? 'open_claim' : null,
            'committed_at' => $driver ? now() : null,
            'committed_by_user_id' => $driver?->id,
        ]);

        return [$location, $load];
    }

    private function sale(Location $location, string $amount, string $id): void
    {
        app(NormalizedTransactionService::class)->create(
            $location->id, NormalizedTransactionType::Sale, $amount,
            now()->addSecond(), 'test', $id,
        );
    }
}
