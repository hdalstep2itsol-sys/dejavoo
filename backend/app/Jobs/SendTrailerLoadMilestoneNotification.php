<?php

namespace App\Jobs;

use App\Enums\UserRole;
use App\Models\TrailerLoadMilestoneNotification;
use App\Notifications\TrailerLoadEarlyWarning;
use App\Notifications\TrailerLoadThresholdReached;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Throwable;

class SendTrailerLoadMilestoneNotification implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public function __construct(public readonly int $notificationId)
    {
        $this->afterCommit();
    }

    public function handle(): void
    {
        $failure = null;

        DB::transaction(function () use (&$failure): void {
            $record = TrailerLoadMilestoneNotification::query()
                ->with('recipient')
                ->whereKey($this->notificationId)
                ->lockForUpdate()
                ->first();

            if (! $record || $record->status === 'sent' || $record->recipient_user_id === null) {
                return;
            }

            $recipient = $record->recipient;
            if (! $recipient || ! $recipient->is_active || ! $recipient->email
                || ! in_array($recipient->role, [UserRole::OwnerAdmin, UserRole::Driver], true)) {
                $record->update(['status' => 'failed', 'attempts' => $record->attempts + 1]);

                return;
            }

            try {
                $units = rtrim(rtrim((string) $record->units_at_trigger, '0'), '.');
                $haul = rtrim(rtrim((string) $record->haul_threshold, '0'), '.');
                $isForecast = str_starts_with($record->milestone, 'forecast_');
                $notification = in_array($record->milestone, ['early_warning', 'forecast_early_warning'], true)
                    ? new TrailerLoadEarlyWarning(
                        $record->trailer_load_id, $record->location_name,
                        $units, (string) $record->milestone_threshold, $haul,
                        $recipient->name, $isForecast,
                    )
                    : new TrailerLoadThresholdReached(
                        $record->trailer_load_id, $record->location_name,
                        $units, $haul,
                        $recipient->name, $isForecast,
                    );

                Notification::sendNow($recipient, $notification);
                $record->update([
                    'status' => 'sent',
                    'attempts' => $record->attempts + 1,
                    'sent_at' => now(),
                ]);
            } catch (Throwable $exception) {
                $record->update(['status' => 'failed', 'attempts' => $record->attempts + 1]);
                Log::warning('Trailer milestone email delivery failed', [
                    'notification_id' => $record->getKey(),
                    'load_id' => $record->trailer_load_id,
                    'exception_class' => $exception::class,
                ]);
                $failure = $exception;
            }
        });

        if ($failure) {
            throw $failure;
        }
    }
}
