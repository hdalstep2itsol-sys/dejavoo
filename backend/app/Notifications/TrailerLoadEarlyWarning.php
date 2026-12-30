<?php

namespace App\Notifications;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class TrailerLoadEarlyWarning extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public readonly int $loadId,
        public readonly string $locationName,
        public readonly string $operationalUnits,
        public readonly string $warningThreshold,
        public readonly string $haulThreshold,
        public readonly string $driverName,
        public readonly bool $isForecast = false,
    ) {
        $this->afterCommit();
    }

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function shouldSend(object $notifiable, string $channel): bool
    {
        return $notifiable instanceof User && $notifiable->is_active
            && in_array($notifiable->role, [UserRole::OwnerAdmin, UserRole::Driver], true);
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject(($this->isForecast ? 'Forecast: ' : '')."Trailer Almost Ready — {$this->locationName}")
            ->greeting("Hello {$notifiable->name},")
            ->line($this->isForecast
                ? "Historical-data estimate: the trailer at {$this->locationName} may be near {$this->operationalUnits} mattresses, approaching {$this->haulThreshold}. This is not a confirmed count."
                : "The trailer at {$this->locationName} has reached {$this->operationalUnits} mattresses and is approaching the pickup threshold of {$this->haulThreshold}.")
            ->line('Please keep this location in mind for upcoming pickup planning.')
            ->salutation('Spring Back Logistics Hub');
    }
}
