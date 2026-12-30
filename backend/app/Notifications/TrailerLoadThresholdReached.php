<?php

namespace App\Notifications;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class TrailerLoadThresholdReached extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public readonly int $loadId,
        public readonly string $locationName,
        public readonly string $operationalUnits,
        public readonly string $haulThreshold,
        public readonly string $driverName = 'Unclaimed open route',
        public readonly bool $isForecast = false,
    ) {
        $this->afterCommit();
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function shouldSend(object $notifiable, string $channel): bool
    {
        return $notifiable instanceof AnonymousNotifiable
            || ($notifiable instanceof User && $notifiable->is_active
            && in_array($notifiable->role, [UserRole::OwnerAdmin, UserRole::Driver], true));
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject(($this->isForecast ? 'Forecast: ' : '')."Trailer Ready for Pickup — {$this->locationName}")
            ->greeting($notifiable instanceof User ? "Hello {$notifiable->name}," : 'Hello,')
            ->line($this->isForecast
                ? "Historical-data estimate: the trailer at {$this->locationName} may be near {$this->operationalUnits} mattresses and ready for pickup. Verify the physical count; this is not confirmed."
                : "The trailer at {$this->locationName} has reached {$this->operationalUnits} mattresses and is now ready for pickup.")
            ->line('Please arrange the trailer swap as appropriate.')
            ->salutation('Spring Back Logistics Hub');
    }
}
